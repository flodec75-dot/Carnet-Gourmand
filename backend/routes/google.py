"""Connexion Google.

1. L'app crée un identifiant à usage unique (nonce) et ouvre /auth/google/start.
2. Google renvoie vers /auth/google/callback. Cette page affiche un code à 6 chiffres.
3. L'app envoie le nonce et le code à /auth/google/claim et reçoit sa session.

Le code empêche quelqu'un qui enverrait son propre lien de connexion à une victime de récupérer la
session de celle-ci : seule la personne qui s'est connectée le voit.

Sur Android, l'app utilise plutôt la fenêtre Google du téléphone : elle demande un nonce à
/auth/google/app/nonce, puis envoie le jeton signé par Google à /auth/google/app.
"""

import hmac
import json
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from config import ROOT_DIR
from database import db
from models.auth import GoogleClaimIn, GoogleTokenIn
from services.google_auth import fetch_google_profile, google_login_url, read_app_token, sign_in_google_user
from services.rate_limit import client_ip, rate_limit

router = APIRouter(prefix="/auth/google")

NONCE_RE = re.compile(r"^[a-f0-9]{32,64}$")
APP_LINK_RE = re.compile(r"^(exp|exps|carnetgourmand)://[^\s\"'<>]*$")
MAX_ATTEMPTS = 5
RETURN_PAGE = (ROOT_DIR / "templates" / "auth_return.html").read_text(encoding="utf-8")


def return_page(code: str = "", app: str = "", status: int = 200) -> HTMLResponse:
    page = RETURN_PAGE.replace("__CODE__", json.dumps(code)).replace("__APP__", json.dumps(app))
    return HTMLResponse(page, status, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@router.get("/start")
async def google_start(request: Request, nonce: str, app: str = ""):
    await rate_limit(f"google:ip:{client_ip(request)}", 60, 900)
    if not NONCE_RE.match(nonce):
        raise HTTPException(400, "Requête invalide")
    state, verifier, now = secrets.token_urlsafe(32), secrets.token_urlsafe(64), datetime.now(timezone.utc)
    # Un nonce déjà utilisé ne peut pas servir à une autre connexion.
    if await db.auth_handoffs.find_one({"nonce": nonce, "profile": {"$ne": None}}, {"_id": 1}):
        raise HTTPException(409, "Connexion déjà utilisée")
    try:
        await db.auth_handoffs.update_one({"nonce": nonce, "profile": None}, {"$set": {
            "state": state, "verifier": verifier, "app": app if APP_LINK_RE.match(app) else "", "attempts": 0,
            "created_at": now, "expires_at": now + timedelta(minutes=10),
        }}, upsert=True)
    except DuplicateKeyError:
        raise HTTPException(409, "Connexion déjà utilisée")
    return RedirectResponse(google_login_url(state, verifier), 302, headers={"Cache-Control": "no-store"})


@router.post("/app/nonce")
async def google_app_nonce(request: Request):
    """Prépare une connexion avec la fenêtre Google du téléphone."""
    await rate_limit(f"google:ip:{client_ip(request)}", 60, 900)
    nonce, now = secrets.token_hex(32), datetime.now(timezone.utc)
    await db.auth_handoffs.insert_one({"nonce": f"app:{nonce}", "created_at": now, "expires_at": now + timedelta(minutes=10)})
    return {"nonce": nonce, "client_id": os.environ["GOOGLE_CLIENT_ID"]}


@router.post("/app")
async def google_app(body: GoogleTokenIn, request: Request):
    await rate_limit(f"google:ip:{client_ip(request)}", 60, 900)
    profile, nonce = await read_app_token(body.id_token)
    # Le nonce est effacé dès sa première utilisation : un jeton intercepté ne peut pas resservir.
    if not await db.auth_handoffs.find_one_and_delete({"nonce": f"app:{nonce}", "expires_at": {"$gt": datetime.now(timezone.utc)}}):
        raise HTTPException(401, "Connexion expirée. Recommencez avec Google.")
    return await sign_in_google_user(profile)


@router.get("/callback")
async def google_callback(request: Request, state: str = "", code: Optional[str] = None):
    await rate_limit(f"google:ip:{client_ip(request)}", 60, 900)
    if not state or not code:  # la personne a refusé, ou le lien est incomplet
        return return_page(status=400)
    # `state` est effacé dès sa première utilisation : la page de retour ne sert qu'une fois.
    doc = await db.auth_handoffs.find_one_and_update(
        {"state": state, "expires_at": {"$gt": datetime.now(timezone.utc)}}, {"$unset": {"state": ""}},
    )
    if not doc:
        return return_page(status=400)
    try:
        profile = await fetch_google_profile(code, doc["verifier"])
    except HTTPException as exc:
        return return_page(status=exc.status_code)
    short_code = f"{secrets.randbelow(10**6):06d}"
    await db.auth_handoffs.update_one({"_id": doc["_id"]}, {"$set": {"profile": profile, "code": short_code}, "$unset": {"verifier": ""}})
    return return_page(short_code, doc["app"])


@router.post("/claim")
async def google_claim(body: GoogleClaimIn):
    if not NONCE_RE.match(body.nonce):
        raise HTTPException(400, "Requête invalide")
    # L'essai est compté avant de comparer le code : des essais simultanés ne dépassent pas la limite.
    doc = await db.auth_handoffs.find_one_and_update(
        {"nonce": body.nonce, "profile": {"$ne": None}, "expires_at": {"$gt": datetime.now(timezone.utc)}, "attempts": {"$lt": MAX_ATTEMPTS}},
        {"$inc": {"attempts": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if not doc:
        raise HTTPException(404, "Code expiré ou connexion introuvable. Recommencez avec Google.")
    if not hmac.compare_digest(doc["code"].encode(), body.code.strip().encode()):
        raise HTTPException(400, "Code incorrect.")
    if not (await db.auth_handoffs.delete_one({"_id": doc["_id"]})).deleted_count:
        raise HTTPException(404, "Code expiré ou connexion introuvable. Recommencez avec Google.")
    return await sign_in_google_user(doc["profile"])
