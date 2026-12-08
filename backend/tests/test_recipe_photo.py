# Recipe own-photo upload (POST /api/recipes/{id}/photo) + authenticated file download (GET /api/files/{path})
import io
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from PIL import Image, ImageDraw
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
TOKEN = "test_session_token_123"
H = {"Authorization": f"Bearer {TOKEN}"}

_env = dotenv_values("/app/backend/.env")
db = MongoClient(_env["MONGO_URL"])[_env["DB_NAME"]]


def real_png(w=2400, h=1800) -> bytes:
    img = Image.new("RGB", (w, h), (240, 220, 190))
    d = ImageDraw.Draw(img)
    for i in range(0, w, 120):
        d.line([(i, 0), (w - i, h)], fill=(120, 60, 20), width=8)
    d.ellipse([w // 4, h // 4, 3 * w // 4, 3 * h // 4], fill=(200, 80, 40), outline=(40, 20, 10), width=20)
    d.rectangle([100, 100, 500, 400], fill=(30, 120, 60))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def recipe():
    r = requests.post(f"{API}/recipes", headers=H, json={"title": "TEST_photo recette", "ingredients": [{"quantity": "1", "name": "oeuf"}], "steps": ["Cuire"]}, timeout=30)
    assert r.status_code in (200, 201), r.text
    rec = r.json()
    yield rec
    requests.delete(f"{API}/recipes/{rec['recipe_id']}", headers=H, timeout=30)


@pytest.fixture(scope="module")
def other_user():
    uid = f"TEST_user_{uuid.uuid4().hex[:8]}"
    tok = f"test_session_other_{uuid.uuid4().hex[:8]}"
    db.users.insert_one({"user_id": uid, "email": f"test.user.{uid}@example.com", "name": "TEST other"})
    db.user_sessions.insert_one({"session_token": tok, "user_id": uid, "expires_at": datetime.now(timezone.utc) + timedelta(hours=1)})
    yield {"user_id": uid, "token": tok}
    db.user_sessions.delete_one({"session_token": tok})
    db.users.delete_one({"user_id": uid})


@pytest.fixture(scope="module")
def uploaded(recipe):
    png = real_png()
    r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo", headers=H,
                      files={"image": ("plat.png", png, "image/png")}, timeout=90)
    assert r.status_code == 200, r.text
    return r.json()


class TestPhotoUpload:
    def test_upload_sets_image_url(self, uploaded, recipe):
        assert uploaded["recipe_id"] == recipe["recipe_id"]
        assert uploaded["image_url"].startswith("/api/files/carnet-gourmand/uploads/user_test01/")
        assert uploaded["image_url"].endswith(".jpg")
        assert "_id" not in uploaded

    def test_persisted_on_get(self, uploaded, recipe):
        r = requests.get(f"{API}/recipes/{recipe['recipe_id']}", headers=H, timeout=30)
        assert r.json()["image_url"] == uploaded["image_url"]

    def test_file_record(self, uploaded):
        path = uploaded["image_url"][len("/api/files/"):]
        rec = db.files.find_one({"storage_path": path})
        assert rec and rec["owner_id"] == "user_test01" and rec["content_type"] == "image/jpeg"
        assert rec["is_deleted"] is False and rec["size"] > 0
        assert not path.startswith("/")

    def test_upload_response_no_storage_key(self, uploaded):
        assert "key" not in str(uploaded).lower() or "storage_key" not in str(uploaded).lower()

    def test_non_image_400(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo", headers=H,
                          files={"image": ("doc.txt", b"not an image at all", "text/plain")}, timeout=30)
        assert r.status_code == 400

    def test_no_auth_401(self, recipe):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo",
                          files={"image": ("p.png", real_png(200, 150), "image/png")}, timeout=30)
        assert r.status_code == 401

    def test_other_user_recipe_404(self, recipe, other_user):
        r = requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo", headers={"Authorization": f"Bearer {other_user['token']}"},
                          files={"image": ("p.png", real_png(200, 150), "image/png")}, timeout=30)
        assert r.status_code == 404

    def test_unknown_recipe_404(self):
        r = requests.post(f"{API}/recipes/rcp_doesnotexist/photo", headers=H,
                          files={"image": ("p.png", real_png(200, 150), "image/png")}, timeout=30)
        assert r.status_code == 404


class TestFileDownload:
    def test_bearer_download_jpeg_compressed(self, uploaded):
        r = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{uploaded['image_url']}", headers=H, timeout=60)
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("image/jpeg")
        img = Image.open(io.BytesIO(r.content))
        assert img.format == "JPEG" and max(img.size) <= 1600

    def test_query_auth_download(self, uploaded):
        r = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{uploaded['image_url']}?auth={TOKEN}", timeout=60)
        assert r.status_code == 200 and r.content[:3] == b"\xff\xd8\xff"

    def test_no_auth_401(self, uploaded):
        r = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{uploaded['image_url']}", timeout=30)
        assert r.status_code == 401

    def test_bad_query_token_401(self, uploaded):
        r = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{uploaded['image_url']}?auth=bogus", timeout=30)
        assert r.status_code == 401

    def test_other_user_404(self, uploaded, other_user):
        r = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{uploaded['image_url']}?auth={other_user['token']}", timeout=30)
        assert r.status_code == 404

    def test_unknown_path_404(self):
        r = requests.get(f"{API}/files/carnet-gourmand/uploads/user_test01/nope.jpg", headers=H, timeout=30)
        assert r.status_code == 404
