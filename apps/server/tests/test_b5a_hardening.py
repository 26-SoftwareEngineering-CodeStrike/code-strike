"""B5a reliability and security invariants: readiness, request tracing, register limits,
conditional images and the deadline worker."""
import base64
import os
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select, text
from sqlalchemy.exc import OperationalError

from app.api.v1.routes import health as health_module
from app.core.config import Settings, get_settings
from app.core.exceptions import DomainError
from app.core.security import hash_password, token_digest
from app.db.session import get_engine, get_session
from app.main import create_app
from app.modules.auth import service as auth_service
from app.modules.auth.models import AuthAttempt
from test_content_moderation import approve, competition, complete_profile, png

MYSQL_ONLY = pytest.mark.skipif(not os.getenv("TEST_MYSQL_URL"), reason="needs a real MySQL server")


def settings_with(**changes) -> Settings:
    return get_settings().model_copy(update=changes)


@pytest.fixture
def environment(monkeypatch):
    """Applies environment changes and keeps the settings and engine caches honest."""
    def apply(**values):
        for key, value in values.items():
            if value is None:
                monkeypatch.delenv(key, raising=False)
            else:
                monkeypatch.setenv(key, value)
        get_settings.cache_clear()
        get_engine.cache_clear()
    yield apply
    get_settings.cache_clear()
    get_engine.cache_clear()


def session_override(factory):
    def override():
        session = factory()
        try:
            yield session
        finally:
            session.close()
    return override


@pytest.fixture
def cors_client(db_session_factory, environment):
    environment(CORS_ORIGINS="https://campus.example")
    application = create_app()
    application.dependency_overrides[get_session] = session_override(db_session_factory)
    return TestClient(application, raise_server_exceptions=False)


# --------------------------------------------------------------------------- readiness


