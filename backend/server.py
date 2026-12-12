import asyncio
import base64
import io
import ipaddress
import json
from urllib.parse import urlparse
import logging
import os
import re
import uuid
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional

import httpx
from bs4 import BeautifulSoup
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import HTMLResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

import requests
from starlette.concurrency import run_in_threadpool

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage
from storage import APP_NAME, get_object, put_object
import bcrypt
import hashlib
import secrets
from html import escape
import requests

try:
    from backend.emailer import send_email
except ModuleNotFoundError:
    from emailer import send_email

try:  # launched as `backend.server`
    from backend.clerk_auth import clerk_router, require_user
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
        IndexModel([("external_id", ASCENDING)], name="external_id", sparse=True),
    ],
    "shopping": [IndexModel([("user_id", ASCENDING), ("created_at", ASCENDING)], name="user_created")],
    "meal_plan": [IndexModel([("user_id", ASCENDING), ("date", ASCENDING)], name="user_date")],
    "auth_handoffs": [
        IndexModel([("nonce", ASCENDING)], name="nonce", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "password_resets": [
        IndexModel([("email", ASCENDING)], name="email", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "user_sessions": [
        IndexModel([("session_token", ASCENDING)], name="session_token", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "recipes": [
        IndexModel([("recipe_id", ASCENDING)], name="recipe_id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
    ],
}


async def ensure_indexes() -> None:
    try:
        info = await db.users.index_information()
        if "email_1" in info and "partialFilterExpression" not in info["email_1"]:
            await db.users.drop_index("email_1")
        await db.users.create_index("email", unique=True, partialFilterExpression={"email": {"$type": "string"}})
    except Exception as exc:
        logger.error("email index: %s", exc)
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api = APIRouter(prefix="/api")

CATEGORIES = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"]


# ---------------------------------------------------------------- Models
class Ingredient(BaseModel):
    quantity: Optional[float] = None
    unit: str = ""
    name: str


class Recipe(BaseModel):
    recipe_id: str
    user_id: str
    title: str
    description: str = ""
    image_url: Optional[str] = None
    source_url: Optional[str] = None
    source_type: str = "text"  # url | text | photo | manual
    servings: int = 4
    prep_time: Optional[int] = None
    cook_time: Optional[int] = None
    category: str = "Autre"
    ingredients: List[Ingredient] = []
    steps: List[str] = []
    favorite: bool = False
    notes: str = ""
    created_at: str


class RecipeUpdate(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    notes: Optional[str] = Field(None, max_length=5000)
    description: Optional[str] = Field(None, max_length=1000)
    category: Optional[str] = None
    favorite: Optional[bool] = None
    servings: Optional[int] = Field(None, ge=1, le=100)
    prep_time: Optional[int] = Field(None, ge=0, le=10000)
    cook_time: Optional[int] = Field(None, ge=0, le=10000)
    ingredients: Optional[List[Ingredient]] = None
    steps: Optional[List[str]] = None


class SessionIn(BaseModel):
    session_id: str


class RegisterIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str = Field(..., max_length=200)
    password: str = Field(..., max_length=200)


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


async def new_session(user_id: str) -> str:
    token = f"sess_{uuid.uuid4().hex}{uuid.uuid4().hex}"
    now = datetime.now(timezone.utc)
    await db.user_sessions.insert_one(
        {"session_token": token, "user_id": user_id, "expires_at": now + timedelta(days=30), "created_at": now}
    )
    return token


def public_user(user: dict) -> dict:
    return {k: v for k, v in user.items() if k not in ("password_hash", "_id")}


@api.post("/auth/register")
async def auth_register(body: RegisterIn):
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


@api.post("/auth/login")
async def auth_login(body: LoginIn):
    email = body.email.strip().lower()
    user = await db.users.find_one({"email": email}, {"_id": 0})
    ok = False
    if user and user.get("password_hash"):
        ok = await asyncio.to_thread(lambda: bcrypt.checkpw(body.password.encode(), user["password_hash"].encode()))
    if not ok:
        if user and not user.get("password_hash"):
            raise HTTPException(401, "Ce compte utilise la connexion Google ou téléphone.")
        raise HTTPException(401, "E-mail ou mot de passe incorrect.")
    return {"session_token": await new_session(user["user_id"]), "user": public_user(user)}


class ForgotIn(BaseModel):
    email: str = Field(..., max_length=200)


class ResetIn(BaseModel):
    email: str = Field(..., max_length=200)
    code: str = Field(..., min_length=6, max_length=6)
    password: str = Field(..., min_length=8, max_length=200)


def _code_hash(email: str, code: str) -> str:
    return hashlib.sha256(f"{email}:{code}".encode()).hexdigest()


@api.post("/auth/forgot")
async def auth_forgot(body: ForgotIn):
    """Email a 6-digit code. Always answers ok so nobody can probe which addresses have an account."""
    email = body.email.strip().lower()
    user = await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1, "name": 1})
    if not user:
        return {"ok": True}
    now = datetime.now(timezone.utc)
    last = await db.password_resets.find_one({"email": email}, {"_id": 0})
    today = now.date().isoformat()
    sends_today = (last or {}).get("sends", 0) if (last or {}).get("day") == today else 0
    if last and last["created_at"].replace(tzinfo=timezone.utc) > now - timedelta(seconds=60):
        return {"ok": True}  # a code was just sent; same answer as for any address
    if sends_today >= 5:
        return {"ok": True}  # daily cap per address against code guessing
    code = f"{secrets.randbelow(1_000_000):06d}"
    name = escape(user.get("name") or "")
    html = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF8F3">'
        '<tr><td style="padding:32px 24px;font-family:Arial,sans-serif;color:#1C1B1A">'
        f'<p style="font-size:16px">Bonjour {name},</p>'
        '<p style="font-size:16px">Voici votre code pour choisir un nouveau mot de passe dans l’app Carnet Gourmand :</p>'
        f'<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#D46B53">{code}</p>'
        '<p style="font-size:14px;color:#6B645C">Saisissez-le dans l’app. Il est valable 15 minutes. '
        'Si vous n’avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas.</p>'
        '<p style="font-size:12px;color:#8A837B">Envoyé par Carnet Gourmand. Nous ne vous demanderons jamais '
        'votre mot de passe par e-mail.</p></td></tr></table>'
    )
    await send_email(to=[email], subject="Votre code Carnet Gourmand", html=html)
    # Stored only once the email is accepted, so a failed send never blocks a retry.
    await db.password_resets.update_one(
        {"email": email},
        {"$set": {"email": email, "code_hash": _code_hash(email, code), "attempts": 0, "created_at": now,
                  "expires_at": now + timedelta(minutes=15), "day": today, "sends": sends_today + 1}},
        upsert=True,
    )
    return {"ok": True}


@api.post("/auth/reset")
async def auth_reset(body: ResetIn):
    email = body.email.strip().lower()
    doc = await db.password_resets.find_one({"email": email}, {"_id": 0})
    bad = HTTPException(400, "Code incorrect ou expiré.")
    if not doc or doc["expires_at"].replace(tzinfo=timezone.utc) < datetime.now(timezone.utc) or doc.get("attempts", 0) >= 5:
        raise bad
    if not secrets.compare_digest(doc["code_hash"], _code_hash(email, body.code.strip())):
        await db.password_resets.update_one({"email": email}, {"$inc": {"attempts": 1}})
        raise bad
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user:
        raise bad
    pw_hash = await asyncio.to_thread(lambda: bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode())
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"password_hash": pw_hash, "email_verified": True}})
    await db.password_resets.delete_one({"email": email})
    await db.user_sessions.delete_many({"user_id": user["user_id"]})  # sign out everywhere else
    user = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})
    return {"session_token": await new_session(user["user_id"]), "user": user}


