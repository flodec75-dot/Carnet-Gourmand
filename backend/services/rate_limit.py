"""Limites de tentatives, comptées dans MongoDB."""

import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from database import db


def client_ip(request: Request) -> str:
    """Adresse de l'appelant. Cloud Run l'ajoute à la fin de X-Forwarded-For ; ce qui précède peut être inventé."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    return forwarded or (request.client.host if request.client else "unknown")


async def rate_limit(key: str, limit: int, window_s: int, message: str = "Trop de tentatives. Réessayez plus tard.") -> None:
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
