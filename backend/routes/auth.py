"""Connexion par e-mail, utilisateur courant et déconnexion. Pour Google, voir google.py."""

import asyncio
import re
import uuid
from datetime import datetime, timezone

import bcrypt
from fastapi import APIRouter, HTTPException, Request

from database import db
from models.auth import LoginIn, RegisterIn
from services.rate_limit import client_ip, rate_limit
from services.sessions import current_user, new_session, public_user

router = APIRouter(prefix="/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def password_bytes(password: str) -> bytes:
    """bcrypt ne tient compte que des 72 premiers octets et refuse un texte plus long."""
    return password.encode()[:72]


@router.post("/register")
async def auth_register(body: RegisterIn, request: Request):
    await rate_limit(f"register:ip:{client_ip(request)}", 30, 3600)
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "Adresse e-mail invalide.")
    if await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1}):
        raise HTTPException(409, "Un compte existe déjà avec cet e-mail. Connectez-vous (ou utilisez Google).")
    pw_hash = await asyncio.to_thread(lambda: bcrypt.hashpw(password_bytes(body.password), bcrypt.gensalt()).decode())
    user = {
        "user_id": f"user_{uuid.uuid4().hex[:12]}", "email": email, "name": body.name.strip(), "picture": None,
        "auth_provider": "password", "password_hash": pw_hash, "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(dict(user))
    return {"session_token": await new_session(user["user_id"]), "user": public_user(user)}


@router.post("/login")
async def auth_login(body: LoginIn, request: Request):
    email = body.email.strip().lower()
    ip = client_ip(request)
    # Tight per account and address; looser per account alone so a stranger cannot easily lock someone out.
    await rate_limit(f"login:pair:{email}:{ip}", 10, 900)
    await rate_limit(f"login:ip:{ip}", 100, 900)
    await rate_limit(f"login:email:{email}", 50, 900)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    ok = False
    if user and user.get("password_hash"):
        ok = await asyncio.to_thread(lambda: bcrypt.checkpw(password_bytes(body.password), user["password_hash"].encode()))
    if not ok:
        if user and not user.get("password_hash"):
            raise HTTPException(401, "Ce compte utilise la connexion Google.")
        raise HTTPException(401, "E-mail ou mot de passe incorrect.")
    return {"session_token": await new_session(user["user_id"]), "user": public_user(user)}


@router.get("/me")
async def auth_me(request: Request):
    return await current_user(request)


@router.post("/logout")
async def auth_logout(request: Request):
    auth = request.headers.get("Authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else None
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    return {"ok": True}
