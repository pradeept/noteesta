from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fakes import FakeTable
from fastapi.testclient import TestClient

from src import generation
from src.database import database_dependency
from src.dependencies.profile import current_user_id
from src.health import router as health_routes
from src.library import router as library_routes
from src.main import app
from src.pills import router as pill_routes


@pytest.fixture
def api(monkeypatch):
    database = SimpleNamespace(
        pills=FakeTable(
            [
                {
                    "_id": "pill-1",
                    "user_id": "student-1",
                    "title": "Cells",
                    "subject": "Biology",
                    "sources": [
                        {
                            "id": "source-1",
                            "name": "notes.txt",
                            "kind": "document",
                            "detail": "1 KB",
                            "object_key": "users/student-1/notes.txt",
                        }
                    ],
                }
            ]
        ),
        collections=FakeTable(),
        ai_settings=FakeTable(),
        provider_credentials=FakeTable(),
    )
    storage = SimpleNamespace(
        put_bytes=AsyncMock(),
        delete_object=AsyncMock(),
        presigned_url=AsyncMock(return_value="https://storage.example/notes.txt"),
    )
    queue = Mock()
    monkeypatch.setattr(pill_routes, "get_storage", lambda: storage)
    monkeypatch.setattr(library_routes, "get_storage", lambda: storage)
    monkeypatch.setattr(pill_routes, "require_available_generation", AsyncMock())
    monkeypatch.setattr(pill_routes.process_pill_task, "delay", queue)
    monkeypatch.setattr(
        generation,
        "_installed_models",
        AsyncMock(
            return_value={
                generation.get_settings().ollama_model,
                generation.get_settings().ollama_embedding_model,
            }
        ),
    )
    monkeypatch.setitem(app.dependency_overrides, database_dependency, lambda: database)
    monkeypatch.setitem(app.dependency_overrides, current_user_id, lambda: "student-1")
    client = TestClient(app)
    try:
        yield client, database, storage, queue
    finally:
        client.close()


@pytest.mark.parametrize("source_kind", ["file", "youtube", "mixed"])
def test_create_pill_persists_sources_and_queues_processing(api, source_kind):
    client, database, storage, queue = api
    form = {"title": "New pill", "subject": "Biology"}
    if source_kind == "mixed":
        form["selected_materials"] = '["mcqs", "trueFalse"]'
    upload = {}
    if source_kind in {"file", "mixed"}:
        upload["files"] = ("notes.txt", b"Cell biology", "text/plain")
    if source_kind in {"youtube", "mixed"}:
        form["youtube_url"] = "https://youtu.be/83iyz_5rN8c?list=PL1&t=30"

    response = client.post("/api/v1/pills", data=form, files=upload)

    assert response.status_code == 202
    body = response.json()
    assert "userId" not in body
    assert "objectKey" not in body["sources"][0]
    document = database.pills.documents[body["id"]]
    if source_kind == "mixed":
        assert body["selectedMaterials"] == ["notes", "trueFalse"]
    if upload:
        storage.put_bytes.assert_awaited_once()
        assert document["sources"][0]["object_key"] == storage.put_bytes.call_args.args[0]
    else:
        storage.put_bytes.assert_not_awaited()
    if "youtube_url" in form:
        source = document["sources"][-1]
        assert source["url"] == "https://www.youtube.com/watch?v=83iyz_5rN8c"
        assert source["original_available"] is False
    queue.assert_called_once_with(body["id"], document["generation_job_id"])


@pytest.mark.parametrize(
    ("link", "message"),
    [
        ("https://youtube.com/shorts/83iyz_5rN8c", "YouTube Shorts"),
        ("https://www.youtube.com/playlist?list=PL1", "Enter a YouTube video link"),
        ("https://youtube.com.evil.example/watch?v=83iyz_5rN8c", "Enter a YouTube video link"),
        ("https://youtube.com/watch?v=bad", "Enter a YouTube video link"),
    ],
)
def test_invalid_youtube_links_are_rejected_before_upload_or_queue(api, link, message):
    client, database, storage, queue = api

    response = client.post(
        "/api/v1/pills",
        data={"title": "New pill", "subject": "Biology", "youtube_url": link},
        files={"files": ("notes.txt", b"Cell biology", "text/plain")},
    )

    assert response.status_code == 422
    assert message in response.json()["detail"]
    assert list(database.pills.documents) == ["pill-1"]
    storage.put_bytes.assert_not_awaited()
    queue.assert_not_called()


