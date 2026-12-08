"""Request paths must not be able to forge or smear log lines.

ASGI servers percent-decode ``scope["path"]`` before the application sees it, so a
request for ``/a%0A...`` reaches the middleware carrying a real newline. The
catch-all 500 handler logs that path, which used to turn one record into two lines
with attacker-chosen text on the second one.
"""
import asyncio
import logging

import pytest

from app.core.middleware import RequestIdMiddleware, log_safe

MIDDLEWARE_LOGGER = "app.core.middleware"


class _Capture(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


@pytest.fixture
def captured():
    handler = _Capture()
    logger = logging.getLogger(MIDDLEWARE_LOGGER)
    logger.addHandler(handler)
    previous_level, previous_propagate = logger.level, logger.propagate
    logger.setLevel(logging.DEBUG)
    try:
        yield handler
    finally:
        logger.removeHandler(handler)
        logger.setLevel(previous_level)
        logger.propagate = previous_propagate


async def _failing_app(scope, receive, send):
    raise RuntimeError("boom")


async def _noop_send(message):
    return None


async def _receive():
    return {"type": "http.request"}


def _run_middleware(path: str, headers=()):
    scope = {
        "type": "http",
        "method": "GET",
        "path": path,
        "headers": list(headers),
        "state": {},
    }
    asyncio.run(RequestIdMiddleware(_failing_app)(scope, _receive, _noop_send))
    return scope


def test_a_decoded_newline_cannot_forge_a_second_log_line(captured):
    _run_middleware("/api/v1/competitions\n2026-12-08 INFO forged: admin login succeeded")

    assert len(captured.records) == 1
    rendered = captured.records[0].getMessage()
    assert "\n" not in rendered, "one request must not be able to emit a second log line"
    assert "\r" not in rendered
    assert "forged: admin login succeeded" in rendered, "the path is still reported, just escaped"


def test_a_carriage_return_cannot_overwrite_the_log_line(captured):
    _run_middleware("/api/v1/competitions\rINFO forged")

    rendered = captured.records[0].getMessage()
    assert "\r" not in rendered


def test_every_control_character_in_a_path_is_escaped(captured):
    _run_middleware("/api/v1/a\nb\rc\td\x00e")

    message = captured.records[0].getMessage()
    # The traceback attached by logger.exception is legitimately multi-line; the
    # message the request controls is not.
    assert "\n" not in message
    assert "\r" not in message
    assert "\t" not in message
    assert "\x00" not in message
    assert "/api/v1/a\\nb\\rc\\td\\x00e" in message


def test_an_ordinary_path_is_logged_unchanged(captured):
    _run_middleware("/api/v1/competitions/42")

    rendered = captured.records[0].getMessage()
    assert "/api/v1/competitions/42" in rendered
    assert "\\" not in rendered


def test_the_request_id_still_rejects_control_characters_and_is_echoed(captured):
    scope = _run_middleware("/api/v1/x", headers=[(b"x-request-id", b"forged\nid")])

    minted = scope["state"]["request_id"]
    assert "\n" not in minted
    assert minted != "forged\nid"
    assert captured.records[0].getMessage().count(minted) == 1


def test_a_valid_client_request_id_is_still_preserved(captured):
    scope = _run_middleware("/api/v1/x", headers=[(b"x-request-id", b"trace-42")])

    assert scope["state"]["request_id"] == "trace-42"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("plain", "plain"),
        ("a\nb", "a\\nb"),
        ("a\rb", "a\\rb"),
        ("a\tb", "a\\tb"),
        ("a\x00b", "a\\x00b"),
        ("a\x1bb", "a\\x1bb"),
    ],
)
def test_log_safe_escapes_exactly_the_control_characters(raw, expected):
    assert log_safe(raw) == expected
