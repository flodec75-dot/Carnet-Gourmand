"""Mot de passe oublié et suppression du compte."""

import asyncio
import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from database import db
from models.auth import ForgotIn, ResetIn
from services.emails import email_enabled, send_email
from services.passwords import hash_password
from services.rate_limit import client_ip, rate_limit
from services.sessions import current_user, new_session, public_user
from services.storage import delete_object

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth")

CODE_MINUTES = 15
MAX_ATTEMPTS = 5


def code_hash(email: str, code: str) -> str:
    return hashlib.sha256(f"{email}:{code}".encode()).hexdigest()


@router.post("/forgot")
async def forgot_password(body: ForgotIn, request: Request):
    """Envoie un code par e-mail. La réponse est la même que le compte existe ou non."""
    if not email_enabled():
        raise HTTPException(503, "L'envoi d'e-mails n'est pas encore disponible. Utilisez la connexion Google.")
    email = body.email.strip().lower()
    await rate_limit(f"forgot:ip:{client_ip(request)}", 20, 3600)
    await rate_limit(f"forgot:min:{email}", 1, 60, "Un code vient d'être demandé. Patientez une minute.")
    await rate_limit(f"forgot:day:{email}", 5, 86400, "Trop de codes demandés aujourd'hui. Réessayez demain.")
    if not await db.users.find_one({"email": email}, {"_id": 1}):
        return {"ok": True}
    code = f"{secrets.randbelow(10**6):06d}"
    await send_email(email, "Votre code Carnet Gourmand", (
        f"Bonjour,\n\nVoici votre code pour choisir un nouveau mot de passe dans Carnet Gourmand : {code}\n\n"
        f"Il est valable {CODE_MINUTES} minutes. Si vous n'avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas.\n"
    ))
    now = datetime.now(timezone.utc)
    await db.password_resets.update_one({"email": email}, {"$set": {
        "code_hash": code_hash(email, code), "attempts": 0, "expires_at": now + timedelta(minutes=CODE_MINUTES),
    }}, upsert=True)
    return {"ok": True}


@router.post("/reset")
async def reset_password(body: ResetIn, request: Request):
    email = body.email.strip().lower()
    await rate_limit(f"reset:ip:{client_ip(request)}", 50, 3600)
    # L'essai est compté avant de comparer le code : des essais simultanés ne dépassent pas la limite.
    doc = await db.password_resets.find_one_and_update(
        {"email": email, "expires_at": {"$gt": datetime.now(timezone.utc)}, "attempts": {"$lt": MAX_ATTEMPTS}},
        {"$inc": {"attempts": 1}},
    )
    if not doc or not hmac.compare_digest(doc["code_hash"], code_hash(email, body.code.strip())):
        raise HTTPException(400, "Code incorrect ou expiré.")
    user = await db.users.find_one({"email": email}, {"_id": 0})
    # Le code ne sert qu'une fois, même si deux demandes arrivent ensemble.
    used = await db.password_resets.delete_one({"_id": doc["_id"], "code_hash": doc["code_hash"]})
    if not user or not used.deleted_count:
        raise HTTPException(400, "Code incorrect ou expiré.")
    pw_hash = await asyncio.to_thread(hash_password, body.password)
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"password_hash": pw_hash, "email_verified": True}})
    await db.user_sessions.delete_many({"user_id": user["user_id"]})  # déconnecte les autres appareils
    return {"session_token": await new_session(user["user_id"]), "user": public_user({**user, "email_verified": True})}


@router.delete("/account")
async def delete_account(request: Request):
    """Efface le compte et toutes ses données, photos comprises."""
    user = await current_user(request)
    uid = user["user_id"]
    async for photo in db.files.find({"owner_id": uid}, {"storage_path": 1}):
        try:
            await run_in_threadpool(delete_object, photo["storage_path"])
        except Exception as exc:
            logger.error("photo delete failed: %s", exc)
            raise HTTPException(502, "La suppression n'a pas pu se terminer. Réessayez.")
        await db.files.delete_one({"_id": photo["_id"]})
    for name in ("recipes", "shopping", "meal_plan"):
        await db[name].delete_many({"user_id": uid})
    if user.get("email"):
        await db.password_resets.delete_many({"email": user["email"]})
    await db.users.delete_one({"user_id": uid})
    await db.user_sessions.delete_many({"user_id": uid})
    logger.info("account deleted: %s", uid)
    return {"ok": True}
