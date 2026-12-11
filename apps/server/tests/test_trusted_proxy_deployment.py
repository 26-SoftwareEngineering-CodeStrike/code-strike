"""The deployment boundary that decides whose X-Real-IP the API is allowed to believe.

app/core/client_ip.py already refuses to honour X-Real-IP unless the socket peer
is listed in TRUSTED_PROXIES. That is only half of the control: the deployment
has to make the real Nginx peer the trusted one, has to stop Uvicorn rewriting
the socket peer before the application gets to validate it, and has to keep the
proxy from forwarding a client-supplied X-Real-IP. These tests cover both halves
-- the identity resolution and the configuration files that feed it -- without
needing Docker, Nginx or a database.
"""
import ipaddress
import re
from pathlib import Path

import pytest

from app.core.client_ip import client_identity

REPO_ROOT = Path(__file__).resolve().parents[3]
NGINX_CONF = REPO_ROOT / "deploy" / "nginx.conf"
COMPOSE_FILE = REPO_ROOT / "docker-compose.yml"
ENTRYPOINT = REPO_ROOT / "deploy" / "api-entrypoint.sh"

# The address docker-compose.yml pins the Nginx `web` container to on the `edge`
# network, and the single entry TRUSTED_PROXIES is allowed to contain.
NGINX_EDGE_IP = "172.30.10.10"
TRUSTED_PROXIES = [f"{NGINX_EDGE_IP}/32"]

# Every mutating authentication endpoint in app/modules/auth/router.py that
# creates, verifies or replaces a credential. GET /auth/me and POST /auth/logout
# are deliberately absent: neither can be brute-forced, and throttling the
# session read would punish a whole campus NAT for ordinary page loads.
RATE_LIMITED_AUTH_PATHS = {
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/password/change",
    "/api/v1/auth/password/recovery/code",
    "/api/v1/auth/password/recovery",
    "/api/v1/auth/email/code",
    "/api/v1/auth/email/verify",
}

SECURITY_HEADERS = (
    'add_header X-Content-Type-Options "nosniff" always;',
    'add_header X-Frame-Options "SAMEORIGIN" always;',
    'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
)


class _Client:
    def __init__(self, host: str) -> None:
        self.host = host


class _Request:
    def __init__(self, host: str, real_ip: str | None = None) -> None:
        self.client = _Client(host)
        self.headers = {"x-real-ip": real_ip} if real_ip is not None else {}


# ------------------------------------------------------- identity resolution


def test_the_nginx_peer_is_trusted_and_its_x_real_ip_is_honoured():
    assert client_identity(_Request(NGINX_EDGE_IP, "203.0.113.7"), TRUSTED_PROXIES) == "203.0.113.7"


def test_an_untrusted_peer_cannot_choose_its_own_identity():
    identity = client_identity(_Request("198.51.100.5", "203.0.113.7"), TRUSTED_PROXIES)
    assert identity == "198.51.100.5"


def test_an_empty_trusted_proxies_list_ignores_x_real_ip_entirely():
    # The default when TRUSTED_PROXIES is unset: the header is never read, so a
    # caller reaching the API directly cannot forge a rate-limit identity.
    assert client_identity(_Request(NGINX_EDGE_IP, "203.0.113.7"), []) == NGINX_EDGE_IP


def test_a_trusted_peer_cannot_escape_the_window_with_a_malformed_header():
    assert client_identity(_Request(NGINX_EDGE_IP, "203.0.113.999"), TRUSTED_PROXIES) == NGINX_EDGE_IP


def test_the_pinned_entry_is_a_single_host_not_a_private_range():
    # A /32 is the whole point: trusting 172.16.0.0/12 would trust every other
    # container and any host that can route into the bridge network.
    assert len(TRUSTED_PROXIES) == 1
    network = ipaddress.ip_network(TRUSTED_PROXIES[0], strict=False)
    assert network.prefixlen == 32
    assert network.num_addresses == 1


# ---------------------------------------------------------- compose contract


def _compose_text() -> str:
    return COMPOSE_FILE.read_text(encoding="utf-8")


def _service_block(text: str, name: str) -> str:
    """Return the raw lines of one top-level Compose service block."""
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.rstrip() == f"  {name}:"), None)
    assert start is not None, f"service '{name}' not found in docker-compose.yml"
    block = [lines[start]]
    for line in lines[start + 1:]:
        if line.strip() and not line.startswith("   "):
            break
        block.append(line)
    return "\n".join(block)


