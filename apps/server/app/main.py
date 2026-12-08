from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.exceptions import install_handlers
from app.core.logging_config import configure_logging
from app.core.middleware import REQUEST_ID_HEADER, RequestIdMiddleware


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url=f"{settings.api_prefix}/docs" if settings.enable_docs else None,
        openapi_url=f"{settings.api_prefix}/openapi.json" if settings.enable_docs else None,
    )
    application.include_router(api_router, prefix=settings.api_prefix)
    install_handlers(application)
    # Added first so that CORSMiddleware, added last, stays the outermost layer
    # and decorates the responses this middleware produces, the 500 included.
    application.add_middleware(RequestIdMiddleware)
    if settings.cors_origins:
        application.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                                   allow_headers=["Authorization", "Content-Type", "If-None-Match"],
                                   expose_headers=[REQUEST_ID_HEADER, "ETag"])
    return application


app = create_app()

