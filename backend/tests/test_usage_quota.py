# Usage counter (/api/usage) + AI import increment tests (subscription quota feature)
import os
import pytest
import requests
from dotenv import dotenv_values

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
BASE_URL = BASE_URL.strip('"').rstrip("/")
TOKEN = "test_session_token_123"
H = {"Authorization": f"Bearer {TOKEN}"}

RECIPE_TEXT = (
    "TEST_Crêpes faciles pour 4 personnes. Ingrédients : 250 g de farine, 4 oeufs, 50 cl de lait, "
    "1 pincée de sel, 50 g de beurre fondu. Étapes : 1. Mélanger la farine et le sel. 2. Ajouter les oeufs "
    "puis le lait petit à petit. 3. Ajouter le beurre fondu. 4. Laisser reposer 1 heure. 5. Cuire à la poêle."
)


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    for rid in ids:
        requests.delete(f"{BASE_URL}/api/recipes/{rid}", headers=H, timeout=30)


# --- /api/usage auth & shape
def test_usage_requires_auth():
    r = requests.get(f"{BASE_URL}/api/usage", timeout=30)
    assert r.status_code == 401


def test_usage_bad_token():
    r = requests.get(f"{BASE_URL}/api/usage", headers={"Authorization": "Bearer nope_xyz"}, timeout=30)
    assert r.status_code == 401


def test_usage_shape():
    r = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert set(data.keys()) == {"ai_imports"}
    assert isinstance(data["ai_imports"], int)


# --- increment after AI text import
def test_text_import_increments_usage(created):
    before = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    r = requests.post(f"{BASE_URL}/api/import/text", headers=H, json={"text": RECIPE_TEXT}, timeout=120)
    assert r.status_code == 200, r.text
    rec = r.json()
    created.append(rec["recipe_id"])
    assert rec["source_type"] == "text"
    assert len(rec["ingredients"]) >= 3
    after = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    assert after == before + 1


# --- failed import (too short) must not increment
def test_failed_import_no_increment():
    before = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    r = requests.post(f"{BASE_URL}/api/import/text", headers=H, json={"text": "trop court"}, timeout=30)
    assert r.status_code == 422
    after = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    assert after == before


# --- manual create must not increment
def test_manual_create_no_increment(created):
    before = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    r = requests.post(f"{BASE_URL}/api/recipes", headers=H, json={
        "title": "TEST_Manuelle", "ingredients": [{"name": "sel", "quantity": "1", "unit": "pincée"}],
        "steps": ["Saler"], "servings": 2, "category": "Plat"}, timeout=30)
    assert r.status_code in (200, 201), r.text
    created.append(r.json()["recipe_id"])
    after = requests.get(f"{BASE_URL}/api/usage", headers=H, timeout=30).json()["ai_imports"]
    assert after == before


# --- no subscription endpoints on backend (client-side gating per playbook)
def test_no_subscription_endpoint():
    for p in ("/api/subscription", "/api/webhooks/revenuecat", "/api/revenuecat/webhook"):
        r = requests.get(f"{BASE_URL}{p}", headers=H, timeout=30)
        assert r.status_code in (404, 405)
