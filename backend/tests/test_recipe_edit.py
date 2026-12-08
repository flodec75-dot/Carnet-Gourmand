# Tests for PATCH /api/recipes/{id} (edit recipe feature)
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
H = {"Authorization": "Bearer test_session_token_123"}

_env = dotenv_values("/app/backend/.env")
_db = MongoClient(_env["MONGO_URL"])[_env["DB_NAME"]]


@pytest.fixture(scope="module")
def recipe():
    """Insert a TEST_ recipe owned by user_test01, delete afterwards by id."""
    rid = f"TEST_rec_{uuid.uuid4().hex[:8]}"
    _db.recipes.insert_one({
        "recipe_id": rid, "user_id": "user_test01", "title": "TEST_Orig", "description": "d",
        "source_type": "text", "servings": 4, "prep_time": 10, "cook_time": 20, "category": "Autre",
        "ingredients": [{"quantity": 200, "unit": "g", "name": "farine"}], "steps": ["s1", "s2"],
        "favorite": False, "created_at": datetime.now(timezone.utc).isoformat(),
    })
    yield rid
    _db.recipes.delete_one({"recipe_id": rid})


@pytest.fixture(scope="module")
def other_token():
    uid = f"TEST_user_{uuid.uuid4().hex[:8]}"
    tok = f"test_session_edit_{uuid.uuid4().hex[:8]}"
    _db.users.insert_one({"user_id": uid, "email": f"test.user.{uid}@example.com", "name": "TEST Other"})
    _db.user_sessions.insert_one({"session_token": tok, "user_id": uid,
                                  "expires_at": datetime.now(timezone.utc) + timedelta(days=1)})
    yield tok
    _db.users.delete_one({"user_id": uid})
    _db.user_sessions.delete_one({"session_token": tok})


def patch(rid, body, headers=H):
    return requests.patch(f"{API}/recipes/{rid}", json=body, headers=headers, timeout=30)


def get(rid):
    return requests.get(f"{API}/recipes/{rid}", headers=H, timeout=30).json()


class TestRecipeEdit:
    def test_full_edit_persists(self, recipe):
        body = {"title": "  TEST_New  ", "description": "nd", "servings": 2, "prep_time": 5, "cook_time": 15,
                "ingredients": [{"quantity": 1.5, "unit": " kg ", "name": " sucre "}, {"quantity": 0.5, "unit": "", "name": "sel"}],
                "steps": ["  un ", "deux"], "category": "Dessert", "favorite": True}
        r = patch(recipe, body)
        assert r.status_code == 200, r.text
        d = get(recipe)
        assert d["title"] == "TEST_New" and d["description"] == "nd" and d["servings"] == 2
        assert d["prep_time"] == 5 and d["cook_time"] == 15 and d["category"] == "Dessert" and d["favorite"] is True
        assert d["ingredients"] == [{"quantity": 1.5, "unit": "kg", "name": "sucre"}, {"quantity": 0.5, "unit": "", "name": "sel"}]
        assert d["steps"] == ["un", "deux"]
        assert "_id" not in d

    def test_null_clears_times(self, recipe):
        r = patch(recipe, {"prep_time": None, "cook_time": None})
        assert r.status_code == 200
        d = get(recipe)
        assert d["prep_time"] is None and d["cook_time"] is None and d["title"] == "TEST_New"

    def test_partial_keeps_other_fields(self, recipe):
        r = patch(recipe, {"description": "only"})
        assert r.status_code == 200
        d = get(recipe)
        assert d["description"] == "only" and d["servings"] == 2 and d["steps"] == ["un", "deux"]

    def test_blank_title_400(self, recipe):
        r = patch(recipe, {"title": "   "})
        assert r.status_code == 400
        assert get(recipe)["title"] == "TEST_New"

    def test_empty_title_rejected(self, recipe):
        r = patch(recipe, {"title": ""})
        assert r.status_code in (400, 422)

    def test_blank_ingredients_and_steps_dropped(self, recipe):
        r = patch(recipe, {"ingredients": [{"quantity": 1, "unit": "", "name": "  "}, {"quantity": None, "unit": "", "name": "oeuf"}],
                           "steps": ["", "   ", "x"]})
        assert r.status_code == 200
        d = get(recipe)
        assert d["ingredients"] == [{"quantity": None, "unit": "", "name": "oeuf"}]
        assert d["steps"] == ["x"]

    @pytest.mark.parametrize("val", [0, 101, -1])
    def test_servings_bounds(self, recipe, val):
        assert patch(recipe, {"servings": val}).status_code == 422

    @pytest.mark.parametrize("val", [1, 100])
    def test_servings_edges_ok(self, recipe, val):
        assert patch(recipe, {"servings": val}).status_code == 200
        assert get(recipe)["servings"] == val

    def test_bad_category_400(self, recipe):
        assert patch(recipe, {"category": "Nope"}).status_code == 400

    def test_other_user_404(self, recipe, other_token):
        r = patch(recipe, {"title": "hack"}, headers={"Authorization": f"Bearer {other_token}"})
        assert r.status_code == 404
        assert get(recipe)["title"] == "TEST_New"

    def test_unknown_recipe_404(self):
        assert patch("nope_does_not_exist", {"title": "x"}).status_code == 404

    def test_no_auth_401(self, recipe):
        assert patch(recipe, {"title": "x"}, headers={}).status_code == 401
