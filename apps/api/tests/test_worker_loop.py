import asyncio

import pytest
from fakes import FakeTable
from pymongo.errors import PyMongoError

from src import database
from workers import tasks


class LoopBoundClient:
    instances: list["LoopBoundClient"] = []

    class Pills(FakeTable):
        def __init__(self, client):
            super().__init__(
                [
                    {
                        "_id": pill_id,
                        "user_id": "student",
                        "title": "Cells",
                        "subject": "Biology",
                        "status": "queued",
                    }
                    for pill_id in ("pill-1", "pill-2")
                ]
            )
            self.client = client

        async def find_one_and_update(self, *args, **kwargs):
            await self.client.touch()
            return await super().find_one_and_update(*args, **kwargs)

    def __init__(self, uri: str, **_options) -> None:
        self.pills = self.Pills(self)
        self.loop = None
        self.closed = False
        self.instances.append(self)

    def __getitem__(self, name: str) -> "LoopBoundClient":
        return self

    async def touch(self) -> None:
        loop = asyncio.get_running_loop()
        if self.loop is not None and self.loop is not loop:
            raise RuntimeError("Cannot use AsyncMongoClient in different event loop")
        self.loop = loop

    async def close(self) -> None:
        assert asyncio.get_running_loop() is self.loop
        self.closed = True


@pytest.fixture
def fake_database(monkeypatch: pytest.MonkeyPatch) -> None:
    LoopBoundClient.instances = []
    monkeypatch.setattr(database, "_client", None)
    monkeypatch.setattr(database, "AsyncMongoClient", LoopBoundClient)


def test_sequential_worker_tasks_use_separate_clients(
    fake_database, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def fake_process_pill(_pill_id, _run) -> None:
        await database.get_database().touch()

    monkeypatch.setattr(tasks, "process_pill", fake_process_pill)

    tasks.process_pill_task.run("pill-1")
    tasks.process_pill_task.run("pill-2")

    assert len(LoopBoundClient.instances) == 2
    assert all(client.closed for client in LoopBoundClient.instances)
    assert database._client is None


def test_retry_status_update_uses_processing_loop(
    fake_database, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def fake_process_pill(_pill_id, _run) -> None:
        await database.get_database().touch()
        raise PyMongoError("temporary database failure")

    monkeypatch.setattr(tasks, "process_pill", fake_process_pill)
    with pytest.raises(PyMongoError, match="temporary database failure"):
        tasks.process_pill_task.run("pill-1")

    assert len(LoopBoundClient.instances) == 1
    client = LoopBoundClient.instances[0]
    assert client.pills.documents["pill-1"]["status"] == "queued"
    assert client.pills.documents["pill-1"]["generation_retry"] == 1
    assert client.closed
    assert database._client is None


@pytest.mark.asyncio
async def test_heartbeat_keeps_slow_attempt_alive_without_reordering_pill(monkeypatch):
    from datetime import UTC, datetime

    from src.pills import generation_run
    from src.repository import PillRepository

    client = LoopBoundClient("unused")
    repository = PillRepository(client)
    run = await generation_run.GenerationRun.claim(repository, "pill-1", "job", 0, legacy=True)
    assert run is not None
    document = client.pills.documents["pill-1"]
    original_expiry = document["generation_lease_until"]
    original_update = document["updated_at"]
    update_one = client.pills.update_one
    renewed = asyncio.Event()

    async def track_renewal(query, changes):
        await client.touch()
        result = await update_one(query, changes)
        if "generation_lease_until" in changes["$set"]:
            renewed.set()
        return result

    monkeypatch.setattr(client.pills, "update_one", track_renewal)
    monkeypatch.setattr(generation_run, "HEARTBEAT_SECONDS", 0.01)
    heartbeat = asyncio.create_task(run.heartbeat())
    try:
        await asyncio.wait_for(renewed.wait(), timeout=1)
        assert document["generation_lease_until"] > original_expiry
        assert document["updated_at"] == original_update
        renewed.clear()
        document["generation_lease_until"] = datetime.now(UTC)
        await asyncio.wait_for(heartbeat, timeout=1)
        assert (await repository.get("pill-1")).generation_interrupted
    finally:
        if not heartbeat.done():
            heartbeat.cancel()
            with pytest.raises(asyncio.CancelledError):
                await heartbeat
