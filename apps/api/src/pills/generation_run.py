"""Ownership and expiration of a single worker attempt."""

import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from pymongo.errors import PyMongoError

from src.pills.schemas import StudyPill
from src.repository import PillRepository

logger = logging.getLogger(__name__)
HEARTBEAT_SECONDS = 15
LEASE_DURATION = timedelta(seconds=90)
WAITING_STAGE = "Waiting for a worker"


class GenerationLeaseLost(Exception):
    """The worker can no longer publish changes for its attempt."""


def queued_changes(job_id: str) -> dict:
    return {
        "generation_job_id": job_id,
        "generation_attempt_id": None,
        "generation_lease_until": None,
        "generation_retry": 0,
        "status": "queued",
        "progress": 2,
        "stage": WAITING_STAGE,
        "error": None,
    }


def stopped_changes(pill: StudyPill, error: str) -> dict:
    return {
        "generation_attempt_id": None,
        "generation_lease_until": None,
        "status": "ready" if pill.artifact else "failed",
        "progress": 100 if pill.artifact else 0,
        "stage": "Previous notes preserved" if pill.artifact else "Generation stopped",
        "error": error,
    }


def observed_generation(pill: StudyPill) -> dict:
    return {
        "_id": pill.id,
        "user_id": pill.user_id,
        "status": pill.status,
        "generation_job_id": pill.generation_job_id,
        "generation_lease_until": pill.generation_lease_until,
    }


@dataclass
class GenerationRun:
    repository: PillRepository
    pill: StudyPill
    attempt_id: str

    @classmethod
    async def claim(
        cls, repository: PillRepository, pill_id: str, job_id: str, retries: int, *, legacy: bool
    ) -> "GenerationRun | None":
        attempt_id = str(uuid4())
        criteria = {
            "_id": pill_id,
            "status": "queued",
            "generation_job_id": None if legacy else job_id,
        }
        # Legacy messages were published before there was a stored job or retry number.
        if not legacy:
            criteria["generation_retry"] = retries
        pill = await repository.transition(
            criteria,
            generation_job_id=job_id,
            generation_retry=retries,
            generation_attempt_id=attempt_id,
            generation_lease_until=datetime.now(UTC) + LEASE_DURATION,
            status="processing",
            stage="Starting the study worker",
            progress=4,
            error=None,
        )
        return cls(repository, pill, attempt_id) if pill else None

    @property
    def output_id(self) -> str:
        return f"{self.pill.id}:{self.attempt_id}"

    def criteria(self) -> dict:
        return {
            "_id": self.pill.id,
            "user_id": self.pill.user_id,
            "status": "processing",
            "generation_job_id": self.pill.generation_job_id,
            "generation_attempt_id": self.attempt_id,
            "generation_lease_until": {"$gt": datetime.now(UTC)},
        }

    async def update(self, **changes) -> StudyPill:
        pill = await self.repository.transition(self.criteria(), **changes)
        if pill is None:
            raise GenerationLeaseLost
        return pill

    async def heartbeat(self) -> None:
        while True:
            await asyncio.sleep(HEARTBEAT_SECONDS)
            try:
                renewed = await self.repository.database.pills.update_one(
                    self.criteria(),
                    {"$set": {"generation_lease_until": datetime.now(UTC) + LEASE_DURATION}},
                )
            except PyMongoError:
                logger.warning("Could not renew generation lease for Pill %s", self.pill.id)
                continue
            if not renewed.matched_count:
                return