@api.delete("/auth/account")
async def auth_delete_account(request: Request):
    """Delete the signed-in user's account and all their data (explicit, confirmed user action)."""
    user = await current_user(request)
    uid = user["user_id"]
    await db.files.update_many({"owner_id": uid}, {"$set": {"is_deleted": True}})
    for coll in ("recipes", "shopping", "meal_plan", "user_sessions"):
        await db[coll].delete_many({"user_id": uid})
    if user.get("email"):
        await db.password_resets.delete_many({"email": user["email"]})
    await db.users.delete_one({"user_id": uid})
    if user.get("external_id"):  # phone account: remove it on Clerk's side too
        try:
            await asyncio.to_thread(
                lambda: requests.delete(
                    f"https://api.clerk.com/v1/users/{user['external_id']}",
                    headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "carnet-gourmand"},
                    timeout=10,
                )
            )
        except Exception as exc:
            logger.warning("clerk user delete failed: %s", exc)
    logger.info("account deleted: %s", uid)
    return {"ok": True}


@api.post("/auth/clerk")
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


class UrlIn(BaseModel):
    url: str


class TextIn(BaseModel):
    text: str


# ---------------------------------------------------------------- Auth
async def current_user(request: Request, token_override: Optional[str] = None) -> dict:
    token = token_override or request.cookies.get("session_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(401, "Non authentifié")
    sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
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


@api.post("/auth/session")
async def auth_session(body: SessionIn, response: Response):
    try:
        async with httpx.AsyncClient(timeout=20) as hc:
            r = await hc.get(
                "https://api.emergent.sh/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": body.session_id},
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
    response.set_cookie("session_token", token, httponly=True, secure=True, samesite="none", path="/", max_age=7 * 24 * 3600)
    return {"session_token": token, "user": user}


# ---- Phone hand-off: Google returns to this backend page (no deep link needed), the page
# parks the session_id under a one-time nonce generated by the app, and the app claims it.
NONCE_RE = re.compile(r"^[a-f0-9]{32,64}$")
APP_LINK_RE = re.compile(r"^(exp|exps|carnetgourmand)://[^\s\"'<>]*$")


class HandoffIn(BaseModel):
    nonce: str
    session_id: Optional[str] = None


RETURN_PAGE = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Carnet Gourmand</title>
<style>body{font-family:-apple-system,Roboto,sans-serif;background:#FBF8F3;color:#1C1B1A;display:flex;
min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center;padding:24px}
h1{font-size:26px}p{color:#6B645C;font-size:16px;line-height:1.5}a{display:inline-block;margin-top:16px;
background:#D46B53;color:#fff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:700}</style>
</head><body><div><h1 id="t">Connexion en cours…</h1><p id="m"></p><a id="b" style="display:none">Retourner à l’app</a></div>
<script>
(function(){
  var q=new URLSearchParams(location.search), h=new URLSearchParams(location.hash.replace(/^#/,''));
  var sid=h.get('session_id')||q.get('session_id'), nonce=q.get('nonce'), app=__APP__;
  try{history.replaceState(null,'',location.pathname+'?nonce='+encodeURIComponent(nonce||''));}catch(e){}
  function done(ok){
    document.getElementById('t').textContent=ok?'Connexion réussie':'Connexion impossible';
    document.getElementById('m').textContent=ok?'Vous pouvez revenir dans Carnet Gourmand : la connexion se termine toute seule.':'Fermez cette page et réessayez depuis l’app.';
    if(ok&&app){var b=document.getElementById('b');b.href=app;b.style.display='inline-block';setTimeout(function(){location.href=app},300);}
  }
  if(!sid||!nonce){done(false);return;}
  fetch(location.pathname.replace(/return$/,'handoff'),{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({nonce:nonce,session_id:sid})}).then(function(r){done(r.ok)}).catch(function(){done(false)});
})();
</script></body></html>"""


@api.get("/auth/return")
async def auth_return(app: Optional[str] = None):
    link = app if app and APP_LINK_RE.match(app) else ""
    return HTMLResponse(RETURN_PAGE.replace("__APP__", json.dumps(link)))


@api.post("/auth/handoff")
async def auth_handoff(body: HandoffIn):
    if not NONCE_RE.match(body.nonce) or not body.session_id or len(body.session_id) > 500:
        raise HTTPException(400, "Requête invalide")
    now = datetime.now(timezone.utc)
    # First write wins: a nonce can't be re-pointed to another session.
    await db.auth_handoffs.update_one(
        {"nonce": body.nonce},
        {"$setOnInsert": {"nonce": body.nonce, "session_id": body.session_id, "created_at": now, "expires_at": now + timedelta(minutes=10)}},
        upsert=True,
    )
    return {"ok": True}


@api.post("/auth/handoff/claim")
async def auth_handoff_claim(body: HandoffIn, response: Response):
    if not NONCE_RE.match(body.nonce):
        raise HTTPException(400, "Requête invalide")
    doc = await db.auth_handoffs.find_one({"nonce": body.nonce, "expires_at": {"$gt": datetime.now(timezone.utc)}})
    if not doc:
        raise HTTPException(404, "En attente")
    try:
        result = await auth_session(SessionIn(session_id=doc["session_id"]), response)
    except HTTPException as exc:
        if exc.status_code != 502:  # keep it for a retry only when the auth service is down
            await db.auth_handoffs.delete_one({"nonce": body.nonce})
        raise
    await db.auth_handoffs.delete_one({"nonce": body.nonce})
    return result


@api.get("/auth/me")
async def auth_me(request: Request):
    return await current_user(request)


@api.post("/auth/logout")
async def auth_logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    auth = request.headers.get("Authorization", "")
    if not token and auth.startswith("Bearer "):
        token = auth[7:]
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ---------------------------------------------------------------- AI extraction
SYSTEM_PROMPT = f"""Tu es un assistant culinaire. On te donne le contenu brut d'une page web, d'une publication Facebook/Instagram ou d'une photo.
Extrais LA recette et renvoie UNIQUEMENT un objet JSON valide (sans texte autour, sans markdown) avec exactement ces clés :
{{"is_recipe": bool, "title": str, "description": str (1 phrase courte), "servings": int, "prep_time": int|null (minutes), "cook_time": int|null (minutes),
"category": une valeur parmi {CATEGORIES}, "ingredients": [{{"quantity": number|null, "unit": str, "name": str}}], "steps": [str]}}
Règles : tout en français (traduis si besoin). Quantités en nombre décimal (1/2 -> 0.5). unit courte (g, kg, ml, cl, l, c. à soupe, c. à café, pincée, ou "" si à l'unité).
Chaque étape est une phrase claire et autonome. Si aucune recette n'est présente, renvoie {{"is_recipe": false}}. Si le nombre de portions est inconnu, mets 4."""


def parse_json(text: str) -> dict:
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no json")
    return json.loads(text[start:end + 1])


async def ai_extract(user_text: str, image_b64: Optional[str] = None) -> dict:
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"extract_{uuid.uuid4().hex}",
        system_message=SYSTEM_PROMPT,
    ).with_model("openai", "gpt-5.4")
    msg = UserMessage(text=user_text, file_contents=[ImageContent(image_base64=image_b64)] if image_b64 else None) \
        if image_b64 else UserMessage(text=user_text)
    try:
        reply = await chat.send_message(msg)
        data = parse_json(reply)
    except Exception as exc:
        logger.error("ai_extract failed: %s", exc)
        raise HTTPException(502, "L'extraction de la recette a échoué. Réessayez.")
    if not data.get("is_recipe", True) or not data.get("ingredients") and not data.get("steps"):
        raise HTTPException(422, "Aucune recette trouvée dans ce contenu.")
    return data


async def save_recipe(user: dict, data: dict, source_type: str, source_url=None, image_url=None) -> dict:
    ingredients = []
    for ing in data.get("ingredients") or []:
        if not isinstance(ing, dict) or not ing.get("name"):
            continue
        q = ing.get("quantity")
        try:
            q = float(q) if q not in (None, "") else None
        except (TypeError, ValueError):
            q = None
        ingredients.append(Ingredient(quantity=q, unit=str(ing.get("unit") or ""), name=str(ing["name"])))
    category = data.get("category") if data.get("category") in CATEGORIES else "Autre"

    def to_int(v):
        try:
            return int(v) if v not in (None, "") else None
        except (TypeError, ValueError):
            return None

    recipe = Recipe(
        recipe_id=f"rec_{uuid.uuid4().hex[:12]}",
        user_id=user["user_id"],
        title=str(data.get("title") or "Recette sans titre"),
        description=str(data.get("description") or ""),
        image_url=image_url,
        source_url=source_url,
        source_type=source_type,
        servings=to_int(data.get("servings")) or 4,
        prep_time=to_int(data.get("prep_time")),
        cook_time=to_int(data.get("cook_time")),
        category=category,
        ingredients=ingredients,
        steps=[str(s) for s in (data.get("steps") or []) if s],
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    await db.recipes.insert_one(recipe.model_dump())
    # Usage counter shown in the app (free plan quota is checked client-side).
    await db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"ai_imports": 1}})
    return recipe.model_dump()


@api.get("/usage")
async def usage(request: Request):
    user = await current_user(request)
    doc = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "ai_imports": 1, "beta_until": 1}) or {}
    until = doc.get("beta_until")
    try:
        dt = until if isinstance(until, datetime) else datetime.fromisoformat(str(until)) if until else None
        if dt and dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
    except ValueError:
        dt = None
    beta = bool(dt and dt > datetime.now(timezone.utc))
    return {"ai_imports": int(doc.get("ai_imports", 0)), "beta": beta, "beta_until": dt.isoformat() if beta else None}


