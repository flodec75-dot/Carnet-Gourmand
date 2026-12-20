"""Retour de Google sur téléphone.

Google renvoie vers une page de ce serveur. Cette page met la connexion de côté sous un identifiant à
usage unique (nonce) créé par l'app et affiche un code à 6 chiffres. L'app récupère la connexion avec ce
code. Le code empêche quelqu'un qui enverrait son propre lien de connexion à une victime de récupérer la
session de celle-ci : seule la personne qui s'est connectée le voit.
"""

import hmac
import json
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pymongo import ReturnDocument

from config import ROOT_DIR
from database import db
from models.auth import HandoffIn
from services.google_auth import sign_in_with_google
from services.rate_limit import client_ip, rate_limit

router = APIRouter(prefix="/auth")

NONCE_RE = re.compile(r"^[a-f0-9]{32,64}$")
APP_LINK_RE = re.compile(r"^(exp|exps|carnetgourmand)://[^\s\"'<>]*$")
HANDOFF_MAX_ATTEMPTS = 5
RETURN_PAGE = (ROOT_DIR / "templates" / "auth_return.html").read_text(encoding="utf-8")


@router.get("/return")
async def auth_return(app: Optional[str] = None):
    link = app if app and APP_LINK_RE.match(app) else ""
    return HTMLResponse(RETURN_PAGE.replace("__APP__", json.dumps(link)))


@router.post("/handoff")
async def auth_handoff(body: HandoffIn, request: Request):
    await rate_limit(f"handoff:ip:{client_ip(request)}", 60, 900)
    if not NONCE_RE.match(body.nonce) or not body.session_id or len(body.session_id) > 500:
        raise HTTPException(400, "Requête invalide")
    now = datetime.now(timezone.utc)
    # First write wins: a nonce can't be re-pointed to another session.
    doc = await db.auth_handoffs.find_one_and_update(
        {"nonce": body.nonce},
        {"$setOnInsert": {
            "nonce": body.nonce, "session_id": body.session_id, "code": f"{secrets.randbelow(10**6):06d}", "attempts": 0,
            "created_at": now, "expires_at": now + timedelta(minutes=10),
        }},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    if not hmac.compare_digest(doc["session_id"].encode(), body.session_id.encode()):
        raise HTTPException(409, "Connexion déjà utilisée")
    return {"ok": True, "code": doc["code"]}


@router.post("/handoff/claim")
async def auth_handoff_claim(body: HandoffIn):
    if not NONCE_RE.match(body.nonce):
        raise HTTPException(400, "Requête invalide")
    # Each try is counted before the code is compared, so parallel guesses cannot exceed the limit.
    doc = await db.auth_handoffs.find_one_and_update(
        {"nonce": body.nonce, "expires_at": {"$gt": datetime.now(timezone.utc)}, "attempts": {"$lt": HANDOFF_MAX_ATTEMPTS}},
        {"$inc": {"attempts": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if not doc:
        raise HTTPException(404, "Code expiré ou connexion introuvable. Recommencez avec Google.")
    if not hmac.compare_digest(doc["code"].encode(), (body.code or "").strip().encode()):
        raise HTTPException(400, "Code incorrect.")
    try:
        result = await sign_in_with_google(doc["session_id"])
    except HTTPException as exc:
        if exc.status_code != 502:  # keep it for a retry only when the auth service is down
            await db.auth_handoffs.delete_one({"nonce": body.nonce})
        raise
    await db.auth_handoffs.delete_one({"nonce": body.nonce})
    return result
