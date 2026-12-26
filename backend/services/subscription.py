"""Abonnement Pro : statut lu chez RevenueCat et limites de la formule gratuite."""

import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import quote

import httpx
from fastapi import HTTPException

import config
from database import db
from services.rate_limit import rate_limit

logger = logging.getLogger(__name__)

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
    if not config.SUBSCRIPTIONS_ENABLED:
        return True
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


@asynccontextmanager
async def ai_import_slot(user: dict):
    """Books one AI import before the AI is called, and gives it back if the import fails."""
    uid = user["user_id"]
    await rate_limit(f"ai:min:{uid}", config.AI_IMPORTS_PER_MINUTE, 60, "Trop d'imports à la suite. Patientez une minute.")
    await rate_limit(f"ai:day:{uid}", config.AI_IMPORTS_PER_DAY, 86400, "Limite d'imports du jour atteinte. Réessayez demain.")
    await rate_limit("ai:day:total", config.AI_IMPORTS_PER_DAY_TOTAL, 86400, "L'import est très demandé aujourd'hui. Réessayez demain.")
    query: dict = {"user_id": uid}
    if await is_pro(uid) is False:
        query["$or"] = [{"ai_imports": {"$lt": config.FREE_AI_IMPORTS}}, {"ai_imports": {"$exists": False}}]
    # Check and increment in one step, so simultaneous imports cannot pass the limit.
    booked = await db.users.update_one(query, {"$inc": {"ai_imports": 1}})
    if not booked.matched_count:
        raise HTTPException(402, "Vos imports gratuits sont épuisés. Passez à Pro pour continuer.")
    try:
        yield
    except BaseException:
        await db.users.update_one({"user_id": uid}, {"$inc": {"ai_imports": -1}})
        raise


async def require_pro(user: dict) -> None:
    if await is_pro(user["user_id"]) is False:
        raise HTTPException(402, "La liste de courses est réservée aux abonnés Pro.")