def test_health_stays_database_free(environment, monkeypatch):
    environment(DATABASE_URL=None)

    def explode():
        raise AssertionError("the liveness probe must not build an engine")

    monkeypatch.setattr(health_module, "get_engine", explode)
    response = TestClient(create_app()).get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_ready_reports_a_reachable_database(environment):
    environment(DATABASE_URL="sqlite://")
    response = TestClient(create_app()).get("/api/v1/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "service": "CodeStrike API", "api_version": "v1"}


def test_ready_reports_a_structured_503_without_configuration(environment):
    environment(DATABASE_URL=None)
    response = TestClient(create_app()).get("/api/v1/ready", headers={"X-Request-ID": "probe-503"})

    assert response.status_code == 503
    assert response.json() == {
        "code": "DATABASE_UNAVAILABLE",
        "message": "Database is not configured.",
        "requestId": "probe-503",
    }
    assert response.headers["x-request-id"] == "probe-503"


def test_ready_hides_the_failure_detail_when_the_database_is_unreachable(environment, monkeypatch):
    environment(DATABASE_URL="mysql+pymysql://root:secret@10.0.0.9:3306/app")

    def unreachable():
        raise OperationalError("SELECT 1", {}, Exception("Access denied for user 'root'@'10.0.0.9'"))

    monkeypatch.setattr(health_module, "get_engine", unreachable)
    response = TestClient(create_app()).get("/api/v1/ready")

    assert response.status_code == 503
    assert response.json()["code"] == "DATABASE_UNAVAILABLE"
    assert response.json()["message"] == "Database is not reachable."
    assert "root" not in response.text and "10.0.0.9" not in response.text
    assert "secret" not in response.text and "Traceback" not in response.text


def test_engine_recycles_connections_and_keeps_pre_ping(environment):
    environment(DATABASE_URL="sqlite://")
    engine = get_engine()

    assert engine.pool._recycle == 1800
    assert engine.pool._pre_ping is True


# ------------------------------------------------------------------- request identifier


def test_request_id_is_echoed_when_valid_and_replaced_when_not():
    api = TestClient(create_app())
    assert api.get("/api/v1/health", headers={"X-Request-ID": "trace-42"}).headers["x-request-id"] == "trace-42"

    generated = api.get("/api/v1/health", headers={"X-Request-ID": "not valid!"}).headers["x-request-id"]
    assert generated != "not valid!"
    assert len(generated) == 36 and generated.count("-") == 4

    over_long = api.get("/api/v1/health", headers={"X-Request-ID": "a" * 65}).headers["x-request-id"]
    assert over_long != "a" * 65
    assert api.get("/api/v1/health").headers["x-request-id"]


def test_structured_errors_carry_the_same_request_id(client):
    response = client.get("/api/v1/posts/does-not-exist", headers={"X-Request-ID": "trace-error"})

    assert response.status_code == 404
    assert response.json() == {"code": "NOT_FOUND", "message": "Post not found.", "requestId": "trace-error"}
    assert response.headers["x-request-id"] == "trace-error"

    invalid = client.post("/api/v1/auth/register", json={"username": "x"},
                          headers={"X-Request-ID": "trace-422"})
    assert invalid.status_code == 422
    assert invalid.json()["code"] == "VALIDATION_ERROR"
    assert invalid.json()["requestId"] == "trace-422"
    assert invalid.headers["x-request-id"] == "trace-422"


def test_unexpected_errors_become_a_safe_500():
    application = create_app()

    @application.get("/boom")
    def boom():
        raise RuntimeError("password=hunter2 token=abc123")

    api = TestClient(application, raise_server_exceptions=False)
    response = api.get("/boom", headers={"X-Request-ID": "trace-500"})

    assert response.status_code == 500
    assert response.json() == {
        "code": "INTERNAL_ERROR",
        "message": "An unexpected error occurred.",
        "requestId": "trace-500",
    }
    assert response.headers["x-request-id"] == "trace-500"
    assert "hunter2" not in response.text and "Traceback" not in response.text


def test_cors_exposes_the_identifier_and_allows_conditional_headers(cors_client):
    preflight = cors_client.options(
        "/api/v1/images/abc",
        headers={"Origin": "https://campus.example", "Access-Control-Request-Method": "GET",
                 "Access-Control-Request-Headers": "if-none-match"},
    )
    assert preflight.status_code == 200
    assert "if-none-match" in preflight.headers["access-control-allow-headers"].lower()

    response = cors_client.get("/api/v1/health", headers={"Origin": "https://campus.example"})
    exposed = response.headers["access-control-expose-headers"].lower()
    assert "x-request-id" in exposed and "etag" in exposed
    assert response.headers["x-request-id"]


def test_cors_headers_survive_an_unexpected_error(db_session_factory, environment):
    environment(CORS_ORIGINS="https://campus.example")
    application = create_app()

    @application.get("/boom")
    def boom():
        raise RuntimeError("unexpected")

    api = TestClient(application, raise_server_exceptions=False)
    response = api.get("/boom", headers={"Origin": "https://campus.example"})

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == "https://campus.example"
    assert response.headers["x-request-id"]


# ------------------------------------------------------------- registration rate limit


def register(api, username, **headers):
    return api.post("/api/v1/auth/register", json={"username": username, "password": "Str0ng-pass!"},
                    headers=headers or None)


def test_registration_succeeds_and_hashes_the_password(client, monkeypatch):
    seen = {}
    real_hash = hash_password

    def spy(password):
        seen["called"] = True
        return real_hash(password)

    monkeypatch.setattr(auth_service, "hash_password", spy)
    response = register(client, "b5a_normal_" + uuid4().hex[:8])

    assert response.status_code == 201
    assert seen["called"] is True
    assert response.json()["user"]["role"] == "Student"


def test_configurable_registration_limit_rejects_further_attempts(client, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=2))
    prefix = uuid4().hex[:8]

    assert register(client, f"b5a_{prefix}_1").status_code == 201
    assert register(client, f"b5a_{prefix}_2").status_code == 201
    rejected = register(client, f"b5a_{prefix}_3")

    assert rejected.status_code == 429
    assert rejected.json()["code"] == "RATE_LIMITED"


def test_failed_registrations_still_consume_the_window(client, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=2))
    prefix = uuid4().hex[:8]

    assert register(client, f"b5a_{prefix}_1").status_code == 201
    # A duplicate username fails after the reservation was already committed.
    assert register(client, f"b5a_{prefix}_1").status_code == 409
    third = register(client, f"b5a_{prefix}_2")

    assert third.status_code == 429
    assert third.json()["code"] == "RATE_LIMITED"


