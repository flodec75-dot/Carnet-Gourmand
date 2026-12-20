"""Abuse protection: rate limits, Pro status check and safe fetching of user-supplied links."""

import asyncio
import ipaddress
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import quote

import httpx
from fastapi import HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------- Rate limits
def client_ip(request: Request) -> str:
    """Best-effort caller address. Cloudflare sits in front in production and sets cf-connecting-ip."""
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "unknown")


async def rate_limit(db, key: str, limit: int, window_s: int, message: str = "Trop de tentatives. Réessayez plus tard.") -> None:
    """Fixed-window counter kept in MongoDB, so it holds across restarts and server instances."""
    bucket = int(time.time()) // window_s
    update = {
        "$inc": {"count": 1},
        "$setOnInsert": {"expires_at": datetime.now(timezone.utc) + timedelta(seconds=2 * window_s)},
    }
    for attempt in range(2):
        try:
            doc = await db.rate_limits.find_one_and_update(
                {"_id": f"{key}:{bucket}"}, update, upsert=True, return_document=ReturnDocument.AFTER
            )
            break
        except DuplicateKeyError:  # two first hits at once: the document exists now
            if attempt:
                raise
    if doc["count"] > limit:
        raise HTTPException(429, message)


# ---------------------------------------------------------------- Pro status (RevenueCat)
RC_ENTITLEMENT = "pro"
RC_CACHE_S = 300
_pro_until: dict[str, float] = {}


def revenuecat_key() -> str:
    return (os.environ.get("REVENUECAT_SECRET_KEY") or "").strip()


def entitlement_active(payload: dict) -> bool:
    ent = ((payload.get("subscriber") or {}).get("entitlements") or {}).get(RC_ENTITLEMENT)
    if not ent:
        return False
    if ent.get("expires_date") is None:  # lifetime
        return True
    now = datetime.now(timezone.utc)
    for field in ("expires_date", "grace_period_expires_date"):
        if ent.get(field) and datetime.fromisoformat(ent[field].replace("Z", "+00:00")) > now:
            return True
    return False


async def is_pro(user_id: str) -> Optional[bool]:
    """True/False from RevenueCat, or None when it cannot be known (no key set, or RevenueCat is down)."""
    key = revenuecat_key()
    if not key:
        return None
    if _pro_until.get(user_id, 0) > time.time():
        return True
    try:
        async with httpx.AsyncClient(timeout=10) as hc:
            r = await hc.get(
                f"https://api.revenuecat.com/v1/subscribers/{quote(user_id, safe='')}",
                headers={"Authorization": f"Bearer {key}"},
            )
        r.raise_for_status()
        pro = entitlement_active(r.json())
    except Exception as exc:
        logger.error("revenuecat status check failed: %s", exc)
        return None
    if pro:  # only "yes" is cached: a new subscriber must be unlocked at once
        _pro_until[user_id] = time.time() + RC_CACHE_S
    return pro


# ---------------------------------------------------------------- Safe fetch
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


async def fetch_public_page(url: str, headers: dict, timeout: float = 20) -> tuple[int, str]:
    """GET a user-supplied link. Every redirect hop is checked, and the connection goes to the very
    address that was checked, so neither a redirect nor changing DNS can reach an internal service."""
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
                    if len(body) >= MAX_PAGE_BYTES:
                        break
                return response.status_code, bytes(body[:MAX_PAGE_BYTES]).decode(response.encoding or "utf-8", errors="replace")
            finally:
                await response.aclose()
    raise ValueError("too many redirects")
