"""Connexion par e-mail, téléphone ou Google ; utilisateur courant ; déconnexion."""

import asyncio
import logging
import os
import re
import uuid
from datetime import datetime, timezone

import bcrypt
import requests
from fastapi import APIRouter, HTTPException, Request, Response

from clerk_auth import require_user
from database import db
from models.auth import LoginIn, RegisterIn, SessionIn
from services.google_auth import sign_in_with_google
from services.rate_limit import client_ip, rate_limit
from services.sessions import current_user, new_session, public_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@router.post("/register")
async def auth_register(body: RegisterIn, request: Request):
    await rate_limit(f"register:ip:{client_ip(request)}", 30, 3600)
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(400, "Adresse e-mail invalide.")
    if await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1}):
        raise HTTPException(409, "Un compte existe déjà avec cet e-mail. Connectez-vous (ou utilisez Google).")
    pw_hash = await asyncio.to_thread(lambda: bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode())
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
        ok = await asyncio.to_thread(lambda: bcrypt.checkpw(body.password.encode(), user["password_hash"].encode()))
    if not ok:
        if user and not user.get("password_hash"):
            raise HTTPException(401, "Ce compte utilise la connexion Google ou téléphone.")
        raise HTTPException(401, "E-mail ou mot de passe incorrect.")
    return {"session_token": await new_session(user["user_id"]), "user": public_user(user)}


@router.post("/clerk")
async def auth_clerk(request: Request):
    """Phone sign-in: trade a verified Clerk session for the app's own session token."""
    claims = require_user(request)
    clerk_id = claims["user_id"]
    user = await db.users.find_one({"external_id": clerk_id}, {"_id": 0})
    if not user:
        phone = None
        try:
            r = await asyncio.to_thread(
                lambda: requests.get(
                    f"https://api.clerk.com/v1/users/{clerk_id}",
                    headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "carnet-gourmand"},
                    timeout=10,
                )
            )
            nums = r.json().get("phone_numbers", []) if r.ok else []
            phone = next((n["phone_number"] for n in nums if (n.get("verification") or {}).get("status") == "verified"), None)
        except Exception as exc:
            logger.warning("clerk user lookup failed: %s", exc)
        user = {
            "user_id": f"user_{uuid.uuid4().hex[:12]}", "email": None, "phone": phone, "name": phone or "Mon carnet",
            "picture": None, "auth_provider": "clerk_phone", "external_id": clerk_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(dict(user))
    return {"session_token": await new_session(user["user_id"]), "user": public_user(user)}


@router.post("/session")
async def auth_session(body: SessionIn):
    return await sign_in_with_google(body.session_id)


@router.get("/me")
async def auth_me(request: Request):
    return await current_user(request)


@router.post("/logout")
async def auth_logout(request: Request, response: Response):
    auth = request.headers.get("Authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else None
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")  # left over from older versions
    return {"ok": True}
