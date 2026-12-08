from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.ai_settings import CredentialError
from src.auth.router import router as auth_router
from src.auth.security import validate_auth_settings
from src.collections.router import router as collections_router
from src.config import get_settings
from src.database import close_database, ensure_indexes
from src.generation import GenerationError
from src.health.router import health_router
from src.library.router import router as library_router
from src.models.router import router as models_router
from src.pills.notes import router as notes_router
from src.pills.quizzes import router as quizzes_router
from src.pills.router import pills_router
from src.settings.router import router as settings_router
from src.sources.router import router as sources_router
from src.storage import get_storage


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    validate_auth_settings()
    await ensure_indexes()
    await get_storage().ensure_bucket()
    yield
    await close_database()


app = FastAPI(
    title="Noteesta API",
    version="0.1.0",
    summary="Evidence-backed Study Pill generation",
    lifespan=lifespan,
)
settings = get_settings()


@app.exception_handler(GenerationError)
async def generation_error_handler(_request, error):
    return JSONResponse(status_code=502, content={"detail": str(error)})


@app.exception_handler(CredentialError)
async def credential_error_handler(_request, error):
    return JSONResponse(status_code=503, content={"detail": str(error)})


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Noteesta-Client"],
)


@app.middleware("http")
async def private_cache_headers(request, call_next):
    if request.url.path.startswith("/api/v1/auth") and not get_settings().noteesta_auth_enabled:
        return JSONResponse(
            status_code=404,
            content={"detail": "Authentication is disabled."},
            headers={"Cache-Control": "no-store"},
        )
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth_router, prefix="/api/v1")
app.include_router(health_router, prefix="/api/v1")
app.include_router(pills_router, prefix="/api/v1")
app.include_router(quizzes_router, prefix="/api/v1")
app.include_router(notes_router, prefix="/api/v1")
app.include_router(collections_router, prefix="/api/v1")
app.include_router(library_router, prefix="/api/v1")
app.include_router(models_router, prefix="/api/v1")
app.include_router(settings_router, prefix="/api/v1")
app.include_router(sources_router, prefix="/api/v1")


@app.get("/api/v1/config")
async def runtime_config():
    enabled = get_settings().noteesta_auth_enabled
    return {
        "authEnabled": enabled,
        "localUser": (
            None
            if enabled
            else {
                "id": "local-workspace",
                "email": "",
                "displayName": "Local workspace",
                "emailVerified": True,
                "loginMethods": [],
            }
        ),
    }
