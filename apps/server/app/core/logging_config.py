"""Applies settings.log_level to the application loggers.

Uvicorn configures its own loggers and handlers, so this only sets levels and
installs a root handler when nothing else has claimed the root logger.
"""
import logging


def resolve_level(level: str) -> int:
    candidate = getattr(logging, str(level).upper(), None)
    if isinstance(candidate, bool) or not isinstance(candidate, int):
        return logging.INFO
    return candidate


def configure_logging(level: str) -> int:
    numeric = resolve_level(level)
    root = logging.getLogger()
    root.setLevel(numeric)
    logging.getLogger("app").setLevel(numeric)
    if not root.handlers:
        logging.basicConfig(level=numeric,
                            format="%(asctime)s %(levelname)s %(name)s %(message)s")
    return numeric
