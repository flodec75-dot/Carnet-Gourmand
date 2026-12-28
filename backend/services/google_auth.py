"""Connexion Google : échange avec Google et compte correspondant dans l'app."""

import base64
import hashlib
import logging
import os
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import HTTPException

from database import db
from services.sessions import new_session, public_user

logger = logging.getLogger(__name__)

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs"
KEYS_LIFETIME = 3600
ISSUERS = ("https://accounts.google.com", "accounts.google.com")


def redirect_uri() -> str:
    """Adresse de retour. Elle doit être déclarée à l'identique dans la console Google."""
    return os.environ["PUBLIC_URL"].strip().rstrip("/") + "/api/auth/google/callback"


def google_login_url(state: str, verifier: str) -> str:
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return f"{AUTH_URL}?" + urlencode({
        "client_id": os.environ["GOOGLE_CLIENT_ID"], "redirect_uri": redirect_uri(), "response_type": "code",
        "scope": "openid email profile", "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
        "prompt": "select_account",
    })


async def fetch_google_profile(code: str, verifier: str) -> dict:
    """Échange le code de Google contre l'identité de la personne : sub, email, name, picture."""
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            r = await client.post(TOKEN_URL, data={
                "code": code, "client_id": os.environ["GOOGLE_CLIENT_ID"], "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                "redirect_uri": redirect_uri(), "grant_type": "authorization_code", "code_verifier": verifier,
            })
    except httpx.HTTPError as exc:
        logger.warning("google token request failed: %r", exc)
        raise HTTPException(502, "Service de connexion indisponible")
    if r.status_code != 200:
        logger.warning("google token refused: %s %s", r.status_code, r.text[:200])
        raise HTTPException(401, "Connexion Google refusée")
    # Le jeton vient directement de Google par une connexion chiffrée : sa signature n'a pas à être revérifiée.
    try:
        claims = jwt.decode(r.json()["id_token"], options={"verify_signature": False})
    except (KeyError, ValueError, jwt.PyJWTError):
        raise HTTPException(401, "Réponse de Google illisible")
    return checked_profile(claims)


def checked_profile(claims: dict) -> dict:
    """Vérifie que l'identité est récente, destinée à notre app et avec une adresse confirmée."""
    valid = (claims.get("iss") in ISSUERS and claims.get("aud") == os.environ["GOOGLE_CLIENT_ID"]
             and claims.get("exp", 0) > time.time() and claims.get("sub"))
    if not valid or not claims.get("email") or claims.get("email_verified") is not True:
        raise HTTPException(401, "Adresse Google non vérifiée")
    return {"sub": claims["sub"], "email": claims["email"].strip().lower(), "name": claims.get("name"), "picture": claims.get("picture")}


_keys: dict = {"by_id": {}, "at": 0.0}


async def google_key(key_id: str):
    """Clé publique de Google qui a signé un jeton. Google change ses clés régulièrement."""
    age = time.time() - _keys["at"]
    # Une clé inconnue fait relire la liste, une fois par minute au plus.
    if age > KEYS_LIFETIME or (key_id not in _keys["by_id"] and age > 60):
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.get(KEYS_URL)
            r.raise_for_status()
            by_id = {k.key_id: k.key for k in jwt.PyJWKSet.from_dict(r.json()).keys}
        except (httpx.HTTPError, ValueError, jwt.PyJWTError) as exc:
            logger.warning("google keys request failed: %r", exc)
            raise HTTPException(502, "Service de connexion indisponible")
        _keys.update(by_id=by_id, at=time.time())
    if key_id not in _keys["by_id"]:
        raise HTTPException(401, "Connexion Google refusée")
    return _keys["by_id"][key_id]


async def read_app_token(id_token: str) -> tuple[dict, str]:
    """Identité et nonce d'un jeton transmis par l'app. Il passe par le téléphone : sa signature est vérifiée."""
    try:
        key = await google_key(str(jwt.get_unverified_header(id_token).get("kid")))
        claims = jwt.decode(id_token, key, algorithms=["RS256"], audience=os.environ["GOOGLE_CLIENT_ID"], leeway=10)
    except jwt.PyJWTError as exc:
        logger.warning("google app token refused: %r", exc)
        raise HTTPException(401, "Connexion Google refusée")
    return checked_profile(claims), str(claims.get("nonce") or "")


async def sign_in_google_user(profile: dict) -> dict:
    """Retrouve le compte par son adresse e-mail (ou le crée), puis ouvre une session."""
    fields = {"name": profile["name"] or profile["email"], "picture": profile["picture"], "google_sub": profile["sub"], "email_verified": True}
    existing = await db.users.find_one({"email": profile["email"]}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        # Le nom et la photo choisis dans l'app sont gardés.
        if existing.get("name_custom"):
            fields.pop("name")
        if (existing.get("picture") or "").startswith("/api/files/"):
            fields.pop("picture")
        update: dict = {"$set": fields}
        if existing.get("password_hash") and not existing.get("email_verified"):
            # Google prouve que l'adresse appartient à cette personne : le mot de passe choisi par
            # quelqu'un qui aurait inscrit l'adresse avant elle est supprimé, et ses sessions fermées.
            update["$unset"] = {"password_hash": ""}
            await db.user_sessions.delete_many({"user_id": user_id})
        await db.users.update_one({"user_id": user_id}, update)
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id, "email": profile["email"], "auth_provider": "google", **fields,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {"session_token": await new_session(user_id), "user": public_user(user)}
