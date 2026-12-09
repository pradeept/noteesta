import asyncio
import json
import logging
import re
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from celery.exceptions import OperationalError
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pymongo.asynchronous.database import AsyncDatabase

from src.ai_settings import CredentialError, preferred_generation
from src.common.schemas.schemas import (
    AskRequest,
    BulkPillCollectionUpdate,
    ChatAnswer,
    MaterialKey,
    Source,
    ThreeDCode,
)
from src.config import get_settings
from src.database import database_dependency
from src.dependencies.profile import current_user_id
from src.generation import GenerationError, resolve_generation, valid_selection
from src.models.schemas import GenerationSelection
from src.pills.generation_run import (
    WAITING_STAGE,
    observed_generation,
    queued_changes,
    stopped_changes,
)
from src.pills.notes import NotesRepository
from src.pills.schemas import StudyPill, StudyPillUpdate
from src.repository import PillRepository
from src.services.chat import answer_question
from src.services.exporting import build_export
from src.services.web_sources import WebImportError, website_url
from src.services.youtube import youtube_video_url
from src.storage import get_storage
from workers.tasks import process_pill_task

logger = logging.getLogger(__name__)

pills_router = APIRouter(prefix="/pills", tags=["study-pills"])


async def require_available_generation(
    selection: GenerationSelection,
    database: AsyncDatabase,
    user_id: str,
) -> None:
    try:
        await resolve_generation(database, user_id, selection)
    except (GenerationError, CredentialError) as error:
        raise HTTPException(status_code=503, detail=str(error)) from None


