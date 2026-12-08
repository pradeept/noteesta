import asyncio
import logging

import httpx
from botocore.exceptions import BotoCoreError, ClientError
from pymongo.errors import PyMongoError

from src.database import close_database, get_database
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


async def _process_pill_in_worker(self, pill_id: str) -> None:
    """Keep all task database work on one loop and close its client with that loop."""

    try:
        await process_pill(pill_id)
    except RETRYABLE_ERRORS:
        will_retry = self.request.retries < self.max_retries
        logger.exception(
            "Pill %s: temporary dependency failure on attempt %d/%d%s",
            pill_id,
            self.request.retries + 1,
            self.max_retries + 1,
            "; scheduling a retry" if will_retry else "; retries exhausted",
        )
        if will_retry:
            try:
                await PillRepository(get_database()).update(
                    pill_id,
                    status="queued",
                    stage=(
                        "Temporary service issue; retrying "
                        f"(attempt {self.request.retries + 2} of {self.max_retries + 1})"
                    ),
                    error=None,
                )
            except Exception:
                logger.exception("Pill %s: could not record automatic retry status", pill_id)
        raise
    except Exception:
        logger.exception("Pill %s: task failed with a non-retryable error", pill_id)
        raise
    finally:
        await close_database()


@celery_app.task(
    bind=True,
    name="noteesta.process_pill",
    autoretry_for=RETRYABLE_ERRORS,
    retry_backoff=True,
    retry_jitter=True,
    max_retries=2,
)
def process_pill_task(self, pill_id: str) -> None:
    logger.info(
        "Pill %s: task %s received (attempt %d/%d)",
        pill_id,
        self.request.id,
        self.request.retries + 1,
        self.max_retries + 1,
    )
    asyncio.run(_process_pill_in_worker(self, pill_id))
    logger.info("Pill %s: task completed", pill_id)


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
