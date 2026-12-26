"""Tests locaux : l'application tourne en mémoire, sans base réelle, sans IA et sans réseau.

Lancement, depuis backend/ :
    pip install -r tests/local/requirements.txt
    python -m pytest -c tests/local/pytest.ini tests/local
"""

import asyncio
import io
import json
import os
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import motor.motor_asyncio
import pytest
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.environ.update(MONGO_URL="mongodb://localhost", DB_NAME="tests_locaux", GEMINI_API_KEY="cle-ia", R2_BUCKET="photos",
                  PUBLIC_URL="https://serveur.test/", GOOGLE_CLIENT_ID="app-google", GOOGLE_CLIENT_SECRET="secret-google")
os.environ.pop("REVENUECAT_SECRET_KEY", None)


# ---- Fausse IA : renvoie FakeAI.reply et garde les messages reçus
class FakeAI:
    reply: object = None
    messages: list = []


async def fake_ask_model(text, images_b64):
    FakeAI.messages.append(types.SimpleNamespace(text=text, images=images_b64))
    await asyncio.sleep(0)
    if isinstance(FakeAI.reply, Exception):
        raise FakeAI.reply
    return json.dumps(FakeAI.reply)


try:
    import pillow_heif  # noqa: F401
except ImportError:
    sys.modules["pillow_heif"] = types.SimpleNamespace(register_heif_opener=lambda: None)

# ---- Fausse base, en place avant l'import du serveur
mongo = AsyncMongoMockClient()
motor.motor_asyncio.AsyncIOMotorClient = lambda *_a, **_k: mongo

import server  # noqa: E402
from services import ai as ai_service, sessions, storage  # noqa: E402

real_ask_model = ai_service.ask_model
ai_service.ask_model = fake_ask_model

RECIPE = {
    "is_recipe": True, "title": "Crêpes", "description": "Faciles.", "servings": 4, "prep_time": 10, "cook_time": 20,
    "category": "Dessert", "ingredients": [{"quantity": 4, "unit": "", "name": "oeufs"}, {"quantity": 250, "unit": "g", "name": "farine"}],
    "steps": ["Mélanger.", "Cuire."],
}


@pytest.fixture
def ai():
    FakeAI.reply, FakeAI.messages = RECIPE, []
    return FakeAI


@pytest.fixture
def db():
    return mongo[os.environ["DB_NAME"]]


class FakeR2:
    """Faux stockage de photos : dictionnaire chemin -> contenu."""

    def __init__(self):
        self.files: dict = {}

    def put_object(self, Bucket, Key, Body, ContentType):
        self.files[Key] = Body

    def get_object(self, Bucket, Key):
        return {"Body": io.BytesIO(self.files[Key]), "ContentType": "image/jpeg"}

    def delete_object(self, Bucket, Key):
        self.files.pop(Key, None)


@pytest.fixture
def stored(monkeypatch):
    fake = FakeR2()
    monkeypatch.setattr(storage, "r2", lambda: fake)
    return fake.files


@pytest.fixture
def run(db):
    """Exécute un scénario `async def s(c)` avec deux utilisateurs connectés : u1 (jeton tok) et u2 (tok2)."""
    def start(scenario):
        async def go():
            for name in await db.list_collection_names():
                await db[name].delete_many({})
            end = datetime.now(timezone.utc) + timedelta(days=1)
            for uid, token in (("u1", "tok"), ("u2", "tok2")):
                await db.users.insert_one({"user_id": uid, "email": f"{uid}@b.fr", "name": uid})
                await db.user_sessions.insert_one({"session_token": sessions.token_hash(token), "user_id": uid, "expires_at": end})
            transport = httpx.ASGITransport(app=server.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test", headers={"Authorization": "Bearer tok"}) as c:
                await scenario(c)
        asyncio.run(go())
    return start


def jpeg(color="red", size=(40, 30)) -> bytes:
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture
def make_jpeg():
    return jpeg
