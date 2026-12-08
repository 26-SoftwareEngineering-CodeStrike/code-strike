"""Resolves the client identity used by the registration rate limit.

The socket peer is the default identity. X-Real-IP is read only when that peer is
a configured trusted proxy, which is the boundary Day 4's Nginx must satisfy:
it has to run on an address listed in TRUSTED_PROXIES and set X-Real-IP itself.
Any other caller can send the header, and its value is then ignored.
"""
import ipaddress

from fastapi import Request


def _is_ip(value: str) -> bool:
    try:
        ipaddress.ip_address(value)
    except ValueError:
        return False
    return True


def _trusted(peer: str, trusted_proxies: list[str]) -> bool:
    if not _is_ip(peer):
        return False
    address = ipaddress.ip_address(peer)
    for entry in trusted_proxies:
        try:
            if address in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


def client_identity(request: Request, trusted_proxies: list[str]) -> str:
    peer = request.client.host if request.client else None
    if not peer:
        return "unknown"
    if _trusted(peer, trusted_proxies):
        forwarded = request.headers.get("x-real-ip", "").strip()
        # A malformed value must not become a fresh identity, or a caller behind a
        # trusted proxy could rotate it to escape the window.
        if forwarded and _is_ip(forwarded):
            return forwarded
    return peer
