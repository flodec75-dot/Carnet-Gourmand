"""Connexion Google, via le service d'Emergent."""

import logging
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import HTTPException

from database import db

logger = logging.getLogger(__name__)


async def sign_in_with_google(session_id: str) -> dict:
    """Vérifie la connexion Google, crée ou met à jour le compte, puis ouvre une session."""
    try:
        async with httpx.AsyncClient(timeout=20) as hc:
            r = await hc.get(
                "https://api.emergent.sh/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": session_id},
            )
        data = r.json() if r.status_code == 200 else None
    except Exception as exc:
        logger.warning("session-data failed: %s", exc)
        raise HTTPException(502, "Service de connexion indisponible")
    if not isinstance(data, dict) or not data.get("email") or not data.get("session_token"):
        raise HTTPException(401, "Session Google invalide")
    email = data["email"].strip().lower()
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        update: dict = {"$set": {"name": data.get("name"), "picture": data.get("picture"), "email_verified": True}}
        if existing.get("password_hash") and not existing.get("email_verified"):
            # Google proves the address belongs to this person; a password set by whoever registered
            # the (unverified) address first is dropped, and that person's sessions are closed.
            update["$unset"] = {"password_hash": ""}
            await db.user_sessions.delete_many({"user_id": user_id})
        await db.users.update_one({"user_id": user_id}, update)
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id, "email": email, "name": data.get("name"), "picture": data.get("picture"),
            "email_verified": True, "created_at": datetime.now(timezone.utc).isoformat(),
        })
    token = data["session_token"]
    now = datetime.now(timezone.utc)
    await db.user_sessions.update_one(
        {"session_token": token},
        {"$set": {"session_token": token, "user_id": user_id, "expires_at": now + timedelta(days=7), "created_at": now}},
        upsert=True,
    )
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})
    return {"session_token": token, "user": user}
