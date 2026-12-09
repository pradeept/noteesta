from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import File, Form, UploadFile
from pydantic import Field, computed_field

from src.common.schemas.schemas import ApiModel, MaterialKey, Source, StudyArtifact
from src.models.schemas import GenerationSelection, default_generation


def utc_now():
    return datetime.now(UTC)


class StudyPill(ApiModel):
    id: str
    user_id: str = Field(exclude=True)
    title: str
    subject: str
    description: str | None = None
    tags: list[str] = Field(default_factory=list)
    collection_id: str | None = None
    status: Literal["draft", "queued", "processing", "ready", "failed"] = "draft"
    progress: int = Field(default=0, ge=0, le=100)
    stage: str | None = None
    selected_materials: list[MaterialKey] = Field(default_factory=lambda: [MaterialKey.notes])
    generation: GenerationSelection = Field(default_factory=default_generation)
    effective_generation: GenerationSelection | None = None
    sources: list[Source] = Field(default_factory=list)
    artifact: StudyArtifact | None = None
    notes_revision_id: str | None = None
    updated_at: datetime = Field(default_factory=utc_now)
    generation_job_id: str | None = Field(default=None, exclude=True)
    generation_lease_until: datetime | None = Field(default=None, exclude=True)
    published_generation_id: str | None = Field(default=None, exclude=True)
    processing_duration_seconds: int | None = None
    error: str | None = None
    settings: dict[str, Any] = Field(default_factory=dict, exclude=True)

    @computed_field
    @property
    def generation_interrupted(self) -> bool:
        return self.status == "processing" and (
            self.generation_lease_until is None or self.generation_lease_until <= utc_now()
        )


class StudyPillCreate(ApiModel):
    title: Annotated[str, Form(min_length=1, max_length=100)]
    subject: Annotated[str, Form(min_length=1, max_length=60)]
    selected_materials: Annotated[str, Form()] = '["notes"]'
    detail_level: Annotated[str, Form()] = "balanced"
    learner_level: Annotated[str, Form()] = "intermediate"
    target_exam_date: Annotated[str, Form()] = ""
    study_hours_per_day: Annotated[str, Form()] = ""
    youtube_url: Annotated[str, Form()] = ""
    website_urls: Annotated[str, Form()] = "[]"
    generation_provider: Annotated[str, Form()] = "ollama"
    generation_model: Annotated[str, Form()] = ""
    files: Annotated[list[UploadFile] | None, File()] = None


class StudyPillUpdate(ApiModel):
    title: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    tags: list[str] | None = Field(default=None, max_length=20)
    collection_id: str | None = None