def test_the_window_expires(client, db_session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings",
                        lambda: settings_with(register_max_attempts=1, register_window_seconds=60))
    prefix = uuid4().hex[:8]
    assert register(client, f"b5a_{prefix}_1").status_code == 201
    assert register(client, f"b5a_{prefix}_2").status_code == 429

    key = token_digest("register:testclient")
    with db_session_factory.begin() as session:
        row = session.get(AuthAttempt, key)
        row.started_at = row.started_at.replace(year=row.started_at.year - 1)

    assert register(client, f"b5a_{prefix}_3").status_code == 201


def test_an_untrusted_header_cannot_change_the_identity(db_session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=1))
    from app.modules.auth import router as auth_router
    monkeypatch.setattr(auth_router, "get_settings", lambda: settings_with(trusted_proxies=[]))
    application = create_app()
    application.dependency_overrides[get_session] = session_override(db_session_factory)
    api = TestClient(application)
    prefix = uuid4().hex[:8]

    assert register(api, f"b5a_{prefix}_1").status_code == 201
    # A forged header from an untrusted peer must not open a second bucket.
    forged = register(api, f"b5a_{prefix}_2", **{"X-Real-IP": "203.0.113.7"})
    assert forged.status_code == 429


def test_a_trusted_proxy_header_separates_identities(db_session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=1))
    from app.modules.auth import router as auth_router
    monkeypatch.setattr(auth_router, "get_settings",
                        lambda: settings_with(trusted_proxies=["127.0.0.1"]))
    application = create_app()
    application.dependency_overrides[get_session] = session_override(db_session_factory)
    api = TestClient(application, client=("127.0.0.1", 50000))
    prefix = uuid4().hex[:8]

    assert register(api, f"b5a_{prefix}_1", **{"X-Real-IP": "198.51.100.1"}).status_code == 201
    # Same peer, different forwarded client: a separate bucket, so the limit is per student.
    assert register(api, f"b5a_{prefix}_2", **{"X-Real-IP": "198.51.100.2"}).status_code == 201
    # The first forwarded client has exhausted its own window.
    assert register(api, f"b5a_{prefix}_3", **{"X-Real-IP": "198.51.100.1"}).status_code == 429


def test_login_limits_are_untouched_by_the_registration_window(client, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=1))
    prefix = uuid4().hex[:8]
    assert register(client, f"b5a_{prefix}_1").status_code == 201
    # The registration window is exhausted, but a login is a different scope.
    assert client.post("/api/v1/auth/login", json={"username": f"b5a_{prefix}_1",
                                                   "password": "Str0ng-pass!"}).status_code == 200


@MYSQL_ONLY
def test_the_limit_row_is_committed_and_unlocked_before_hashing(client, db_session_factory, monkeypatch):
    """The reservation must be durable and unlocked while PBKDF2 runs."""
    prefix = uuid4().hex[:8]
    key = token_digest("register:testclient")
    observed = {}
    real_hash = hash_password

    def spy(password):
        with db_session_factory() as other:
            observed["count"] = other.execute(
                select(AuthAttempt.count).where(AuthAttempt.key == key)).scalar()
            # NOWAIT fails immediately if the registration transaction still holds the row.
            other.execute(text("SELECT `count` FROM auth_attempts WHERE `key` = :key FOR UPDATE NOWAIT"),
                          {"key": key})
            observed["unlocked"] = True
        return real_hash(password)

    monkeypatch.setattr(auth_service, "hash_password", spy)
    assert register(client, f"b5a_{prefix}_1").status_code == 201

    assert observed["count"] == 1
    assert observed["unlocked"] is True


@MYSQL_ONLY
def test_concurrent_registrations_respect_the_window(db_session_factory, monkeypatch):
    monkeypatch.setattr(auth_service, "get_settings", lambda: settings_with(register_max_attempts=3))
    prefix = uuid4().hex[:8]

    def attempt(index):
        body = SimpleNamespace(username=f"b5a_{prefix}_{index}", password="Str0ng-pass!")
        with db_session_factory() as session:
            try:
                auth_service.register(session, body, "198.51.100.9")
                return 201
            except DomainError as error:
                return error.status

    with ThreadPoolExecutor(max_workers=6) as pool:
        outcomes = list(pool.map(attempt, range(6)))

    assert sorted(outcomes) == [201, 201, 201, 429, 429, 429]


