import logging
from typing import Literal

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import get_engine

router = APIRouter(tags=["system"])

logger = logging.getLogger(__name__)


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    api_version: Literal["v1"]


class ReadinessResponse(BaseModel):
    status: Literal["ready"]
    service: str
    api_version: Literal["v1"]


class ReadinessUnavailable(BaseModel):
    """The 503 body of /ready. It carries no host, credential or driver detail."""

    code: Literal["DATABASE_UNAVAILABLE"]
    message: str
    requestId: str | None = None


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Liveness only. It never touches the database, so it stays usable without DATABASE_URL."""
    settings = get_settings()
    return HealthResponse(status="ok", service=settings.app_name, api_version="v1")


def _unavailable(request: Request, message: str) -> JSONResponse:
    body = {"code": "DATABASE_UNAVAILABLE", "message": message}
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        body["requestId"] = request_id
    return JSONResponse(body, status_code=503)


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={503: {"model": ReadinessUnavailable, "description": "The database is not reachable."}},
)
def readiness_check(request: Request) -> Response:
    """Readiness. It runs a real SELECT 1 and reports the outcome without leaking the DSN."""
    settings = get_settings()
    if not settings.database_url:
        return _unavailable(request, "Database is not configured.")
    try:
        # The connection returns to the pool on context exit, on success and on failure alike.
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1")).scalar()
    except Exception as error:
        # Only the exception type is logged: driver messages can embed the host and the user.
        logger.warning("Readiness probe failed (%s).", type(error).__name__)
        return _unavailable(request, "Database is not reachable.")
    return ReadinessResponse(status="ready", service=settings.app_name, api_version="v1")
