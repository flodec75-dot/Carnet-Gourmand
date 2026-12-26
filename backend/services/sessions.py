"""Sessions : création du jeton et identification de l'utilisateur."""

import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, Request

from database import db


def token_hash(token: str) -> str:
    """Seule l'empreinte du jeton est enregistrée : une copie de la base ne permet pas de se connecter."""
    return hashlib.sha256(token.encode()).hexdigest()


async def new_session(user_id: str) -> str:
    token = f"sess_{uuid.uuid4().hex}{uuid.uuid4().hex}"
    now = datetime.now(timezone.utc)
    await db.user_sessions.insert_one(
        {"session_token": token_hash(token), "user_id": user_id, "expires_at": now + timedelta(days=30), "created_at": now}
    )
    return token


def public_user(user: dict) -> dict:
    return {k: v for k, v in user.items() if k not in ("password_hash", "_id")}


async def current_user(request: Request, token_override: Optional[str] = None) -> dict:
    # Bearer token only, never a cookie: another website cannot act as the signed-in user.
    token = token_override
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(401, "Non authentifié")
    sess = await db.user_sessions.find_one({"session_token": token_hash(token)}, {"_id": 0})
    if not sess:
        raise HTTPException(401, "Session invalide")
    expires_at = sess["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(401, "Session expirée")
    user = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(401, "Utilisateur introuvable")
    return user
