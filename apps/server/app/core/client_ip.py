"""Resolves the client identity used by the registration rate limit.

The socket peer is the default identity. X-Real-IP is read only when that peer is
a configured trusted proxy, which is the boundary Day 4's Nginx must satisfy:
it has to run on an address listed in TRUSTED_PROXIES and set X-Real-IP itself.
Any other caller can send the header, and its value is then ignored.

Addresses are canonicalised before they are compared or returned. One host can
reach the API in several equivalent spellings -- `2001:db8::1` and
`2001:0db8:0:0:0:0:0:1` are the same address, and `::ffff:203.0.113.7` is the same
host as `203.0.113.7` -- and each spelling used to get its own rate-limit bucket,
which is the same escape as forging a fresh X-Real-IP.
"""
import ipaddress

from fastapi import Request

Address = ipaddress.IPv4Address | ipaddress.IPv6Address


def _parse(value: str) -> Address | None:
    """Return the single canonical form of an address, or None if it is not one.

    An IPv4-mapped IPv6 address collapses to its IPv4 form. A zone-scoped address
    is rejected: the scope id is interface-local, so accepting it would let one
    link-local host claim as many identities as it has interfaces.
    """
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        if address.scope_id is not None:
            return None
        mapped = address.ipv4_mapped
        if mapped is not None:
            return mapped
    return address


def _parse_network(entry: str) -> ipaddress.IPv4Network | ipaddress.IPv6Network | None:
    """Parse a TRUSTED_PROXIES entry, unwrapping an IPv4-mapped IPv6 range.

    Without this, a proxy listening on an IPv4-mapped socket would never match an
    entry written in plain IPv4, and its X-Real-IP would be silently ignored.
    """
    try:
        network = ipaddress.ip_network(entry, strict=False)
    except ValueError:
        return None
    if isinstance(network, ipaddress.IPv6Network):
        base = network.network_address
        if base.scope_id is not None:
            return None
        mapped = base.ipv4_mapped
        if mapped is not None and network.prefixlen >= 96:
            return ipaddress.ip_network(f"{mapped}/{network.prefixlen - 96}", strict=False)
    return network


def _trusted(address: Address, trusted_proxies: list[str]) -> bool:
    for entry in trusted_proxies:
        network = _parse_network(entry)
        if network is None or network.version != address.version:
            continue
        if address in network:
            return True
    return False


def client_identity(request: Request, trusted_proxies: list[str]) -> str:
    peer = request.client.host if request.client else None
    if not peer:
        return "unknown"
    address = _parse(peer)
    if address is None:
        # Not an address at all, so there is nothing to canonicalise: keep the label
        # the server reported rather than collapsing every such caller into one
        # bucket.
        return peer
    if _trusted(address, trusted_proxies):
        forwarded = request.headers.get("x-real-ip", "").strip()
        # A malformed value must not become a fresh identity, or a caller behind a
        # trusted proxy could rotate it to escape the window.
        forwarded_address = _parse(forwarded)
        if forwarded_address is not None:
            return str(forwarded_address)
    return str(address)