class BetaIn(BaseModel):
    code: str = Field(..., min_length=1, max_length=64)


@api.post("/beta/redeem")
async def beta_redeem(body: BetaIn, request: Request):
    """Owner's beta code (BETA_CODE env) unlocks Pro features for 90 days on this account."""
    user = await current_user(request)
    expected = os.environ.get("BETA_CODE", "")
    tries = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "beta_tries": 1, "beta_tries_at": 1}) or {}
    recent = str(tries.get("beta_tries_at", "")) > (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    if tries.get("beta_tries", 0) >= 10 and recent:
        raise HTTPException(429, "Trop d'essais. Réessayez dans une heure.")
    if not expected or not secrets.compare_digest(body.code.strip().upper(), expected.upper()):
        await db.users.update_one(
            {"user_id": user["user_id"]},
            {"$set": {"beta_tries": (tries.get("beta_tries", 0) if recent else 0) + 1,
                      "beta_tries_at": datetime.now(timezone.utc).isoformat()}},
        )
        raise HTTPException(400, "Code bêta invalide.")
    until = (datetime.now(timezone.utc) + timedelta(days=90)).isoformat()
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"beta_until": until, "beta_tries": 0}})
    logger.info("beta access granted: %s until %s", user["user_id"], until)
    return {"beta": True, "beta_until": until}


