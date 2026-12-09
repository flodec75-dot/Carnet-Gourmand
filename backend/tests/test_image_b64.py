# Iteration 18: base64 JSON image routes for native phones (POST /api/import/image-b64, /api/recipes/{id}/photo-b64)
# plus multipart regression (web path). Uses a fresh TEST_ user (own quota) seeded directly in Mongo.
import base64
import io
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from PIL import Image
from pymongo import MongoClient

from test_image_formats import encode, recipe_img

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
AI_TIMEOUT = 180
_env = dotenv_values("/app/backend/.env")
_db = MongoClient(_env["MONGO_URL"])[_env["DB_NAME"]]
SUFFIX = uuid.uuid4().hex[:8]
UID = f"TEST_b64_{SUFFIX}"
TOKEN = f"test_session_TEST_b64_{SUFFIX}"
UID2 = f"TEST_b64o_{SUFFIX}"
TOKEN2 = f"test_session_TEST_b64o_{SUFFIX}"
H = {"Authorization": f"Bearer {TOKEN}"}
H2 = {"Authorization": f"Bearer {TOKEN2}"}
CREATED: list[tuple[str, dict]] = []


@pytest.fixture(scope="module", autouse=True)
def users():
    now = datetime.now(timezone.utc)
    for uid, tok in ((UID, TOKEN), (UID2, TOKEN2)):
        _db.users.insert_one({"user_id": uid, "email": f"test.user.{uid.lower()}@example.com", "name": uid,
                              "picture": None, "ai_imports": 0, "created_at": now})
        _db.user_sessions.insert_one({"session_token": tok, "user_id": uid, "expires_at": now + timedelta(hours=2)})
    yield
    for rid, hdr in CREATED:
        requests.delete(f"{API}/recipes/{rid}", headers=hdr, timeout=30)
    for uid, tok in ((UID, TOKEN), (UID2, TOKEN2)):
        _db.user_sessions.delete_one({"session_token": tok})
        _db.users.delete_one({"user_id": uid})
        _db.files.delete_many({"owner_id": uid})


def b64(fmt: str) -> str:
    return base64.b64encode(encode(recipe_img(), fmt)).decode()


def assert_recipe(r):
    assert r.status_code == 200, r.text
    d = r.json()
    CREATED.append((d["recipe_id"], H))
    assert d["source_type"] == "photo"
    assert "cr" in d["title"].lower() or "pe" in d["title"].lower(), d["title"]
    assert len(d["ingredients"]) >= 3
    assert any("farine" in i["name"].lower() for i in d["ingredients"])
    assert len(d["steps"]) >= 2
    g = requests.get(f"{API}/recipes/{d['recipe_id']}", headers=H, timeout=30)
    assert g.status_code == 200 and g.json()["title"] == d["title"]
    return d


# ---- import/image-b64
class TestImportB64:
    def test_jpeg_plain(self):
        assert_recipe(requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": b64("JPEG")}, timeout=AI_TIMEOUT))

    def test_jpeg_data_uri(self):
        body = {"image_b64": "data:image/jpeg;base64," + b64("JPEG")}
        assert_recipe(requests.post(f"{API}/import/image-b64", headers=H, json=body, timeout=AI_TIMEOUT))

    def test_png(self):
        assert_recipe(requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": b64("PNG")}, timeout=AI_TIMEOUT))

    def test_heic(self):
        assert_recipe(requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": b64("HEIC")}, timeout=AI_TIMEOUT))

    def test_garbage(self):
        r = requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": base64.b64encode(b"not an image" * 50).decode()}, timeout=30)
        assert r.status_code == 400 and "Image illisible" in r.json()["detail"]

    def test_invalid_b64_chars(self):
        r = requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": "%%%***not base64!!!"}, timeout=30)
        assert r.status_code == 400 and "Image illisible" in r.json()["detail"], r.text

    def test_empty_string(self):
        r = requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": ""}, timeout=30)
        assert r.status_code in (400, 422), r.text

    def test_missing_field(self):
        r = requests.post(f"{API}/import/image-b64", headers=H, json={}, timeout=30)
        assert r.status_code == 422

    def test_no_auth(self):
        r = requests.post(f"{API}/import/image-b64", json={"image_b64": b64("JPEG")}, timeout=30)
        assert r.status_code == 401

    def test_too_large(self):
        big = base64.b64encode(os.urandom(15 * 1024 * 1024 + 1024)).decode()  # ~20.0M chars < 21M max_length
        r = requests.post(f"{API}/import/image-b64", headers=H, json={"image_b64": big}, timeout=120)
        assert r.status_code == 413, r.status_code


# ---- recipes/{id}/photo-b64
@pytest.fixture(scope="module")
def recipe():
    r = requests.post(f"{API}/recipes", headers=H, json={"title": "TEST_b64 photo", "steps": ["x"]}, timeout=30)
    assert r.status_code == 200, r.text
    CREATED.append((r.json()["recipe_id"], H))
    return r.json()


def check_served_jpeg(url: str):
    f = requests.get(f"{BASE_URL.rstrip('/')}{url}", headers=H, timeout=60)
    assert f.status_code == 200
    assert f.headers["content-type"].startswith("image/jpeg")
    assert f.content[:3] == b"\xff\xd8\xff"
    assert Image.open(io.BytesIO(f.content)).format == "JPEG"


class TestPhotoB64:
    def test_jpeg(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo-b64", headers=H, json={"image_b64": b64("JPEG")}, timeout=60)
        assert r.status_code == 200, r.text
        url = r.json()["image_url"]
        assert url.startswith("/api/files/")
        assert requests.get(f"{API}/recipes/{recipe['recipe_id']}", headers=H, timeout=30).json()["image_url"] == url
        check_served_jpeg(url)
        recipe["_url"] = url

    def test_heic_data_uri_replaces(self, recipe):
        body = {"image_b64": "data:image/heic;base64," + b64("HEIC")}
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo-b64", headers=H, json=body, timeout=60)
        assert r.status_code == 200, r.text
        url = r.json()["image_url"]
        assert url != recipe.get("_url")
        check_served_jpeg(url)
        if recipe.get("_url"):
            old = requests.get(f"{BASE_URL.rstrip('/')}{recipe['_url']}", headers=H, timeout=30)
            assert old.status_code == 404

    def test_garbage(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo-b64", headers=H, json={"image_b64": base64.b64encode(b"junk" * 100).decode()}, timeout=30)
        assert r.status_code == 400 and "Image illisible" in r.json()["detail"]

    def test_other_users_recipe(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo-b64", headers=H2, json={"image_b64": b64("JPEG")}, timeout=30)
        assert r.status_code == 404

    def test_no_auth(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo-b64", json={"image_b64": b64("JPEG")}, timeout=30)
        assert r.status_code == 401


# ---- multipart regression (web path)
class TestMultipartRegression:
    def test_import_image_multipart(self):
        r = requests.post(f"{API}/import/image", headers=H, files={"image": ("r.jpg", encode(recipe_img(), "JPEG"), "image/jpeg")}, timeout=AI_TIMEOUT)
        assert_recipe(r)

    def test_photo_multipart(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo", headers=H, files={"image": ("p.png", encode(recipe_img(), "PNG"), "image/png")}, timeout=60)
        assert r.status_code == 200, r.text
        check_served_jpeg(r.json()["image_url"])

    def test_usage_counter(self):
        r = requests.get(f"{API}/usage", headers=H, timeout=30)
        if r.status_code == 404:
            pytest.skip("no /api/usage route")
        assert r.status_code == 200 and r.json()["ai_imports"] >= 1