@pytest.mark.parametrize("collection_owner", [None, "student-2"])
def test_collection_assignment_rejects_missing_or_unowned_collection(api, collection_owner):
    client, database, _, _ = api
    if collection_owner:
        database.collections.documents["collection-1"] = {
            "_id": "collection-1",
            "user_id": collection_owner,
            "name": "Private",
        }

    response = client.patch("/api/v1/pills/pill-1", json={"collectionId": "collection-1"})

    assert response.status_code == 404
    assert "collection_id" not in database.pills.documents["pill-1"]
    assert "collectionId" not in database.pills.documents["pill-1"]


def test_collection_assignment_bulk_move_and_deletion_share_database_field(api):
    client, database, _, _ = api
    response = client.post("/api/v1/collections", json={"name": "Biology", "color": "ocean"})
    assert response.status_code == 201
    collection_id = response.json()["id"]
    response = client.patch("/api/v1/pills/pill-1", json={"collectionId": collection_id})
    assert response.status_code == 200
    assert response.json()["collectionId"] == collection_id
    assert database.pills.documents["pill-1"]["collection_id"] == collection_id
    assert "collectionId" not in database.pills.documents["pill-1"]

    response = client.patch(
        "/api/v1/pills/bulk/collection", json={"pillIds": ["pill-1"], "collectionId": None}
    )
    assert response.status_code == 200
    assert response.json()[0]["collectionId"] is None
    response = client.patch("/api/v1/pills/pill-1", json={"collectionId": collection_id})
    assert response.status_code == 200
    assert client.delete(f"/api/v1/collections/{collection_id}").status_code == 204
    assert client.get("/api/v1/pills/pill-1").json()["collectionId"] is None
    assert database.pills.documents["pill-1"]["collection_id"] is None


