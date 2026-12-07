# Regression tests for Recipe importer app: auth, AI imports (text/url/image), recipe CRUD + filters, isolation
import io
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from PIL import Image, ImageDraw, ImageFont
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
BASE_URL = BASE_URL.strip('"').rstrip("/")
API = f"{BASE_URL}/api"
TOKEN = "test_session_token_123"
H = {"Authorization": f"Bearer {TOKEN}"}
AI_TIMEOUT = 120

_env = dotenv_values("/app/backend/.env")
_db = MongoClient(_env["MONGO_URL"])[_env["DB_NAME"]]

CREATED = []  # recipe ids created by this run


@pytest.fixture(scope="session", autouse=True)
def cleanup():
    yield
    for rid in CREATED:
        _db.recipes.delete_one({"recipe_id": rid})


@pytest.fixture(scope="module")
def other_user():
    """Second user + session (for isolation and logout tests)."""
    uid = f"TEST_user_{uuid.uuid4().hex[:8]}"
    tok = f"test_session_other_{uuid.uuid4().hex[:8]}"
    _db.users.insert_one({"user_id": uid, "email": f"test.user.{uid}@example.com", "name": "TEST Other"})
    _db.user_sessions.insert_one({"session_token": tok, "user_id": uid,
                                  "expires_at": datetime.now(timezone.utc) + timedelta(days=1)})
    yield uid, tok
    _db.users.delete_one({"user_id": uid})
    _db.user_sessions.delete_many({"user_id": uid})
    _db.recipes.delete_many({"user_id": uid})


