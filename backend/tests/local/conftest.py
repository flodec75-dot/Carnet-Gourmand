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
os.environ.update(MONGO_URL="mongodb://localhost", DB_NAME="tests_locaux", EMERGENT_LLM_KEY="x", EMERGENT_STORAGE_KEY="x")
os.environ.pop("REVENUECAT_SECRET_KEY", None)


# ---- Fausse IA : renvoie FakeAI.reply et garde les messages reçus
class FakeAI:
    reply: object = None
    messages: list = []

    def __init__(self, **_):
        pass

    def with_model(self, *_):
        return self

    async def send_message(self, message):
        FakeAI.messages.append(message)
        await asyncio.sleep(0)
        if isinstance(FakeAI.reply, Exception):
            raise FakeAI.reply
        return json.dumps(FakeAI.reply)


class UserMessage:
    def __init__(self, text, file_contents=None):
        self.text, self.file_contents = text, file_contents or []


class ImageContent:
    def __init__(self, image_base64):
        self.image_base64 = image_base64


chat = types.ModuleType("emergentintegrations.llm.chat")
chat.LlmChat, chat.UserMessage, chat.ImageContent = FakeAI, UserMessage, ImageContent
for name in ("emergentintegrations", "emergentintegrations.llm"):
    sys.modules[name] = types.ModuleType(name)
sys.modules["emergentintegrations.llm.chat"] = chat
try:
    import pillow_heif  # noqa: F401
except ImportError:
    sys.modules["pillow_heif"] = types.SimpleNamespace(register_heif_opener=lambda: None)

# ---- Fausse base, en place avant l'import du serveur
mongo = AsyncMongoMockClient()
motor.motor_asyncio.AsyncIOMotorClient = lambda *_a, **_k: mongo

import requests  # noqa: E402

import server  # noqa: E402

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


@pytest.fixture
def stored(monkeypatch):
    """Faux stockage de photos : dictionnaire chemin -> contenu."""
    files: dict = {}

    class Reply:
        def __init__(self, content=b"", path=""):
            self.content, self._path, self.headers = content, path, {"Content-Type": "image/jpeg"}

        def raise_for_status(self):
            pass

        def json(self):
            return {"path": self._path, "size": len(files.get(self._path, b""))}

    def put(url, data=None, **_):
        path = url.split("/objects/", 1)[1]
        files[path] = data
        return Reply(path=path)

    monkeypatch.setattr(requests, "put", put)
    monkeypatch.setattr(requests, "get", lambda url, **_: Reply(files[url.split("/objects/", 1)[1]]))
    return files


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
                await db.user_sessions.insert_one({"session_token": token, "user_id": uid, "expires_at": end})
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