def test_library_download_and_delete_work_with_deserialized_sources(api):
    client, database, storage, _ = api
    response = client.get("/api/v1/library")
    assert response.status_code == 200
    assert response.json()[0]["sourceId"] == "source-1"
    response = client.get("/api/v1/library/source-1/download", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "https://storage.example/notes.txt"
    response = client.delete("/api/v1/library/source-1")
    assert response.status_code == 200
    assert response.json()["originalAvailable"] is False
    storage.delete_object.assert_awaited_once_with("users/student-1/notes.txt")
    assert database.pills.documents["pill-1"]["sources"][0]["original_available"] is False
    assert client.get("/api/v1/library/source-1/download").status_code == 410


def test_models_route_returns_generation_options(api):
    client, _, _, _ = api
    response = client.get("/api/v1/models")
    assert response.status_code == 200
    assert response.json()[0]["available"] is True


def test_library_download_url_uses_short_expiry(api):
    client, _, storage, _ = api
    response = client.get("/api/v1/library/source-1/download-url")
    assert response.status_code == 200
    assert response.json() == {"url": "https://storage.example/notes.txt", "expiresIn": 300}
    storage.presigned_url.assert_awaited_once_with("users/student-1/notes.txt", expires=300)


def test_healthz_route_matches_compose_healthcheck(api, monkeypatch):
    client, _, _, _ = api
    monkeypatch.setattr(health_routes, "ping_database", AsyncMock(return_value=True))
    monkeypatch.setattr(
        health_routes, "ObjectStorage", lambda: SimpleNamespace(ping=AsyncMock(return_value=True))
    )
    monkeypatch.setattr(
        health_routes.celery_app.control,
        "inspect",
        lambda: SimpleNamespace(ping=lambda: {"worker": {"ok": "pong"}}),
    )
    response = client.get("/api/v1/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_library_orders_legacy_strings_and_bson_dates_together(api):
    client, database, _, _ = api
    from datetime import UTC, datetime

    older = database.pills.documents["pill-1"]
    older["updated_at"] = datetime(2026, 12, 1, tzinfo=UTC)
    database.pills.documents["legacy"] = {
        **older,
        "_id": "legacy",
        "updated_at": "2026-12-02T00:00:00Z",
    }
    database.pills.documents["new"] = {
        **older,
        "_id": "new",
        "updated_at": datetime(2026, 12, 3, tzinfo=UTC),
    }

    assert [pill["id"] for pill in client.get("/api/v1/pills").json()] == [
        "new",
        "legacy",
        "pill-1",
    ]


def test_healthy_worker_rejects_recovery_and_legacy_processing_can_stop(api):
    from datetime import UTC, datetime, timedelta

    client, database, _, queue = api
    document = database.pills.documents["pill-1"]
    document.update(
        status="processing",
        generation_lease_until=datetime.now(UTC) + timedelta(minutes=1),
    )
    url = "/api/v1/pills/pill-1"
    assert client.get(url).json()["generationInterrupted"] is False
    assert client.post(f"{url}/stop").status_code == 409
    assert client.post(f"{url}/retry").status_code == 409
    queue.assert_not_called()

    document.pop("generation_lease_until")
    assert client.get(url).json()["generationInterrupted"] is True
    response = client.post(f"{url}/stop")
    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert response.json()["generationInterrupted"] is False
    assert response.json()["sources"][0]["id"] == "source-1"
    retry = client.post(f"{url}/retry")
    assert retry.status_code == 202
    assert retry.json()["stage"] == "Waiting for a worker"
    queue.assert_called_once_with("pill-1", document["generation_job_id"])


def test_failed_dispatch_leaves_a_retryable_pill_with_its_sources(api):
    from celery.exceptions import OperationalError

    client, database, _, queue = api
    queue.side_effect = OperationalError("broker offline")
    response = client.post(
        "/api/v1/pills",
        data={
            "title": "New pill",
            "subject": "Biology",
            "youtube_url": "https://youtu.be/83iyz_5rN8c",
        },
    )
    assert response.status_code == 202
    pill = response.json()
    assert pill["status"] == "failed"
    assert "generation queue" in pill["error"]
    assert len(pill["sources"]) == 1

    queue.side_effect = None
    retry = client.post(f'/api/v1/pills/{pill["id"]}/retry')
    assert retry.status_code == 202
    assert retry.json()["status"] == "queued"
    assert queue.call_args.args == (
        pill["id"],
        database.pills.documents[pill["id"]]["generation_job_id"],
    )


@pytest.mark.asyncio
async def test_expired_run_cannot_publish_after_concurrent_restarts(api, monkeypatch):
    import asyncio
    from datetime import UTC, datetime, timedelta

    from fastapi import HTTPException

    from src.pills.generation_run import GenerationLeaseLost, GenerationRun, queued_changes
    from src.pills.notes import NotesRepository
    from src.repository import PillRepository

    _, database, _, queue = api
    database.pill_note_revisions = FakeTable()
    database.pills.documents["pill-1"].update(queued_changes("old-job"))
    repository = PillRepository(database)
    run = await GenerationRun.claim(repository, "pill-1", "old-job", 0, legacy=False)
    assert run is not None
    assert await GenerationRun.claim(repository, "pill-1", "old-job", 0, legacy=False) is None

    responses_waiting = 0
    both_read = asyncio.Event()

    async def check(*_args):
        nonlocal responses_waiting
        responses_waiting += 1
        if responses_waiting == 2:
            both_read.set()
        await both_read.wait()

    database.pills.documents["pill-1"]["generation_lease_until"] = datetime.now(UTC) - timedelta(
        seconds=1
    )
    monkeypatch.setattr(pill_routes, "require_available_generation", check)
    attempts = await asyncio.wait_for(
        asyncio.gather(
            pill_routes.retry_study_pill("pill-1", "student-1", database),
            pill_routes.retry_study_pill("pill-1", "student-1", database),
            return_exceptions=True,
        ),
        timeout=2,
    )
    assert sorted(getattr(result, "status_code", 202) for result in attempts) == [202, 409]
    new_job = queue.call_args.args[1]
    queue.assert_called_once()
    assert new_job != "old-job"
    new_run = await GenerationRun.claim(repository, "pill-1", new_job, 0, legacy=False)
    assert new_run is not None and new_run.output_id != run.output_id
    with pytest.raises(GenerationLeaseLost):
        await run.update(progress=99)
    notes = NotesRepository(database)
    with pytest.raises(HTTPException) as conflict:
        await notes.commit(
            run.pill,
            {"_id": "old-snapshot", "user_id": "student-1"},
            None,
            status="processing",
            generation_criteria=run.criteria,
            changes={"status": "ready", "published_generation_id": run.output_id},
        )
    assert conflict.value.status_code == 409
    assert not database.pill_note_revisions.documents
    await notes.commit(
        new_run.pill,
        {"_id": "new-snapshot", "user_id": "student-1"},
        None,
        status="processing",
        generation_criteria=new_run.criteria,
        changes={"status": "ready", "published_generation_id": new_run.output_id},
    )
    assert database.pills.documents["pill-1"]["published_generation_id"] == new_run.output_id