def find_jsonld_recipe(soup: BeautifulSoup):
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except Exception:
            continue
        stack = [data]
        while stack:
            node = stack.pop()
            if isinstance(node, list):
                stack.extend(node)
            elif isinstance(node, dict):
                t = node.get("@type")
                if t == "Recipe" or (isinstance(t, list) and "Recipe" in t):
                    return node
                stack.extend(node.get("@graph", []) if isinstance(node.get("@graph"), list) else [])
    return None


def jsonld_image(rec: dict) -> Optional[str]:
    img = rec.get("image")
    if isinstance(img, list) and img:
        img = img[0]
    if isinstance(img, dict):
        img = img.get("url")
    return img if isinstance(img, str) else None


UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


# ---------------------------------------------------------------- Import routes
@api.post("/import/url")
async def import_url(body: UrlIn, request: Request):
    user = await current_user(request)
    url = body.url.strip()
    if not re.match(r"^https?://", url):
        url = "https://" + url
    host = (urlparse(url).hostname or "").lower()
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, None)
        if not host or any(not ipaddress.ip_address(i[4][0]).is_global for i in infos):
            raise ValueError("private address")
    except Exception:
        raise HTTPException(422, "Impossible d'ouvrir ce lien. Vérifiez l'adresse ou collez le texte de la recette.")
    social = any(d in host for d in ("instagram.com", "facebook.com", "fb.watch", "fb.com"))
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={
            "User-Agent": "facebookexternalhit/1.1" if social else UA,
            "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        }) as hc:
            r = await hc.get(url)
        if r.status_code >= 400 and not social:
            raise ValueError(f"status {r.status_code}")
        html = r.text[:2_000_000]
    except Exception as exc:
        logger.warning("fetch failed %s: %s", url, exc)
        raise HTTPException(422, "Impossible d'ouvrir ce lien. Vérifiez l'adresse ou collez le texte de la recette.")

    soup = BeautifulSoup(html, "html.parser")

    def meta(prop):
        tag = soup.find("meta", attrs={"property": prop}) or soup.find("meta", attrs={"name": prop})
        return tag.get("content") if tag and tag.get("content") else None

    image_url = meta("og:image")
    rec = find_jsonld_recipe(soup)
    if rec:
        image_url = jsonld_image(rec) or image_url
        content = "Données structurées de la recette :\n" + json.dumps(rec, ensure_ascii=False)[:15000]
    else:
        for t in soup(["script", "style", "noscript", "svg", "header", "footer", "nav"]):
            t.decompose()
        parts = [meta("og:title") or "", meta("og:description") or "", meta("description") or ""]
        body_text = re.sub(r"\n\s*\n+", "\n", soup.get_text("\n")).strip()
        content = "\n".join(p for p in parts if p) + "\n\n" + body_text[:15000]
        if len(content.strip()) < 80:
            raise HTTPException(422, "Cette publication ne peut pas être lue directement. Copiez son texte dans l'onglet « Texte ».")
    data = await ai_extract(f"Source : {url}\n\n{content}")
    return await save_recipe(user, data, "url", source_url=url, image_url=image_url)


@api.post("/import/text")
async def import_text(body: TextIn, request: Request):
    user = await current_user(request)
    if len(body.text.strip()) < 20:
        raise HTTPException(422, "Le texte est trop court pour contenir une recette.")
    data = await ai_extract(body.text[:20000])
    return await save_recipe(user, data, "text")


@api.post("/import/image")
async def import_image(request: Request, image: UploadFile = File(...)):
    user = await current_user(request)
    raw = await image.read()
    logger.info("import image: %d bytes, content_type=%s, head=%r", len(raw), image.content_type, raw[:12])
    return await import_image_bytes(user, raw)


class ImageB64In(BaseModel):
    image_b64: str = Field(..., max_length=21_000_000)


def decode_b64(s: str) -> bytes:
    try:
        return base64.b64decode(s.split(",", 1)[-1] if s.startswith("data:") else s, validate=False)
    except Exception:
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")


@api.post("/import/image-b64")
async def import_image_b64(body: ImageB64In, request: Request):
    """Phones send the photo as base64 JSON: no multipart part that a runtime could mangle."""
    user = await current_user(request)
    raw = decode_b64(body.image_b64)
    logger.info("import image b64: %d bytes, head=%r", len(raw), raw[:12])
    return await import_image_bytes(user, raw)


async def import_image_bytes(user: dict, raw: bytes):
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(413, "Image trop lourde (15 Mo maximum).")
    try:
        raw = await asyncio.to_thread(to_jpeg, raw, 2048)
    except Exception as exc:
        logger.warning("image conversion failed: %s", exc)
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")
    b64 = base64.b64encode(raw).decode()
    data = await ai_extract("Extrais la recette visible sur cette image (capture d'écran ou photo).", image_b64=b64)
    return await save_recipe(user, data, "photo")


# ---------------------------------------------------------------- Recipe routes
@api.get("/categories")
async def categories():
    return CATEGORIES


@api.get("/recipes")
async def list_recipes(request: Request, q: Optional[str] = None, category: Optional[str] = None, favorite: bool = False):
    user = await current_user(request)
    query: dict = {"user_id": user["user_id"]}
    if category:
        query["category"] = category
    if favorite:
        query["favorite"] = True
    if q:
        query["title"] = {"$regex": re.escape(q), "$options": "i"}
    docs = await db.recipes.find(query, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Recipe(**d).model_dump() for d in docs]


async def get_owned(recipe_id: str, user: dict) -> dict:
    doc = await db.recipes.find_one({"recipe_id": recipe_id, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Recette introuvable")
    return doc


@api.get("/recipes/{recipe_id}")
async def get_recipe(recipe_id: str, request: Request):
    user = await current_user(request)
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


def clean_changes(changes: dict) -> dict:
    if "category" in changes and changes["category"] not in CATEGORIES:
        raise HTTPException(400, "Catégorie inconnue")
    if "title" in changes:
        changes["title"] = (changes["title"] or "").strip()
        if not changes["title"]:
            raise HTTPException(400, "Le titre est obligatoire")
    if "ingredients" in changes:
        changes["ingredients"] = [
            {**i, "name": i["name"].strip(), "unit": (i.get("unit") or "").strip()} for i in changes["ingredients"] if i["name"].strip()
        ]
    if "steps" in changes:
        changes["steps"] = [s.strip() for s in changes["steps"] if s.strip()]
    return changes


@api.post("/recipes")
async def create_recipe(body: RecipeUpdate, request: Request):
    user = await current_user(request)
    data = clean_changes({k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None})
    if not data.get("title"):
        raise HTTPException(400, "Le titre est obligatoire")
    recipe = Recipe(
        recipe_id=f"rec_{uuid.uuid4().hex[:12]}",
        user_id=user["user_id"],
        source_type="manual",
        created_at=datetime.now(timezone.utc).isoformat(),
        **data,
    )
    await db.recipes.insert_one(recipe.model_dump())
    return recipe.model_dump()


@api.patch("/recipes/{recipe_id}")
async def update_recipe(recipe_id: str, body: RecipeUpdate, request: Request):
    user = await current_user(request)
    await get_owned(recipe_id, user)
    changes = body.model_dump(exclude_unset=True)
    # Times may be cleared explicitly with null; other fields ignore null.
    changes = clean_changes({k: v for k, v in changes.items() if v is not None or k in ("prep_time", "cook_time")})
    if changes:
        await db.recipes.update_one({"recipe_id": recipe_id}, {"$set": changes})
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


@api.delete("/recipes/{recipe_id}")
async def delete_recipe(recipe_id: str, request: Request):
    user = await current_user(request)
    doc = await get_owned(recipe_id, user)
    img = doc.get("image_url") or ""
    if img.startswith("/api/files/"):
        await db.files.update_one({"storage_path": img[len("/api/files/"):], "owner_id": user["user_id"]}, {"$set": {"is_deleted": True}})
    await db.recipes.delete_one({"recipe_id": recipe_id})
    return {"ok": True}


def to_jpeg(raw: bytes, max_side: int = 1600) -> bytes:
    from PIL import Image, ImageOps
    from pillow_heif import register_heif_opener
    register_heif_opener()  # iPhone HEIC/HEIF photos
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=82)
    return buf.getvalue()


@api.post("/recipes/{recipe_id}/photo")
async def upload_recipe_photo(recipe_id: str, request: Request, image: UploadFile = File(...)):
    user = await current_user(request)
    await get_owned(recipe_id, user)
    raw = await image.read()
    logger.info("recipe photo: %d bytes, content_type=%s, head=%r", len(raw), image.content_type, raw[:12])
    return await set_recipe_photo(user, recipe_id, raw, image.filename)


@api.post("/recipes/{recipe_id}/photo-b64")
async def upload_recipe_photo_b64(recipe_id: str, body: ImageB64In, request: Request):
    user = await current_user(request)
    await get_owned(recipe_id, user)
    raw = decode_b64(body.image_b64)
    logger.info("recipe photo b64: %d bytes, head=%r", len(raw), raw[:12])
    return await set_recipe_photo(user, recipe_id, raw, "photo.jpg")


async def set_recipe_photo(user: dict, recipe_id: str, raw: bytes, filename: Optional[str]):
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(413, "Image trop lourde (15 Mo maximum).")
    try:
        data = await asyncio.to_thread(to_jpeg, raw)
    except Exception:
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4()}.jpg"
    try:
        result = await run_in_threadpool(put_object, path, data, "image/jpeg")
    except requests.HTTPError as exc:
        code = exc.response.status_code if exc.response is not None else 0
        logger.error("photo upload failed: %s", code)
        msg = "Stockage indisponible (crédits épuisés)." if code in (402, 439) else "L'envoi de la photo a échoué. Réessayez."
        raise HTTPException(502, msg)
    except Exception as exc:
        logger.error("photo upload failed: %s", exc)
        raise HTTPException(502, "L'envoi de la photo a échoué. Réessayez.")
    await db.files.insert_one({
        "id": str(uuid.uuid4()), "owner_id": user["user_id"], "storage_path": result["path"],
        "original_filename": filename, "content_type": "image/jpeg", "size": result.get("size"),
        "is_deleted": False, "created_at": datetime.now(timezone.utc).isoformat(),
    })
    old = (await get_owned(recipe_id, user)).get("image_url") or ""
    if old.startswith("/api/files/"):
        await db.files.update_one({"storage_path": old[len("/api/files/"):], "owner_id": user["user_id"]}, {"$set": {"is_deleted": True}})
    await db.recipes.update_one({"recipe_id": recipe_id}, {"$set": {"image_url": f"/api/files/{result['path']}"}})
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


# Image components on web cannot send headers, so ?auth=<token> is accepted too.
@api.get("/files/{path:path}")
async def download_file(path: str, request: Request, auth: Optional[str] = None):
    user = await current_user(request, auth)
    record = await db.files.find_one({"storage_path": path, "owner_id": user["user_id"], "is_deleted": False}, {"_id": 0})
    if not record:
        raise HTTPException(404, "Fichier introuvable")
    try:
        data, ctype = await run_in_threadpool(get_object, path)
    except Exception as exc:
        logger.error("file download failed: %s", exc)
        raise HTTPException(502, "Image indisponible")
    return Response(content=data, media_type=record.get("content_type", ctype),
                    headers={"Cache-Control": "private, max-age=31536000, immutable"})


# ---------- Shopping list ----------
class ShoppingItem(BaseModel):
    item_id: str
    user_id: str
    name: str
    quantity: Optional[float] = None
    unit: str = ""
    recipe_id: Optional[str] = None
    recipe_title: Optional[str] = None
    checked: bool = False
    created_at: str


class ShoppingIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class ShoppingPatch(BaseModel):
    checked: bool


class FromRecipeIn(BaseModel):
    servings: Optional[int] = Field(None, ge=1, le=100)


class FromPlanIn(BaseModel):
    start: str
    days: int = Field(7, ge=1, le=31)


async def add_ingredients(user: dict, recipe: dict, factor: float) -> int:
    added = 0
    for ing in recipe.get("ingredients", []):
        name = (ing.get("name") or "").strip()
        if not name:
            continue
        unit = (ing.get("unit") or "").strip()
        qty = ing.get("quantity")
        qty = round(qty * factor, 2) if isinstance(qty, (int, float)) else None
        existing = await db.shopping.find_one(
            {"user_id": user["user_id"], "checked": False, "unit": unit,
             "name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}},
            {"_id": 0},
        )
        if existing and (qty is not None) == (existing.get("quantity") is not None):
            new_qty = round(existing["quantity"] + qty, 2) if qty is not None else None
            await db.shopping.update_one({"item_id": existing["item_id"]}, {"$set": {"quantity": new_qty}})
        else:
            item = ShoppingItem(
                item_id=f"shp_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], name=name, quantity=qty, unit=unit,
                recipe_id=recipe["recipe_id"], recipe_title=recipe.get("title"),
                created_at=datetime.now(timezone.utc).isoformat(),
            )
            await db.shopping.insert_one(item.model_dump())
        added += 1
    return added


@api.get("/shopping")
async def list_shopping(request: Request):
    user = await current_user(request)
    docs = await db.shopping.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return [ShoppingItem(**d).model_dump() for d in docs]


@api.post("/shopping")
async def add_shopping(body: ShoppingIn, request: Request):
    user = await current_user(request)
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Article vide")
    item = ShoppingItem(item_id=f"shp_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], name=name,
                        created_at=datetime.now(timezone.utc).isoformat())
    await db.shopping.insert_one(item.model_dump())
    return item.model_dump()


@api.post("/shopping/from-recipe/{recipe_id}")
async def shopping_from_recipe(recipe_id: str, body: FromRecipeIn, request: Request):
    user = await current_user(request)
    recipe = await get_owned(recipe_id, user)
    factor = (body.servings or recipe.get("servings") or 1) / (recipe.get("servings") or 1)
    return {"added": await add_ingredients(user, recipe, factor)}


@api.post("/shopping/from-plan")
async def shopping_from_plan(body: FromPlanIn, request: Request):
    user = await current_user(request)
    try:
        start = datetime.strptime(body.start, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Date invalide")
    end = (start + timedelta(days=body.days - 1)).isoformat()
    entries = await db.meal_plan.find(
        {"user_id": user["user_id"], "date": {"$gte": start.isoformat(), "$lte": end}}, {"_id": 0}
    ).to_list(500)
    added = 0
    planned = 0
    for e in entries:
        recipe = await db.recipes.find_one({"recipe_id": e["recipe_id"], "user_id": user["user_id"]}, {"_id": 0})
        if recipe:
            planned += 1
            added += await add_ingredients(user, recipe, 1.0)
    return {"added": added, "recipes": planned}


@api.patch("/shopping/{item_id}")
async def patch_shopping(item_id: str, body: ShoppingPatch, request: Request):
    user = await current_user(request)
    res = await db.shopping.find_one_and_update(
        {"item_id": item_id, "user_id": user["user_id"]}, {"$set": {"checked": body.checked}},
        projection={"_id": 0}, return_document=True,
    )
    if not res:
        raise HTTPException(404, "Article introuvable")
    return ShoppingItem(**res).model_dump()


@api.delete("/shopping/{item_id}")
async def delete_shopping(item_id: str, request: Request):
    user = await current_user(request)
    res = await db.shopping.delete_one({"item_id": item_id, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(404, "Article introuvable")
    return {"ok": True}


@api.post("/shopping/clear-checked")
async def clear_checked(request: Request):
    user = await current_user(request)
    res = await db.shopping.delete_many({"user_id": user["user_id"], "checked": True})
    return {"deleted": res.deleted_count}


# ---------- Meal plan ----------
MEALS = ("midi", "soir")


class PlanEntry(BaseModel):
    entry_id: str
    user_id: str
    date: str
    meal: str
    recipe_id: str
    recipe_title: str
    image_url: Optional[str] = None
    category: Optional[str] = None
    created_at: str


class PlanIn(BaseModel):
    date: str
    meal: str
    recipe_id: str


@api.get("/plan")
async def list_plan(request: Request, start: str, days: int = 7):
    user = await current_user(request)
    try:
        s = datetime.strptime(start, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Date invalide")
    days = max(1, min(days, 31))
    end = (s + timedelta(days=days - 1)).isoformat()
    docs = await db.meal_plan.find(
        {"user_id": user["user_id"], "date": {"$gte": s.isoformat(), "$lte": end}}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    # Keep title/photo in sync with the recipe.
    ids = list({d["recipe_id"] for d in docs})
    recipes = {r["recipe_id"]: r async for r in db.recipes.find({"recipe_id": {"$in": ids}, "user_id": user["user_id"]}, {"_id": 0, "recipe_id": 1, "title": 1, "image_url": 1, "category": 1})}
    out = []
    for d in docs:
        r = recipes.get(d["recipe_id"])
        if not r:
            continue
        d["recipe_title"], d["image_url"], d["category"] = r["title"], r.get("image_url"), r.get("category")
        out.append(PlanEntry(**d).model_dump())
    return out


@api.post("/plan")
async def add_plan(body: PlanIn, request: Request):
    user = await current_user(request)
    if body.meal not in MEALS:
        raise HTTPException(400, "Repas inconnu")
    try:
        datetime.strptime(body.date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Date invalide")
    recipe = await get_owned(body.recipe_id, user)
    entry = PlanEntry(
        entry_id=f"pln_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], date=body.date, meal=body.meal,
        recipe_id=recipe["recipe_id"], recipe_title=recipe["title"], image_url=recipe.get("image_url"),
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    await db.meal_plan.insert_one(entry.model_dump())
    return entry.model_dump()


@api.delete("/plan/{entry_id}")
async def delete_plan(entry_id: str, request: Request):
    user = await current_user(request)
    res = await db.meal_plan.delete_one({"entry_id": entry_id, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(404, "Entrée introuvable")
    return {"ok": True}


app.include_router(api)
app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origin_regex=".*",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def start_index_build():
    app.state.index_task = asyncio.create_task(ensure_indexes())


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
