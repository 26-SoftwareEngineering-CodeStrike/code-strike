"""Request identity and the catch-all error response.

This middleware sits inside CORSMiddleware, so the browser-facing CORS headers are
added to every response it produces, including the 500 below. A preflight that
CORSMiddleware answers by itself never reaches this middleware, so it carries no
X-Request-ID; that is a deliberate scope boundary and not a missing header.
"""
import json
import logging
import re
import uuid

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

REQUEST_ID_HEADER = "X-Request-ID"
_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

logger = logging.getLogger(__name__)


def resolve_request_id(raw: bytes | None) -> str:
    """Accept a well-formed client identifier, otherwise mint a fresh UUIDv4."""
    if raw:
        try:
            candidate = raw.decode("ascii")
        except UnicodeDecodeError:
            candidate = ""
        if _VALID_REQUEST_ID.match(candidate):
            return candidate
    return str(uuid.uuid4())


def log_safe(value: str) -> str:
    """Escape control characters so a request path cannot forge a second log line.

    ASGI servers percent-decode ``scope["path"]`` before the application sees it, so
    a request for ``/a%0A...`` arrives carrying a real newline. Left alone it turns
    one record into two lines, and the second one is attacker-chosen text.
    """
    return "".join(
        character if character.isprintable()
        else character.encode("unicode_escape").decode("ascii")
        for character in value
    )


def _incoming_request_id(scope: Scope) -> bytes | None:
    for name, value in scope.get("headers", []):
        if name == b"x-request-id":
            return value
    return None


class RequestIdMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = resolve_request_id(_incoming_request_id(scope))
        scope.setdefault("state", {})["request_id"] = request_id
        response_started = False

        async def send_with_id(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            logger.exception("Unhandled error [request_id=%s] %s %s",
                             request_id, scope.get("method", ""),
                             log_safe(scope.get("path", "")))
            if response_started:
                # The status line is already on the wire; a second response would corrupt it.
                raise
            await self._internal_error(send_with_id, request_id)

    @staticmethod
    async def _internal_error(send: Send, request_id: str) -> None:
        body = json.dumps({
            "code": "INTERNAL_ERROR",
            "message": "An unexpected error occurred.",
            "requestId": request_id,
        }).encode()
        await send({
            "type": "http.response.start",
            "status": 500,
            "headers": [(b"content-type", b"application/json"),
                        (b"content-length", str(len(body)).encode())],
        })
        await send({"type": "http.response.body", "body": body})