def test_trusted_proxies_default_matches_the_pinned_nginx_address():
    api = _service_block(_compose_text(), "api")
    match = re.search(r"TRUSTED_PROXIES:\s*\$\{TRUSTED_PROXIES-(?P<value>[^}]*)\}", api)
    assert match is not None, "api must preserve an explicitly empty TRUSTED_PROXIES"
    assert match.group("value") == f"{NGINX_EDGE_IP}/32"


def test_the_web_service_carries_the_address_trusted_proxies_names():
    web = _service_block(_compose_text(), "web")
    match = re.search(r"ipv4_address:\s*(?P<address>\S+)", web)
    assert match is not None, "web must have a fixed address so TRUSTED_PROXIES can name one host"
    assert match.group("address") == NGINX_EDGE_IP


def test_the_api_and_the_database_publish_no_host_port():
    text = _compose_text()
    for service in ("api", "db", "worker"):
        assert "ports:" not in _service_block(text, service), f"{service} must not be published"


def test_the_database_is_not_reachable_from_the_web_network():
    text = _compose_text()
    assert "edge" not in _service_block(text, "db")
    assert "edge" not in _service_block(text, "worker")


def _healthcheck_probe(block: str) -> str:
    match = re.search(r"^\s*test:\s*(?P<probe>.+)$", block, re.MULTILINE)
    assert match is not None, "the service has no healthcheck test"
    return match.group("probe")


def test_the_api_healthcheck_probes_liveness_not_readiness():
    api = _service_block(_compose_text(), "api")
    probe = _healthcheck_probe(api)
    assert "/api/v1/health" in probe
    assert "/api/v1/ready" not in probe
    assert "urllib" in probe, "the probe must use Python urllib, not curl or wget"
    assert "start_period: 30s" in api


def test_the_worker_waits_for_a_healthy_api():
    worker = _service_block(_compose_text(), "worker")
    assert "condition: service_healthy" in worker
    assert "condition: service_started" not in worker


def test_the_worker_receives_its_logging_settings():
    worker = _service_block(_compose_text(), "worker")
    assert "APP_ENV:" in worker
    assert "LOG_LEVEL:" in worker


@pytest.mark.parametrize("service", ["api", "worker"])
def test_shutdown_grace_periods_are_configured(service):
    assert "stop_grace_period:" in _service_block(_compose_text(), service)


# ------------------------------------------------------------ uvicorn contract


def test_the_entrypoint_disables_uvicorn_proxy_headers():
    entrypoint = ENTRYPOINT.read_text(encoding="utf-8")
    # The flag is inert if it only ever appears in a comment.
    executable = "\n".join(
        line for line in entrypoint.splitlines() if not line.lstrip().startswith("#")
    )
    assert "--no-proxy-headers" in executable
    assert "--proxy-headers" not in executable.replace("--no-proxy-headers", "")


def test_the_entrypoint_still_execs_the_python_process():
    # A shell wrapper that does not exec swallows SIGTERM, so stop_grace_period
    # would never reach uvicorn.
    entrypoint = ENTRYPOINT.read_text(encoding="utf-8")
    assert re.search(r"^exec uvicorn ", entrypoint, re.MULTILINE)
    assert not re.search(r"^uvicorn ", entrypoint, re.MULTILINE)


# -------------------------------------------------------------- nginx contract


def _nginx_text() -> str:
    return NGINX_CONF.read_text(encoding="utf-8")


def _location_blocks(text: str) -> list[tuple[str, str]]:
    """Return (location_spec, body) for every location block, honouring nesting.

    The opening brace is anchored to the end of the line because a location spec
    may itself contain braces, as the hashed-asset regex does.
    """
    blocks: list[tuple[str, str]] = []
    pattern = re.compile(r"^[ \t]*location\s+(?P<spec>.+?)\s*\{\s*$", re.MULTILINE)
    for match in pattern.finditer(text):
        depth = 1
        index = match.end()
        while index < len(text) and depth:
            if text[index] == "{":
                depth += 1
            elif text[index] == "}":
                depth -= 1
            index += 1
        blocks.append((match.group("spec").strip(), text[match.end():index - 1]))
    return blocks


def test_nginx_overwrites_a_client_supplied_x_real_ip():
    directives = re.findall(r"^\s*proxy_set_header\s+X-Real-IP\s+(?P<value>\S+);", _nginx_text(),
                            re.MULTILINE)
    assert directives, "no X-Real-IP forwarding directive found"
    # $http_x_real_ip would forward whatever the caller sent; $remote_addr is the
    # Nginx socket peer, which is the real client because nothing but Nginx can
    # reach the API.
    assert set(directives) == {"$remote_addr"}