# ---------------------------------------------------------------- conditional images


def image_post(client, student_headers, admin_headers):
    comp = competition(client, admin_headers)
    complete_profile(client, student_headers, admin_headers)
    post = client.post(f"/api/v1/competitions/{comp['id']}/posts", headers=student_headers, json={
        'text': 'With an image', 'images': [{'dataBase64': base64.b64encode(png()).decode()}]})
    assert post.status_code == 201, post.text
    return post.json()


def test_approved_image_is_revalidated_with_an_etag(client, student_headers, admin_headers):
    post = image_post(client, student_headers, admin_headers)
    path = '/api/v1/images/' + post['imageIds'][0]
    approve(client, admin_headers, post['revisionId'])

    first = client.get(path)
    assert first.status_code == 200
    assert first.content == png()
    assert first.headers['cache-control'] == 'private, no-cache'
    assert first.headers['etag'] == f'"img-{post["imageIds"][0]}"'
    assert first.headers['x-content-type-options'] == 'nosniff'

    revalidated = client.get(path, headers={'If-None-Match': first.headers['etag']})
    assert revalidated.status_code == 304
    assert revalidated.content == b''
    assert revalidated.headers['etag'] == first.headers['etag']

    # Weak comparison and the wildcard are part of the supported semantics.
    assert client.get(path, headers={'If-None-Match': 'W/' + first.headers['etag']}).status_code == 304
    assert client.get(path, headers={'If-None-Match': '*'}).status_code == 304

    stale = client.get(path, headers={'If-None-Match': '"img-something-else"'})
    assert stale.status_code == 200 and stale.content == png()
    assert client.get(path, headers={'If-None-Match': 'not-an-etag'}).status_code == 200


def test_a_304_never_reads_the_blob(client, db_session_factory, student_headers, admin_headers):
    post = image_post(client, student_headers, admin_headers)
    path = '/api/v1/images/' + post['imageIds'][0]
    approve(client, admin_headers, post['revisionId'])
    etag = client.get(path).headers['etag']

    statements = []
    engine = db_session_factory.kw['bind']

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        assert client.get(path, headers={'If-None-Match': etag}).status_code == 304
    finally:
        event.remove(engine, "before_cursor_execute", record)

    assert not [sql for sql in statements if 'content_images.data' in sql]


def test_restricted_images_keep_their_rules_and_gain_no_validator(client, student_headers,
                                                                   other_headers, admin_headers):
    post = image_post(client, student_headers, admin_headers)
    path = '/api/v1/images/' + post['imageIds'][0]

    assert client.get(path).status_code == 404
    assert client.get(path, headers=other_headers).status_code == 404

    owner = client.get(path, headers=student_headers)
    assert owner.status_code == 200 and owner.content == png()
    assert owner.headers['cache-control'] == 'private, no-store'
    assert 'etag' not in owner.headers

    # A guessed validator must not turn the private image into a cached one.
    guessed = client.get(path, headers={**student_headers, 'If-None-Match': f'"img-{post["imageIds"][0]}"'})
    assert guessed.status_code == 200 and guessed.content == png()
    assert guessed.headers['cache-control'] == 'private, no-store'


def test_moderation_removal_beats_a_previously_valid_etag(client, student_headers, admin_headers):
    post = image_post(client, student_headers, admin_headers)
    path = '/api/v1/images/' + post['imageIds'][0]
    approve(client, admin_headers, post['revisionId'])
    etag = client.get(path).headers['etag']
    assert client.get(path, headers={'If-None-Match': etag}).status_code == 304

    removed = client.post('/api/v1/moderation/' + post['revisionId'], headers=admin_headers,
                          json={'action': 'Remove', 'reason': 'Policy violation'})
    assert removed.status_code == 200

    assert client.get(path, headers={'If-None-Match': etag}).status_code == 404


