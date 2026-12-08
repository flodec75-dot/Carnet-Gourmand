# Tests for POST /api/recipes (manual recipe creation feature)
import os

import pytest
import requests
from dotenv import dotenv_values

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
H = {"Authorization": "Bearer test_session_token_123"}

CREATED = []


def post(body, headers=H):
    r = requests.post(f"{API}/recipes", json=body, headers=headers, timeout=30)
    if r.status_code == 200:
        CREATED.append(r.json()["recipe_id"])
    return r


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for rid in CREATED:
        requests.delete(f"{API}/recipes/{rid}", headers=H, timeout=30)


class TestCreateRecipe:
    # Full create -> GET persistence, trimming, blank rows dropped
    def test_full_create_persists(self):
        body = {"title": "  TEST_Manual Tarte  ", "description": "Ma tarte", "category": "Dessert",
                "servings": 6, "prep_time": 20, "cook_time": 35,
                "ingredients": [{"quantity": 250, "unit": " g ", "name": " farine "},
                                {"quantity": None, "unit": "", "name": "   "},
                                {"quantity": 0.5, "unit": "", "name": "sel"}],
                "steps": [" Mélanger ", "", "   ", "Cuire"]}
        r = post(body)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["source_type"] == "manual"
        assert d["user_id"] == "user_test01"
        assert d["recipe_id"].startswith("rec_")
        g = requests.get(f"{API}/recipes/{d['recipe_id']}", headers=H, timeout=30)
        assert g.status_code == 200
        g = g.json()
        assert g["title"] == "TEST_Manual Tarte"
        assert g["description"] == "Ma tarte"
        assert g["category"] == "Dessert"
        assert (g["servings"], g["prep_time"], g["cook_time"]) == (6, 20, 35)
        assert g["ingredients"] == [{"quantity": 250, "unit": "g", "name": "farine"},
                                    {"quantity": 0.5, "unit": "", "name": "sel"}]
        assert g["steps"] == ["Mélanger", "Cuire"]
        assert g["source_type"] == "manual"
        assert g["favorite"] is False
        assert "_id" not in g

    # Minimal: only title
    def test_minimal_title_only(self):
        r = post({"title": "TEST_Minimal"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["title"] == "TEST_Minimal"
        assert d["ingredients"] == [] and d["steps"] == []
        assert d["servings"] == 4
        assert d["category"] in ("Autre", "Plat")

    # Appears in list
    def test_appears_in_list(self):
        r = post({"title": "TEST_InList", "category": "Entrée"})
        rid = r.json()["recipe_id"]
        lst = requests.get(f"{API}/recipes", headers=H, timeout=30).json()
        assert any(x["recipe_id"] == rid for x in lst)
        assert lst[0]["recipe_id"] == rid  # newest first
        flt = requests.get(f"{API}/recipes", headers=H, params={"category": "Entrée"}, timeout=30).json()
        assert any(x["recipe_id"] == rid for x in flt)

    @pytest.mark.parametrize("title", ["   ", ""])
    def test_blank_title_rejected(self, title):
        r = post({"title": title, "steps": ["x"]})
        assert r.status_code in (400, 422), r.text
        print(f"blank title {title!r} -> {r.status_code}")

    def test_blank_title_whitespace_is_400(self):
        r = post({"title": "   "})
        assert r.status_code == 400
        assert "titre" in r.json()["detail"].lower()

    def test_missing_title_400(self):
        r = post({"description": "no title"})
        assert r.status_code == 400

    def test_null_title_400(self):
        r = post({"title": None})
        assert r.status_code == 400

    def test_unknown_category_400(self):
        r = post({"title": "TEST_BadCat", "category": "Pizza"})
        assert r.status_code == 400

    @pytest.mark.parametrize("servings", [0, 101, -1])
    def test_servings_out_of_range(self, servings):
        r = post({"title": "TEST_Serv", "servings": servings})
        assert r.status_code == 422

    @pytest.mark.parametrize("servings", [1, 100])
    def test_servings_bounds_ok(self, servings):
        r = post({"title": "TEST_ServOk", "servings": servings})
        assert r.status_code == 200 and r.json()["servings"] == servings

    def test_negative_time_422(self):
        r = post({"title": "TEST_Time", "prep_time": -5})
        assert r.status_code == 422

    def test_no_auth_401(self):
        r = requests.post(f"{API}/recipes", json={"title": "TEST_NoAuth"}, timeout=30)
        assert r.status_code == 401

    def test_bad_token_401(self):
        r = requests.post(f"{API}/recipes", json={"title": "TEST_NoAuth"},
                          headers={"Authorization": "Bearer nope_xyz"}, timeout=30)
        assert r.status_code == 401

    # Client cannot inject recipe_id/user_id/source_type
    def test_extra_fields_ignored(self):
        r = post({"title": "TEST_Inject", "user_id": "hacker", "recipe_id": "rec_hack", "source_type": "url"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["user_id"] == "user_test01" and d["recipe_id"] != "rec_hack" and d["source_type"] == "manual"

    # Created manual recipe can be PATCHed then DELETEd
    def test_patch_then_delete(self):
        rid = post({"title": "TEST_ToEdit"}).json()["recipe_id"]
        p = requests.patch(f"{API}/recipes/{rid}", json={"category": "Boisson", "title": "TEST_Edited"}, headers=H, timeout=30)
        assert p.status_code == 200 and p.json()["category"] == "Boisson" and p.json()["title"] == "TEST_Edited"
        d = requests.delete(f"{API}/recipes/{rid}", headers=H, timeout=30)
        assert d.status_code == 200
        assert requests.get(f"{API}/recipes/{rid}", headers=H, timeout=30).status_code == 404