# ---- Auth
class TestAuth:
    def test_me_bearer(self):
        r = requests.get(f"{API}/auth/me", headers=H, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["user_id"] == "user_test01" and "_id" not in d

    def test_me_no_token(self):
        assert requests.get(f"{API}/auth/me", timeout=20).status_code == 401

    def test_me_bad_token(self):
        r = requests.get(f"{API}/auth/me", headers={"Authorization": "Bearer nope_xyz"}, timeout=20)
        assert r.status_code == 401

    def test_me_cookie(self):
        r = requests.get(f"{API}/auth/me", cookies={"session_token": TOKEN}, timeout=20)
        assert r.status_code == 200 and r.json()["user_id"] == "user_test01"

    def test_session_fake_id(self):
        r = requests.post(f"{API}/auth/session", json={"session_id": "fake_123"}, timeout=30)
        assert r.status_code == 401

    # iteration 2: a session_token passed as session_id must be rejected; missing body -> 422
    def test_session_token_as_session_id(self):
        r = requests.post(f"{API}/auth/session", json={"session_id": TOKEN}, timeout=30)
        assert r.status_code == 401

    def test_session_missing_body(self):
        r = requests.post(f"{API}/auth/session", json={}, timeout=30)
        assert r.status_code == 422

    def test_session_fake_id_hash_like(self):
        # value extracted by the frontend regex can contain URL-decoded chars
        r = requests.post(f"{API}/auth/session", json={"session_id": "abc def/xyz"}, timeout=30)
        assert r.status_code == 401


    def test_logout_invalidates(self, other_user):
        uid, _ = other_user
        tok = f"test_session_logout_{uuid.uuid4().hex[:8]}"
        _db.user_sessions.insert_one({"session_token": tok, "user_id": uid,
                                      "expires_at": datetime.now(timezone.utc) + timedelta(days=1)})
        h = {"Authorization": f"Bearer {tok}"}
        assert requests.get(f"{API}/auth/me", headers=h, timeout=20).status_code == 200
        assert requests.post(f"{API}/auth/logout", headers=h, timeout=20).status_code == 200
        assert requests.get(f"{API}/auth/me", headers=h, timeout=20).status_code == 401


# ---- Imports (AI, serialized)
class TestImports:
    def test_text_too_short(self):
        r = requests.post(f"{API}/import/text", json={"text": "court"}, headers=H, timeout=20)
        assert r.status_code == 422

    def test_import_text(self):
        text = ("TEST_Crêpes faciles pour 4 personnes. Ingrédients : 250 g de farine, 4 oeufs, 50 cl de lait, "
                "1 pincée de sel, 50 g de beurre fondu. Préparation : Mélanger farine et sel. Ajouter les oeufs "
                "puis le lait petit à petit. Incorporer le beurre. Laisser reposer 1h. Cuire à la poêle.")
        r = requests.post(f"{API}/import/text", json={"text": text}, headers=H, timeout=AI_TIMEOUT)
        assert r.status_code == 200, r.text
        d = r.json()
        CREATED.append(d["recipe_id"])
        assert d["source_type"] == "text"
        assert len(d["ingredients"]) >= 4 and len(d["steps"]) >= 3
        assert any("farine" in i["name"].lower() for i in d["ingredients"])
        assert d["servings"] == 4

    def test_import_text_not_recipe(self):
        r = requests.post(f"{API}/import/text", headers=H, timeout=AI_TIMEOUT,
                          json={"text": "La météo de demain sera ensoleillée sur toute la Bretagne avec 20 degrés."})
        assert r.status_code == 422, r.text

    def test_import_url_marmiton(self):
        r = requests.post(f"{API}/import/url", headers=H, timeout=AI_TIMEOUT,
                          json={"url": "https://www.marmiton.org/recettes/recette_pate-a-crepes_12372.aspx"})
        assert r.status_code == 200, r.text
        d = r.json()
        CREATED.append(d["recipe_id"])
        assert d["source_type"] == "url" and d["image_url"], d
        assert len(d["ingredients"]) > 0 and len(d["steps"]) > 0

    def test_import_url_invalid(self):
        r = requests.post(f"{API}/import/url", json={"url": "http://nonexistent-domain-zz123.invalid"},
                          headers=H, timeout=60)
        assert r.status_code == 422
        assert "lien" in r.json()["detail"].lower()

    def test_import_image(self):
        img = Image.new("RGB", (900, 700), "white")
        dr = ImageDraw.Draw(img)
        try:
            font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
        except Exception:
            font = ImageFont.load_default()
        lines = ["Salade de tomates (2 personnes)", "", "Ingredients:", "- 4 tomates", "- 1 oignon rouge",
                 "- 2 c. a soupe d'huile d'olive", "- sel, poivre", "", "Preparation:",
                 "1. Couper les tomates en rondelles.", "2. Emincer l'oignon.", "3. Arroser d'huile et assaisonner."]
        for i, ln in enumerate(lines):
            dr.text((40, 30 + i * 52), ln, fill="black", font=font)
        dr.rectangle([5, 5, 895, 695], outline="darkgreen", width=6)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        r = requests.post(f"{API}/import/image", headers=H, timeout=AI_TIMEOUT,
                          files={"image": ("recipe.png", buf.getvalue(), "image/png")})
        assert r.status_code == 200, r.text
        d = r.json()
        CREATED.append(d["recipe_id"])
        assert d["source_type"] == "photo"
        assert any("tomate" in i["name"].lower() for i in d["ingredients"])

    def test_import_image_invalid(self):
        r = requests.post(f"{API}/import/image", headers=H, timeout=30,
                          files={"image": ("x.png", b"not an image", "image/png")})
        assert r.status_code == 400


# ---- Recipes CRUD + filters + isolation
class TestRecipes:
    @pytest.fixture(scope="class")
    def rid(self):
        rid = f"rec_TEST_{uuid.uuid4().hex[:8]}"
        _db.recipes.insert_one({"recipe_id": rid, "user_id": "user_test01", "title": "TEST_Tarte Zorglub",
                                "category": "Dessert", "servings": 4, "favorite": False, "source_type": "text",
                                "ingredients": [{"quantity": 200, "unit": "g", "name": "farine"}],
                                "steps": ["Mélanger."], "created_at": datetime.now(timezone.utc).isoformat()})
        CREATED.append(rid)
        return rid

    def test_list(self, rid):
        r = requests.get(f"{API}/recipes", headers=H, timeout=20)
        assert r.status_code == 200
        assert any(x["recipe_id"] == rid for x in r.json())

    def test_search_q(self, rid):
        d = requests.get(f"{API}/recipes", params={"q": "zorglub"}, headers=H, timeout=20).json()
        assert [x["recipe_id"] for x in d] == [rid]

    def test_category_filter(self, rid):
        d = requests.get(f"{API}/recipes", params={"category": "Dessert"}, headers=H, timeout=20).json()
        assert all(x["category"] == "Dessert" for x in d) and any(x["recipe_id"] == rid for x in d)

    def test_patch_favorite_and_filter(self, rid):
        r = requests.patch(f"{API}/recipes/{rid}", json={"favorite": True}, headers=H, timeout=20)
        assert r.status_code == 200 and r.json()["favorite"] is True
        d = requests.get(f"{API}/recipes", params={"favorite": "true"}, headers=H, timeout=20).json()
        assert all(x["favorite"] for x in d) and any(x["recipe_id"] == rid for x in d)

    def test_patch_category(self, rid):
        r = requests.patch(f"{API}/recipes/{rid}", json={"category": "Plat"}, headers=H, timeout=20)
        assert r.status_code == 200
        g = requests.get(f"{API}/recipes/{rid}", headers=H, timeout=20).json()
        assert g["category"] == "Plat"

    def test_patch_bad_category(self, rid):
        r = requests.patch(f"{API}/recipes/{rid}", json={"category": "Zzz"}, headers=H, timeout=20)
        assert r.status_code == 400

    def test_other_user_404(self, rid, other_user):
        _, tok = other_user
        oh = {"Authorization": f"Bearer {tok}"}
        assert requests.get(f"{API}/recipes/{rid}", headers=oh, timeout=20).status_code == 404
        assert requests.patch(f"{API}/recipes/{rid}", json={"favorite": False}, headers=oh, timeout=20).status_code == 404
        assert requests.delete(f"{API}/recipes/{rid}", headers=oh, timeout=20).status_code == 404
        assert all(x["recipe_id"] != rid for x in requests.get(f"{API}/recipes", headers=oh, timeout=20).json())

    def test_delete(self, rid):
        assert requests.delete(f"{API}/recipes/{rid}", headers=H, timeout=20).status_code == 200
        assert requests.get(f"{API}/recipes/{rid}", headers=H, timeout=20).status_code == 404

    def test_list_requires_auth(self):
        assert requests.get(f"{API}/recipes", timeout=20).status_code == 401