def test_an_unpublished_competition_withdraws_the_image(client, student_headers, admin_headers):
    post = image_post(client, student_headers, admin_headers)
    path = '/api/v1/images/' + post['imageIds'][0]
    approve(client, admin_headers, post['revisionId'])
    etag = client.get(path).headers['etag']

    unpublished = client.patch('/api/v1/competitions/' + post['competitionId'], headers=admin_headers,
                               json={'published': False})
    assert unpublished.status_code == 200, unpublished.text

    assert client.get(path, headers={'If-None-Match': etag}).status_code == 404


# ------------------------------------------------------------------------- worker


def test_worker_backoff_doubles_and_stops_at_sixty_seconds():
    from scripts.expire_deadlines import MAX_BACKOFF_SECONDS, next_backoff

    assert MAX_BACKOFF_SECONDS == 60.0
    sequence, current = [], 0.0
    for _ in range(6):
        current = next_backoff(current, 5.0)
        sequence.append(current)
    assert sequence == [5.0, 10.0, 20.0, 40.0, 60.0, 60.0]


class RecordingWaiter:
    """Stands in for the interruptible wait so the requested timeouts are observable."""

    def __init__(self, stop_after):
        self.timeouts = []
        self.stop_after = stop_after

    def __call__(self, stop, timeout):
        self.timeouts.append(timeout)
        return len(self.timeouts) >= self.stop_after


def test_worker_backs_off_on_transient_failures_and_resets_after_success():
    from scripts.expire_deadlines import run_forever

    calls = {"n": 0}

    def sweep():
        calls["n"] += 1
        if calls["n"] <= 3:
            raise OperationalError("SELECT 1", {}, Exception("server has gone away"))
        return 0

    waiter = RecordingWaiter(stop_after=5)
    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [5.0, 10.0, 20.0, 5.0, 5.0]


def test_worker_reports_programming_errors_without_growing_the_backoff():
    from scripts.expire_deadlines import run_forever

    def sweep():
        raise ValueError("broken invariant")

    waiter = RecordingWaiter(stop_after=2)
    run_forever(threading.Event(), 7.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [7.0, 7.0]


def test_worker_once_reraises():
    from scripts.expire_deadlines import run_forever

    def sweep():
        raise OperationalError("SELECT 1", {}, Exception("down"))

    with pytest.raises(OperationalError):
        run_forever(threading.Event(), 5.0, once=True, sweep=sweep)


def test_the_idle_wait_returns_as_soon_as_the_stop_event_is_set():
    from scripts.expire_deadlines import wait_for_stop

    stop = threading.Event()
    threading.Timer(0.05, stop.set).start()
    started = time.monotonic()

    assert wait_for_stop(stop, 30) is True
    assert time.monotonic() - started < 5


def test_worker_signal_handler_requests_a_clean_stop():
    from scripts.expire_deadlines import install_signal_handlers

    stop = threading.Event()
    previous = {name: signal.getsignal(getattr(signal, name)) for name in ("SIGINT", "SIGTERM")}
    try:
        install_signal_handlers(stop)
        assert not stop.is_set()
        signal.getsignal(signal.SIGTERM)(signal.SIGTERM, None)
        assert stop.is_set()
    finally:
        for name, handler in previous.items():
            signal.signal(getattr(signal, name), handler)


def test_worker_interrupts_an_idle_wait_on_a_real_signal():
    """Starts the real worker and interrupts it while it waits between sweeps."""
    script = Path(__file__).resolve().parents[1] / "scripts" / "expire_deadlines.py"
    environment = {**os.environ, "DATABASE_URL": os.getenv("TEST_MYSQL_URL", "sqlite://"),
                   "LOG_LEVEL": "INFO"}
    process = subprocess.Popen(
        [sys.executable, str(script), "--interval", "300"],
        env=environment, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        **({"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {}),
    )
    try:
        time.sleep(3)
        # Windows delivers an interrupt to a process group as CTRL_BREAK.
        process.send_signal(signal.CTRL_BREAK_EVENT if os.name == "nt" else signal.SIGTERM)
        started = time.monotonic()
        output = process.communicate(timeout=30)[0]
        elapsed = time.monotonic() - started
    finally:
        if process.poll() is None:
            process.kill()

    assert process.returncode == 0, output
    assert elapsed < 10
    assert "Worker stopped" in output
