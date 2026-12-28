"""Ouverture sans risque d'un lien donné par l'utilisateur (aucun accès au réseau interne)."""

import asyncio
import ipaddress

import httpx

MAX_REDIRECTS = 5
MAX_PAGE_BYTES = 5_000_000


def is_public_ip(value: str) -> bool:
    ip = ipaddress.ip_address(value.split("%", 1)[0])
    ip = getattr(ip, "ipv4_mapped", None) or ip
    return ip.is_global and not ip.is_multicast


async def resolve_public(host: str, port: int) -> str:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port)
    ips = [i[4][0] for i in infos]
    if not ips or not all(is_public_ip(ip) for ip in ips):
        raise ValueError("private address")
    return next((ip for ip in ips if ":" not in ip), ips[0])


async def fetch_public(url: str, headers: dict, max_bytes: int, timeout: float = 20) -> tuple[int, bytes, str]:
    """GET a user-supplied link. Every redirect hop is checked, and the connection goes to the very
    address that was checked, so neither a redirect nor changing DNS can reach an internal service. Returns (status, body cut at max_bytes, encoding)."""
    current = httpx.URL(url)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, trust_env=False) as hc:
        for _ in range(MAX_REDIRECTS + 1):
            if current.scheme not in ("http", "https") or not current.host or current.port not in (None, 80, 443):
                raise ValueError("unsupported url")
            port = current.port or (443 if current.scheme == "https" else 80)
            ip = await resolve_public(current.host, port)
            request = hc.build_request(
                "GET",
                current.copy_with(host=ip),
                headers={**headers, "Host": current.netloc.decode("ascii").rsplit("@", 1)[-1]},
                # TLS still verifies the certificate against the real host name.
                extensions={"sni_hostname": current.raw_host.decode("ascii")},
            )
            response = await hc.send(request, stream=True)
            try:
                location = response.headers.get("location")
                if response.is_redirect and location:
                    current = current.join(location)
                    continue
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body += chunk
                    if len(body) >= max_bytes:
                        break
                return response.status_code, bytes(body[:max_bytes]), response.encoding or "utf-8"
            finally:
                await response.aclose()
    raise ValueError("too many redirects")


async def fetch_public_page(url: str, headers: dict, timeout: float = 20) -> tuple[int, str]:
    status, body, encoding = await fetch_public(url, headers, MAX_PAGE_BYTES, timeout)
    return status, body.decode(encoding, errors="replace")