@pills_router.get("", response_model=list[StudyPill])
async def list_study_pills(
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> list[StudyPill]:
    return await PillRepository(database).list_for_user(user_id)


@pills_router.post("", response_model=StudyPill, status_code=status.HTTP_202_ACCEPTED)
async def create_study_pill(
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
    title: Annotated[str, Form(min_length=1, max_length=100)],
    subject: Annotated[str, Form(min_length=1, max_length=60)],
    selected_materials: Annotated[str, Form()] = '["notes"]',
    detail_level: Annotated[str, Form()] = "balanced",
    learner_level: Annotated[str, Form()] = "intermediate",
    target_exam_date: Annotated[str, Form()] = "",
    study_hours_per_day: Annotated[str, Form()] = "",
    youtube_url: Annotated[str, Form()] = "",
    website_urls: Annotated[str, Form()] = "[]",
    generation_provider: Annotated[str, Form()] = "",
    generation_model: Annotated[str, Form()] = "",
    files: Annotated[list[UploadFile] | None, File()] = None,
) -> StudyPill:
    settings = get_settings()
    try:
        generation = (
            GenerationSelection(
                provider=generation_provider,
                model=generation_model or settings.ollama_model,
            )
            if generation_provider
            else await preferred_generation(database, user_id)
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Generation choice is invalid.") from error

    if not valid_selection(generation):
        raise HTTPException(status_code=422, detail="Generation choice is unsupported.")
    if detail_level not in {"concise", "balanced", "detailed"}:
        raise HTTPException(status_code=422, detail="Detail level is invalid.")
    if learner_level not in {"beginner", "intermediate", "advanced"}:
        raise HTTPException(status_code=422, detail="Learner level is invalid.")
    try:
        hours = float(study_hours_per_day) if study_hours_per_day else None
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Study hours must be a number.") from error
    if hours is not None and not 0.25 <= hours <= 16:
        raise HTTPException(status_code=422, detail="Study hours must be between 0.25 and 16.")

    try:
        parsed_materials = [MaterialKey(item) for item in json.loads(selected_materials)]
    except (ValueError, TypeError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=422, detail="Selected materials are invalid.") from error
    parsed_materials = [item for item in parsed_materials if item != MaterialKey.mcqs]
    if MaterialKey.notes not in parsed_materials:
        parsed_materials.insert(0, MaterialKey.notes)

    normalized_youtube_url = youtube_url.strip()
    if normalized_youtube_url:
        try:
            normalized_youtube_url = youtube_video_url(normalized_youtube_url)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
    try:
        web_values = json.loads(website_urls)
        if not isinstance(web_values, list) or any(not isinstance(url, str) for url in web_values):
            raise WebImportError("Website URLs must be a JSON array of URL strings.")
        if len(web_values) > settings.web_max_pages:
            raise WebImportError(f"Choose at most {settings.web_max_pages} website pages per Pill.")
        normalized_web_urls = list(dict.fromkeys(website_url(url) for url in web_values))
    except (ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if not files and not normalized_youtube_url and not normalized_web_urls:
        raise HTTPException(
            status_code=422, detail="Add at least one file, YouTube link, or website page."
        )
    await require_available_generation(generation, database, user_id)

    # Validate form fields before writing source objects so rejected requests do
    # not leave orphaned uploads in object storage.
    pending_uploads: list[tuple[UploadFile, bytes]] = []
    for upload in files or []:
        content = await upload.read(settings.max_upload_bytes + 1)
        if len(content) > settings.max_upload_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"{upload.filename} exceeds the upload limit.",
            )
        pending_uploads.append((upload, content))

    storage = get_storage()
    pill_id = str(uuid4())
    sources: list[Source] = []
    for upload, content in pending_uploads:
        source_id = str(uuid4())
        filename = Path(upload.filename or "source").name
        object_key = f"users/{user_id}/pills/{pill_id}/originals/{source_id}-{filename}"
        await storage.put_bytes(
            object_key,
            content,
            upload.content_type or "application/octet-stream",
        )
        sources.append(
            Source(
                id=source_id,
                name=filename,
                kind=_source_kind(filename, upload.content_type or ""),
                detail=_file_detail(len(content)),
                object_key=object_key,
                original_available=True,
            )
        )

    if normalized_youtube_url:
        sources.append(
            Source(
                id=str(uuid4()),
                name="YouTube lesson",
                kind="youtube",
                detail="YouTube captions",
                url=normalized_youtube_url,
                original_available=False,
            )
        )
    sources.extend(
        Source(
            id=str(uuid4()),
            name=url,
            kind="website",
            detail="Website page",
            url=url,
            original_available=False,
        )
        for url in normalized_web_urls
    )

    pill = StudyPill(
        id=pill_id,
        user_id=user_id,
        title=title.strip(),
        subject=subject.strip(),
        processing_duration_seconds=0,
        status="queued",
        progress=2,
        stage=WAITING_STAGE,
        generation_job_id=str(uuid4()),
        selected_materials=parsed_materials,
        generation=generation,
        sources=sources,
        settings={
            "detail_level": detail_level,
            "learner_level": learner_level,
            "target_exam_date": target_exam_date or None,
            "study_hours_per_day": hours,
        },
    )
    repository = PillRepository(database)
    await repository.create(pill)
    return await dispatch_generation(repository, pill)


@pills_router.patch("/{pill_id}", response_model=StudyPill)
async def update_study_pill(
    pill_id: str,
    body: StudyPillUpdate,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> StudyPill:
    repository = PillRepository(database)
    pill = await repository.get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    changes = body.model_dump(exclude_unset=True, by_alias=False)
    if "title" in changes:
        title = (changes["title"] or "").strip()
        if not title:
            raise HTTPException(status_code=422, detail="Title cannot be empty.")
        changes["title"] = title
    if "description" in changes and changes["description"] is not None:
        changes["description"] = changes["description"].strip() or None
    if "tags" in changes and changes["tags"] is not None:
        tags = []
        seen = set()
        for tag in changes["tags"]:
            normalized = tag.strip()
            key = normalized.casefold()
            if normalized and key not in seen:
                if len(normalized) > 40:
                    raise HTTPException(
                        status_code=422,
                        detail="Tags must be 40 characters or fewer.",
                    )
                seen.add(key)
                tags.append(normalized)
        changes["tags"] = tags
    if changes.get("collection_id"):
        collection = await database.collections.find_one(
            {"_id": changes["collection_id"], "user_id": user_id}
        )
        if collection is None:
            raise HTTPException(status_code=404, detail="Collection not found.")
    if not changes:
        return pill
    updated = await repository.update(pill_id, **changes)
    if updated is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    return updated


@pills_router.patch("/bulk/collection", response_model=list[StudyPill])
async def bulk_update_pill_collection(
    body: BulkPillCollectionUpdate,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> list[StudyPill]:
    pill_ids = list(dict.fromkeys(body.pill_ids))
    if body.collection_id:
        collection = await database.collections.find_one(
            {"_id": body.collection_id, "user_id": user_id}
        )
        if collection is None:
            raise HTTPException(status_code=404, detail="Collection not found.")
    matches = [
        document
        async for document in database.pills.find({"_id": {"$in": pill_ids}, "user_id": user_id})
    ]
    if len(matches) != len(pill_ids):
        raise HTTPException(status_code=404, detail="One or more Study Pills were not found.")
    await database.pills.update_many(
        {"_id": {"$in": pill_ids}, "user_id": user_id},
        {"$set": {"collection_id": body.collection_id, "updated_at": datetime.now(UTC)}},
    )
    updated = [
        document
        async for document in database.pills.find({"_id": {"$in": pill_ids}, "user_id": user_id})
    ]
    return [StudyPill.model_validate({**document, "id": document["_id"]}) for document in updated]


@pills_router.get("/{pill_id}", response_model=StudyPill)
async def get_study_pill(
    pill_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> StudyPill:
    pill = await PillRepository(database).get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if pill.artifact:
        storage = get_storage()
        for visual in pill.artifact.visuals:
            if visual.asset_key:
                visual.asset_url = await storage.presigned_url(visual.asset_key)
    return pill


@pills_router.get("/{pill_id}/three-d", response_model=ThreeDCode)
async def get_three_d_artifact(
    pill_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> ThreeDCode:
    repository = PillRepository(database)
    pill = await repository.get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if pill.status != "ready":
        raise HTTPException(status_code=409, detail="This Study Pill is not ready.")
    if not pill.artifact or not pill.artifact.three_d or pill.artifact.three_d.status != "ready":
        raise HTTPException(status_code=404, detail="This Study Pill has no 3D model.")
    code = await repository.get_three_d(pill.published_generation_id or pill_id, user_id)
    if code is None:
        raise HTTPException(status_code=404, detail="This Study Pill has no 3D model.")
    return ThreeDCode(javascript=code["javascript"], version=code["version"])


@pills_router.post("/{pill_id}/chat", response_model=ChatAnswer)
async def chat_with_pill(
    pill_id: str,
    body: AskRequest,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> ChatAnswer:
    pill = await PillRepository(database).get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if pill.status != "ready":
        raise HTTPException(status_code=409, detail="This Study Pill is still being processed.")
    return await answer_question(
        database,
        pill_id=pill_id,
        user_id=user_id,
        question=body.question,
        generation=pill.generation,
        retrieval_id=pill.published_generation_id,
    )


async def dispatch_generation(repository: PillRepository, pill: StudyPill) -> StudyPill:
    try:
        await asyncio.to_thread(process_pill_task.delay, pill.id, pill.generation_job_id)
    except (OperationalError, ConnectionError, TimeoutError):
        logger.exception("Pill %s: could not publish generation job", pill.id)
        updated = await repository.transition(
            observed_generation(pill),
            **stopped_changes(pill, "Could not reach the generation queue. Retry generation."),
        )
        return updated or await repository.get(pill.id, pill.user_id) or pill
    if get_settings().celery_task_always_eager:
        return await repository.get(pill.id, pill.user_id) or pill
    return pill


@pills_router.post(
    "/{pill_id}/retry", response_model=StudyPill, status_code=status.HTTP_202_ACCEPTED
)
async def retry_study_pill(
    pill_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> StudyPill:
    repository = PillRepository(database)
    pill = await repository.get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if pill.status not in {"failed", "ready"} and not pill.generation_interrupted:
        raise HTTPException(status_code=409, detail="This Study Pill is already being processed.")
    await require_available_generation(pill.generation, database, user_id)
    updated = await repository.transition(observed_generation(pill), **queued_changes(str(uuid4())))
    if updated is None:
        raise HTTPException(status_code=409, detail="Generation changed. Check the latest status.")
    return await dispatch_generation(repository, updated)


@pills_router.post("/{pill_id}/stop", response_model=StudyPill)
async def stop_study_pill(
    pill_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> StudyPill:
    repository = PillRepository(database)
    pill = await repository.get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if not pill.generation_interrupted:
        raise HTTPException(status_code=409, detail="This generation can no longer be stopped.")
    updated = await repository.transition(
        observed_generation(pill),
        **stopped_changes(pill, "The worker lost its connection. You can retry generation."),
    )
    if updated is None:
        raise HTTPException(status_code=409, detail="Generation changed. Check the latest status.")
    return updated


@pills_router.post("/{pill_id}/export")
async def export_study_pill(
    pill_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    database: Annotated[AsyncDatabase, Depends(database_dependency)],
) -> StreamingResponse:
    pill = await PillRepository(database).get(pill_id, user_id)
    if pill is None:
        raise HTTPException(status_code=404, detail="Study Pill not found.")
    if pill.status != "ready" or not pill.artifact:
        raise HTTPException(status_code=409, detail="This Study Pill is not ready to export.")
    notes = await NotesRepository(database).current(pill)
    archive = await build_export(pill, get_storage(), notes)
    filename = re.sub(r"[^a-z0-9]+", "-", pill.title.lower()).strip("-")[:80]
    filename = filename or "study-pill"
    return StreamingResponse(
        BytesIO(archive),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}.zip"'},
    )


def _source_kind(filename: str, content_type: str) -> str:
    suffix = Path(filename).suffix.lower()
    if content_type.startswith("audio/"):
        return "audio"
    if content_type.startswith("video/"):
        return "video"
    if content_type.startswith("image/"):
        return "image"
    if suffix == ".pdf":
        return "pdf"
    return "document"


def _file_detail(size: int) -> str:
    if size < 1024 * 1024:
        return f"{max(1, round(size / 1024))} KB"
    return f"{size / (1024 * 1024):.1f} MB"
