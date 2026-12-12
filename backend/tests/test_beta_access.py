# Beta-tester Pro access: /api/usage beta fields + /api/beta/redeem (code, rate limit, expiry)
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
BASE_URL = BASE_URL.strip('"').rstrip("/")
_benv = dotenv_values("/app/backend/.env")
DB = MongoClient(_benv["MONGO_URL"].strip('"'))[_benv["DB_NAME"].strip('"')]
BETA_CODE = "GOURMAND-143B63"


def _register():
    email = f"TEST_beta_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_Beta", "email": email, "password": "motdepasse1"}, timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    return {"H": {"Authorization": f"Bearer {d['session_token']}"}, "uid": d["user"]["user_id"]}


@pytest.fixture
def user():
    u = _register()
    yield u
    requests.delete(f"{BASE_URL}/api/auth/account", headers=u["H"], timeout=30)


def _usage(u):
    r = requests.get(f"{BASE_URL}/api/usage", headers=u["H"], timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


# --- auth
def test_redeem_requires_auth():
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": BETA_CODE}, timeout=30)
    assert r.status_code == 401


def test_usage_shape_fresh_user(user):
    d = _usage(user)
    assert d == {"ai_imports": 0, "beta": False, "beta_until": None}


def test_wrong_code_400(user):
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": "WRONG-CODE"}, headers=user["H"], timeout=30)
    assert r.status_code == 400
    assert r.json()["detail"] == "Code bêta invalide."
    assert _usage(user)["beta"] is False


def test_empty_code_422(user):
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": ""}, headers=user["H"], timeout=30)
    assert r.status_code == 422


# --- correct code, case-insensitive + whitespace, 90 days
@pytest.mark.parametrize("code", [BETA_CODE, BETA_CODE.lower(), "  gourmand-143b63  "])
def test_correct_code_grants_90_days(user, code):
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": code}, headers=user["H"], timeout=30)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["beta"] is True
    until = datetime.fromisoformat(d["beta_until"])
    delta = until - datetime.now(timezone.utc)
    assert timedelta(days=89, hours=23) < delta <= timedelta(days=90)
    u = _usage(user)
    assert u["beta"] is True and u["beta_until"] == d["beta_until"]


# --- rate limit: 10 wrong -> 429 (even for correct code)
def test_ten_wrong_then_429(user):
    for i in range(10):
        r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": f"BAD{i}"}, headers=user["H"], timeout=30)
        assert r.status_code == 400, (i, r.text)
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": "BAD"}, headers=user["H"], timeout=30)
    assert r.status_code == 429
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": BETA_CODE}, headers=user["H"], timeout=30)
    assert r.status_code == 429
    assert _usage(user)["beta"] is False


def test_success_resets_tries(user):
    for i in range(5):
        requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": f"BAD{i}"}, headers=user["H"], timeout=30)
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": BETA_CODE}, headers=user["H"], timeout=30)
    assert r.status_code == 200
    assert DB.users.find_one({"user_id": user["uid"]})["beta_tries"] == 0


# --- expiry
def test_expired_beta_is_false(user):
    r = requests.post(f"{BASE_URL}/api/beta/redeem", json={"code": BETA_CODE}, headers=user["H"], timeout=30)
    assert r.status_code == 200
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": past}})
    assert _usage(user) == {"ai_imports": 0, "beta": False, "beta_until": None}


# --- robustness: beta_until stored as a Mongo Date (e.g. manually edited by the owner) must not 500
def test_beta_until_as_date_type_no_500(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": datetime.now(timezone.utc) + timedelta(days=5)}})
    r = requests.get(f"{BASE_URL}/api/usage", headers=user["H"], timeout=30)
    assert r.status_code == 200, r.status_code


def test_beta_until_naive_iso_no_500(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": "2030-01-01T00:00:00"}})
    r = requests.get(f"{BASE_URL}/api/usage", headers=user["H"], timeout=30)
    assert r.status_code == 200, r.status_code


# --- iteration 21: robustness of beta_until parsing + lockout window
def test_beta_until_garbage_string_is_false(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": "not-a-date"}})
    assert _usage(user) == {"ai_imports": 0, "beta": False, "beta_until": None}


def test_beta_until_naive_past_is_false(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": "2020-01-01T00:00:00"}})
    d = _usage(user)
    assert d["beta"] is False and d["beta_until"] is None


def test_beta_until_date_type_value_true(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": datetime.now(timezone.utc) + timedelta(days=5)}})
    d = _usage(user)
    assert d["beta"] is True
    assert datetime.fromisoformat(d["beta_until"]) > datetime.now(timezone.utc)


def test_beta_until_naive_iso_future_true(user):
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_until": "2030-01-01T00:00:00"}})
    d = _usage(user)
    assert d["beta"] is True and d["beta_until"].startswith("2030-01-01T00:00:00")


def test_lock_message_then_expired_window_allows_correct_code(user):
    for _ in range(10):
        requests.post(f"{BASE_URL}/api/beta/redeem", headers=user["H"], json={"code": "WRONG"}, timeout=30)
    r = requests.post(f"{BASE_URL}/api/beta/redeem", headers=user["H"], json={"code": BETA_CODE}, timeout=30)
    assert r.status_code == 429 and "Réessayez dans une heure" in r.json()["detail"]
    old = (datetime.now(timezone.utc) - timedelta(hours=1, minutes=5)).isoformat()
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_tries_at": old}})
    r = requests.post(f"{BASE_URL}/api/beta/redeem", headers=user["H"], json={"code": BETA_CODE}, timeout=30)
    assert r.status_code == 200, r.text
    assert _usage(user)["beta"] is True


def test_expired_window_single_wrong_try_relocks(user):
    # Documents behaviour: counter is not reset when the window expires
    DB.users.update_one({"user_id": user["uid"]}, {"$set": {"beta_tries": 10, "beta_tries_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()}})
    r1 = requests.post(f"{BASE_URL}/api/beta/redeem", headers=user["H"], json={"code": "WRONG"}, timeout=30)
    r2 = requests.post(f"{BASE_URL}/api/beta/redeem", headers=user["H"], json={"code": "WRONG"}, timeout=30)
    print("after window expiry:", r1.status_code, r2.status_code)
    assert r1.status_code == 400
