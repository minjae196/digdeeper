import ipaddress
import socket
from urllib.parse import urlparse

ALLOWED_IMPORT_HOSTS = {
    "spotify": {"open.spotify.com"},
    "apple": {"music.apple.com"},
    "youtube": {"youtube.com", "www.youtube.com", "music.youtube.com", "youtu.be"},
}


def _is_blocked_ip(ip_value: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_value.is_private
        or ip_value.is_loopback
        or ip_value.is_link_local
        or ip_value.is_reserved
        or ip_value.is_multicast
        or ip_value.is_unspecified
    )


def _host_matches_allowlist(host: str, allowlist: set[str]) -> bool:
    host_lc = host.lower().strip(".")
    for allowed in allowlist:
        allowed_lc = allowed.lower().strip(".")
        if host_lc == allowed_lc or host_lc.endswith(f".{allowed_lc}"):
            return True
    return False


def _resolve_host_ips(host: str) -> set[str]:
    resolved = set()
    infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    for info in infos:
        sockaddr = info[4]
        if isinstance(sockaddr, tuple) and sockaddr:
            resolved.add(sockaddr[0])
    return resolved


def _validate_public_network_target(host: str) -> None:
    try:
        ip_value = ipaddress.ip_address(host)
        if _is_blocked_ip(ip_value):
            raise ValueError("Blocked host target")
        return
    except ValueError:
        pass

    try:
        for ip_text in _resolve_host_ips(host):
            ip_value = ipaddress.ip_address(ip_text)
            if _is_blocked_ip(ip_value):
                raise ValueError("Blocked resolved target")
    except socket.gaierror:
        raise ValueError("Host resolution failed")


def validate_import_url(url: str, platform: str) -> str:
    if platform not in ALLOWED_IMPORT_HOSTS:
        raise ValueError("Unsupported platform")

    parsed = urlparse(url.strip())
    if parsed.scheme.lower() != "https":
        raise ValueError("Only https URLs are allowed")
    if not parsed.hostname:
        raise ValueError("URL host is missing")

    host = parsed.hostname.lower()
    if not _host_matches_allowlist(host, ALLOWED_IMPORT_HOSTS[platform]):
        raise ValueError("URL host is not allowed")

    if parsed.port is not None and parsed.port != 443:
        raise ValueError("Non-standard port is not allowed")

    _validate_public_network_target(host)
    return url.strip()


def is_safe_public_media_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
        if parsed.scheme.lower() not in {"https", "http"}:
            return False
        if not parsed.hostname:
            return False
        if parsed.port is not None and parsed.port not in {80, 443}:
            return False
        _validate_public_network_target(parsed.hostname)
        return True
    except Exception:
        return False


def is_spotify_preview_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
        host = (parsed.hostname or "").lower()
        return host.endswith("scdn.co") or host.endswith("spotify.com")
    except Exception:
        return False
