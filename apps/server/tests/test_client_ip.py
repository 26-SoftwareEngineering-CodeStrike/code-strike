"""Client addresses must collapse to one rate-limit identity per host.

A single machine can reach the API in several equivalent spellings. Before these
tests every spelling got its own registration bucket, which is the same escape as
forging a fresh X-Real-IP: the limit was per spelling rather than per host.
"""
import pytest
from fastapi.testclient import TestClient

from app.core.client_ip import client_identity
from app.core.config import get_settings
from app.db.session import get_session
from app.main import create_app
from app.modules.auth import router as auth_router
from app.modules.auth import service as auth_service

LOOPBACK = ["127.0.0.1/32"]


@pytest.fixture
def uuid_hex():
    from uuid import uuid4
    return uuid4().hex[:8]


class _Client:
    def __init__(self, host: str) -> None:
        self.host = host


class _Request:
    def __init__(self, host: str, real_ip: str | None = None) -> None:
        self.client = _Client(host)
        self.headers = {"x-real-ip": real_ip} if real_ip is not None else {}


def settings_with(**changes):
    return get_settings().model_copy(update=changes)


def session_override(factory):
    def override():
        session = factory()
        try:
            yield session
        finally:
            session.close()
    return override


# --------------------------------------------------------------------- canonical form


@pytest.mark.parametrize("spelling", [
    "2001:db8::1",
    "2001:DB8::1",
    "2001:db8:0:0:0:0:0:1",
    "2001:0db8:0000:0000:0000:0000:0000:0001",
])
def test_equivalent_ipv6_spellings_share_one_identity(spelling):
    identity = client_identity(_Request("127.0.0.1", spelling), LOOPBACK)
    assert identity == "2001:db8::1"


@pytest.mark.parametrize("spelling", [
    "203.0.113.7",
    "::ffff:203.0.113.7",
    "::FFFF:CB00:7107",
])
def test_an_ipv4_mapped_address_is_the_same_host_as_the_ipv4_address(spelling):
    identity = client_identity(_Request("127.0.0.1", spelling), LOOPBACK)
    assert identity == "203.0.113.7"


def test_the_peer_is_canonicalised_too():
    assert client_identity(_Request("::ffff:203.0.113.7"), []) == "203.0.113.7"
    assert client_identity(_Request("2001:0DB8:0000:0000:0000:0000:0000:0001"), []) == "2001:db8::1"


# ------------------------------------------------------------------ proxy boundaries


def test_an_untrusted_peer_cannot_choose_its_identity():
    assert client_identity(_Request("198.51.100.5", "203.0.113.7"), LOOPBACK) == "198.51.100.5"


@pytest.mark.parametrize("forwarded", ["not-an-ip", "", "203.0.113.999", "fe80::1%eth0", "1.2.3"])
def test_an_unusable_forwarded_address_falls_back_to_the_peer(forwarded):
    assert client_identity(_Request("127.0.0.1", forwarded), LOOPBACK) == "127.0.0.1"


def test_an_ipv4_mapped_proxy_peer_still_matches_an_ipv4_trusted_entry():
    # The proxy listens on an IPv4-mapped socket; the entry is written in plain IPv4.
    assert client_identity(_Request("::ffff:127.0.0.1", "203.0.113.7"), LOOPBACK) == "203.0.113.7"


def test_an_ipv4_peer_still_matches_an_ipv4_mapped_trusted_entry():
    assert client_identity(_Request("127.0.0.1", "203.0.113.7"), ["::ffff:127.0.0.0/104"]) == "203.0.113.7"


def test_a_malformed_trusted_entry_is_ignored_rather_than_trusted():
    assert client_identity(_Request("127.0.0.1", "203.0.113.7"), ["not-a-network"]) == "127.0.0.1"


# ------------------------------------------------------- registration rate limit


def register(api, username, headers=None):
    return api.post("/api/v1/auth/register",
                    json={"username": username, "password": "Str0ng-pass!"},
                    headers=headers or None)


def limited_client(db_session_factory, monkeypatch, trusted_proxies, attempts=1):
    monkeypatch.setattr(auth_service, "get_settings",
                        lambda: settings_with(register_max_attempts=attempts))
    monkeypatch.setattr(auth_router, "get_settings",
                        lambda: settings_with(trusted_proxies=trusted_proxies))
    application = create_app()
    application.dependency_overrides[get_session] = session_override(db_session_factory)
    return TestClient(application, client=("127.0.0.1", 50000))


def test_equivalent_spellings_of_one_client_share_a_single_registration_window(
    db_session_factory, monkeypatch, uuid_hex
):
    api = limited_client(db_session_factory, monkeypatch, ["127.0.0.1"])

    first = register(api, f"ip_{uuid_hex}_1", {"X-Real-IP": "2001:db8::1"})
    assert first.status_code == 201
    # The same host, spelled differently, must not open a second bucket.
    second = register(api, f"ip_{uuid_hex}_2", {"X-Real-IP": "2001:0db8:0000:0000:0000:0000:0000:0001"})
    assert second.status_code == 429
    assert second.json()["code"] == "RATE_LIMITED"


def test_an_ipv4_mapped_client_cannot_open_a_second_bucket(db_session_factory, monkeypatch, uuid_hex):
    api = limited_client(db_session_factory, monkeypatch, ["127.0.0.1"])

    assert register(api, f"ip_{uuid_hex}_1", {"X-Real-IP": "203.0.113.7"}).status_code == 201
    mapped = register(api, f"ip_{uuid_hex}_2", {"X-Real-IP": "::ffff:203.0.113.7"})
    assert mapped.status_code == 429
    assert mapped.json()["code"] == "RATE_LIMITED"


def test_genuinely_different_clients_still_get_separate_windows(
    db_session_factory, monkeypatch, uuid_hex
):
    api = limited_client(db_session_factory, monkeypatch, ["127.0.0.1"])

    assert register(api, f"ip_{uuid_hex}_1", {"X-Real-IP": "198.51.100.1"}).status_code == 201
    assert register(api, f"ip_{uuid_hex}_2", {"X-Real-IP": "198.51.100.2"}).status_code == 201
    # The first client has used its own window; the second is unaffected.
    assert register(api, f"ip_{uuid_hex}_3", {"X-Real-IP": "198.51.100.1"}).status_code == 429
    assert register(api, f"ip_{uuid_hex}_4", {"X-Real-IP": "198.51.100.2"}).status_code == 429


def test_an_untrusted_peer_still_cannot_rotate_its_identity(
    db_session_factory, monkeypatch, uuid_hex
):
    monkeypatch.setattr(auth_service, "get_settings",
                        lambda: settings_with(register_max_attempts=1))
    monkeypatch.setattr(auth_router, "get_settings", lambda: settings_with(trusted_proxies=[]))
    application = create_app()
    application.dependency_overrides[get_session] = session_override(db_session_factory)
    api = TestClient(application, client=("198.51.100.5", 50000))

    assert register(api, f"ip_{uuid_hex}_1").status_code == 201
    forged = register(api, f"ip_{uuid_hex}_2", {"X-Real-IP": "203.0.113.7"})
    assert forged.status_code == 429
