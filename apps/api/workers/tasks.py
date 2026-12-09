import asyncio
import logging
import time
from contextlib import suppress
from uuid import uuid4

import httpx
from botocore.exceptions import BotoCoreError, ClientError
from celery.exceptions import Reject
from celery.utils.time import get_exponential_backoff_interval
from pymongo.errors import PyMongoError

from src.database import close_database, get_database
from src.pills.generation_run import GenerationLeaseLost, GenerationRun, stopped_changes
from src.repository import PillRepository
from src.services.pipeline import process_pill
from workers.celery_app import celery_app

logger = logging.getLogger(__name__)
RETRYABLE_ERRORS = (
    ConnectionError,
    TimeoutError,
    httpx.TransportError,
    PyMongoError,
    BotoCoreError,
    ClientError,
)


async def _process_pill_in_worker(
    pill_id: str, job_id: str, ordinal: int, *, legacy: bool, can_retry: bool
) -> tuple[Exception, int] | None:
    """Keep the claim, heartbeat, and pipeline on the same database event loop."""
    try:
        try:
            run = await GenerationRun.claim(
                PillRepository(get_database()), pill_id, job_id, ordinal, legacy=legacy
            )
        except PyMongoError as error:
            if can_retry:
                return error, ordinal
            raise
        if not run:
            return None

        heartbeat = asyncio.create_task(run.heartbeat())
        started = time.monotonic()
        try:
            await process_pill(pill_id, run)
        except GenerationLeaseLost:
            logger.info("Pill %s: generation attempt lost its lease", pill_id)
        except Exception as error:
            logger.exception("Pill %s: generation attempt failed", pill_id)
            duration = (run.pill.processing_duration_seconds or 0) + max(
                1, round(time.monotonic() - started)
            )
            try:
                if isinstance(error, RETRYABLE_ERRORS) and can_retry:
                    await run.update(
                        status="queued",
                        stage="Temporary service issue; retrying",
                        generation_retry=ordinal + 1,
                        generation_attempt_id=None,
                        generation_lease_until=None,
                        processing_duration_seconds=duration,
                    )
                    return error, ordinal + 1
                await run.update(
                    **stopped_changes(run.pill, str(error)), processing_duration_seconds=duration
                )
            except GenerationLeaseLost:
                return None
            raise
        finally:
            heartbeat.cancel()
            with suppress(asyncio.CancelledError):
                await heartbeat
    finally:
        await close_database()
    return None


async def _record_retry_dispatch_failure(pill_id: str, job_id: str | None, ordinal: int) -> None:
    try:
        repository = PillRepository(get_database())
        pill = await repository.get(pill_id)
        if pill:
            await repository.transition(
                {
                    "_id": pill_id,
                    "status": "queued",
                    "generation_job_id": job_id,
                    "generation_retry": ordinal,
                },
                **stopped_changes(pill, "Could not reach the generation queue. Retry generation."),
            )
    finally:
        await close_database()


@celery_app.task(bind=True, name="noteesta.process_pill", max_retries=2)
def process_pill_task(self, pill_id: str, job_id: str | None = None, ordinal: int = 0) -> None:
    active_job = job_id or self.request.id or str(uuid4())
    retry = asyncio.run(
        _process_pill_in_worker(
            pill_id,
            active_job,
            ordinal,
            legacy=job_id is None,
            can_retry=self.request.retries < self.max_retries,
        )
    )
    if retry is None:
        return
    error, next_ordinal = retry
    # A claim failure keeps the legacy message shape until its job is first recorded.
    retry_job = job_id if next_ordinal == ordinal else active_job
    try:
        raise self.retry(
            args=(pill_id, retry_job, next_ordinal),
            exc=error,
            countdown=get_exponential_backoff_interval(
                factor=1, retries=self.request.retries, maximum=600, full_jitter=True
            ),
        )
    except Reject:
        try:
            asyncio.run(_record_retry_dispatch_failure(pill_id, retry_job, next_ordinal))
        except PyMongoError:
            logger.exception("Pill %s: could not record retry dispatch failure", pill_id)
        raise


@celery_app.task(
    bind=True,
    name="noteesta.generate_quiz",
    reject_on_worker_lost=True,
    autoretry_for=(PyMongoError,),
    retry_backoff=True,
    max_retries=2,
)
def generate_quiz_task(self, quiz_id: str, job: str) -> None:
    from src.services.quizzes import build_quiz

    async def run():
        try:
            recovering = bool(
                self.request.retries or (self.request.delivery_info or {}).get("redelivered")
            )
            await build_quiz(get_database(), quiz_id, job, redelivered=recovering)
        finally:
            await close_database()

    asyncio.run(run())