def test_gzip_is_enabled_for_compressible_responses():
    text = _nginx_text()
    assert re.search(r"^gzip on;", text, re.MULTILINE)
    assert re.search(r"^gzip_proxied any;", text, re.MULTILINE)
    # Already-compressed image bytes must stay out of gzip so the API's ETag and
    # 304 behaviour for approved public images is untouched.
    for media in ("image/jpeg", "image/png", "image/webp"):
        assert media not in text


def test_no_shared_cache_is_introduced_for_authenticated_responses():
    text = _nginx_text()
    assert "proxy_cache" not in text
    assert "proxy_cache_path" not in text


def test_every_rate_limited_location_is_a_mutating_auth_endpoint():
    limited = {spec for spec, body in _location_blocks(_nginx_text()) if "limit_req " in body}
    assert limited, "no rate-limited location found"
    for spec in limited:
        assert spec.startswith("= "), f"{spec} must be an exact match, not a prefix"
        assert spec[2:].strip() in RATE_LIMITED_AUTH_PATHS, f"unexpected limiter on {spec}"


def test_every_mutating_auth_endpoint_is_rate_limited_on_both_ports():
    limited = [spec for spec, body in _location_blocks(_nginx_text()) if "limit_req " in body]
    expected = [f"= {path}" for path in RATE_LIMITED_AUTH_PATHS] * 2
    assert sorted(limited) == sorted(expected)


def test_the_session_read_is_not_throttled():
    for spec, body in _location_blocks(_nginx_text()):
        assert not ("/api/v1/auth/me" in spec and "limit_req" in body)
    # It must still be reachable through the unthrottled catch-all proxy.
    catch_all = [body for spec, body in _location_blocks(_nginx_text()) if spec == "/api/"]
    assert len(catch_all) == 2
    for body in catch_all:
        assert "limit_req" not in body
        assert "proxy_pass http://api:8000/api/;" in body


def test_each_rate_limited_location_is_self_contained():
    # A nested location inherits neither proxy_pass nor proxy_set_header, so each
    # block has to restate the whole forwarding contract.
    for spec, body in _location_blocks(_nginx_text()):
        if "limit_req " not in body:
            continue
        assert "limit_req_status 429;" in body, spec
        assert "burst=40 nodelay" in body, spec
        assert "proxy_pass http://api:8000" in body, spec
        assert "proxy_set_header X-Real-IP $remote_addr;" in body, spec
        assert "proxy_read_timeout 60s;" in body, spec


def test_a_location_that_adds_a_header_restates_the_security_headers():
    # add_header directives are inherited only when the current level declares
    # none of its own, so a location with a Cache-Control header would silently
    # drop the server-level security headers without this.
    for spec, body in _location_blocks(_nginx_text()):
        if "add_header " not in body:
            continue
        for header in SECURITY_HEADERS:
            assert header in body, f"{spec} declares add_header but drops {header!r}"


def test_security_headers_are_emitted_on_error_responses_too():
    text = _nginx_text()
    # Without `always`, add_header is skipped for 404/429/502/504.
    for header in SECURITY_HEADERS:
        assert header.endswith("always;")
        assert header.replace(" always;", ";") not in text, f"{header!r} must carry `always`"
    # No error_page directive: nginx-generated errors stay in their originating
    # location, which is what keeps the headers on them.
    assert not re.search(r"^\s*error_page\b", text, re.MULTILINE)


def test_hashed_assets_are_immutable_and_the_entry_document_is_not():
    blocks = _location_blocks(_nginx_text())
    asset_blocks = [(spec, body) for spec, body in blocks
                    if spec.startswith("~") and "/assets/" in spec]
    assert len(asset_blocks) == 2, "both ports need the hashed-asset rule"
    for spec, body in asset_blocks:
        assert spec.startswith('~ "') and spec.endswith('"'), spec
        assert 'add_header Cache-Control "public, max-age=31536000, immutable";' in body
        # The hash is part of the match, so an unhashed file can never be pinned
        # for a year.
        assert re.search(r"-\[A-Za-z0-9_-\]\{8,\}", spec), spec

    index_bodies = [body for spec, body in blocks if spec == "= /index.html"]
    assert len(index_bodies) == 2
    for body in index_bodies:
        assert 'Cache-Control "no-cache"' in body
        assert "immutable" not in body
        assert "max-age=31536000" not in body
