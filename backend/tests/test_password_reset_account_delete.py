# Iteration 19: forgot/reset password (email code) + account deletion tests
import os
import uuid
import hashlib
from datetime import datetime, timezone, timedelta
import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
GOOGLE_TOKEN = "test_session_token_123"


def _db():
    env = {}
    for line in open("/app/backend/.env"):
        if "=" in line:
            k, v = line.strip().split("=", 1)
            env[k] = v.strip('"')
    return MongoClient(env["MONGO_URL"])[env["DB_NAME"]]


DB = _db()


def _hash(email, code):
    return hashlib.sha256(f"{email}:{code}".encode()).hexdigest()


def _set_code(email, code, attempts=0, expires_in=timedelta(minutes=15)):
    now = datetime.now(timezone.utc)
    DB.password_resets.update_one(
        {"email": email},
        {"$set": {"email": email, "code_hash": _hash(email, code), "attempts": attempts,
                  "created_at": now - timedelta(minutes=2), "expires_at": now + expires_in}},
        upsert=True)


@pytest.fixture(scope="module")
def pw_user():
    email = f"test_reset_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_reset", "email": email, "password": "oldpassword1"})
    assert r.status_code == 200, r.text
    d = r.json()
    yield {"email": email, "token": d["session_token"], "user_id": d["user"]["user_id"]}
    DB.users.delete_one({"user_id": d["user"]["user_id"]})
    DB.user_sessions.delete_many({"user_id": d["user"]["user_id"]})
    DB.password_resets.delete_many({"email": email})


# --- Forgot ---
class TestForgot:
    def test_forgot_existing_sends(self, pw_user):
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"email": pw_user["email"].upper()}, timeout=60)
        assert r.status_code == 200, r.text
        assert r.json() == {"ok": True}
        doc = DB.password_resets.find_one({"email": pw_user["email"]})
        assert doc and doc["attempts"] == 0 and len(doc["code_hash"]) == 64
        exp = doc["expires_at"].replace(tzinfo=timezone.utc) - doc["created_at"].replace(tzinfo=timezone.utc)
        assert abs(exp.total_seconds() - 900) < 5

    def test_forgot_second_within_60s_429(self, pw_user):
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"email": pw_user["email"]}, timeout=60)
        assert r.status_code == 429
        assert "Patientez" in r.json()["detail"]

    def test_forgot_unknown_email_ok(self):
        e = f"test_nobody_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"email": e}, timeout=60)
        assert r.status_code == 200 and r.json() == {"ok": True}
        assert DB.password_resets.find_one({"email": e}) is None

    def test_forgot_ignores_extra_fields(self):
        e = f"test_nobody_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{BASE_URL}/api/auth/forgot", json={"email": e, "to": "x@x.com", "html": "<b>x</b>", "subject": "s"})
        assert r.status_code == 200


# --- Reset ---
class TestReset:
    def test_wrong_code_increments(self, pw_user):
        _set_code(pw_user["email"], "123456")
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "000000", "password": "newpassword1"})
        assert r.status_code == 400 and r.json()["detail"] == "Code incorrect ou expiré."
        assert DB.password_resets.find_one({"email": pw_user["email"]})["attempts"] == 1

    def test_lockout_after_5(self, pw_user):
        _set_code(pw_user["email"], "123456")
        for _ in range(5):
            requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "000000", "password": "newpassword1"})
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "123456", "password": "newpassword1"})
        assert r.status_code == 400

    def test_expired_code(self, pw_user):
        _set_code(pw_user["email"], "123456", expires_in=timedelta(minutes=-1))
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "123456", "password": "newpassword1"})
        assert r.status_code == 400

    def test_short_password_422(self, pw_user):
        _set_code(pw_user["email"], "123456")
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "123456", "password": "short"})
        assert r.status_code == 422

    def test_correct_code_resets(self, pw_user):
        _set_code(pw_user["email"], "654321")
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "654321", "password": "newpassword1"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["session_token"].startswith("sess_") and d["user"]["email"] == pw_user["email"]
        assert "password_hash" not in d["user"]
        # old session revoked
        assert requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {pw_user['token']}"}).status_code == 401
        assert requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {d['session_token']}"}).status_code == 200
        assert DB.password_resets.find_one({"email": pw_user["email"]}) is None
        assert requests.post(f"{BASE_URL}/api/auth/login", json={"email": pw_user["email"], "password": "oldpassword1"}).status_code == 401
        lr = requests.post(f"{BASE_URL}/api/auth/login", json={"email": pw_user["email"], "password": "newpassword1"})
        assert lr.status_code == 200
        pw_user["token"] = lr.json()["session_token"]

    def test_code_reuse_fails(self, pw_user):
        r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": pw_user["email"], "code": "654321", "password": "another12"})
        assert r.status_code == 400

    def test_google_user_sets_password(self):
        uid = f"user_testg_{uuid.uuid4().hex[:8]}"
        email = f"test_g_{uuid.uuid4().hex[:8]}@example.com"
        DB.users.insert_one({"user_id": uid, "email": email, "name": "TEST_google", "auth_provider": "google"})
        try:
            assert requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "whatever12"}).status_code == 401
            _set_code(email, "111222")
            r = requests.post(f"{BASE_URL}/api/auth/reset", json={"email": email, "code": "111222", "password": "googlepw12"})
            assert r.status_code == 200, r.text
            assert requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "googlepw12"}).status_code == 200
        finally:
            DB.users.delete_one({"user_id": uid})
            DB.user_sessions.delete_many({"user_id": uid})
            DB.password_resets.delete_many({"email": email})


# --- Account deletion ---
class TestDeleteAccount:
    def test_no_auth_401(self):
        assert requests.delete(f"{BASE_URL}/api/auth/account").status_code == 401

    def test_bad_token_401(self):
        assert requests.delete(f"{BASE_URL}/api/auth/account", headers={"Authorization": "Bearer nope_xyz"}).status_code == 401

    def test_delete_removes_everything(self):
        email = f"test_del_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_del", "email": email, "password": "deletepw12"})
        assert r.status_code == 200
        tok, uid = r.json()["session_token"], r.json()["user"]["user_id"]
        other_counts = {c: DB[c].count_documents({"user_id": "user_test01"}) for c in ("recipes", "shopping", "meal_plan")}
        other_files = DB.files.count_documents({"owner_id": "user_test01", "is_deleted": False})
        DB.recipes.insert_one({"recipe_id": f"TEST_r_{uid}", "user_id": uid, "title": "TEST_recipe"})
        DB.shopping.insert_one({"item_id": f"TEST_s_{uid}", "user_id": uid, "name": "TEST_item"})
        DB.meal_plan.insert_one({"entry_id": f"TEST_m_{uid}", "user_id": uid, "date": "2026-12-20"})
        DB.files.insert_one({"storage_path": f"TEST/{uid}.png", "owner_id": uid, "is_deleted": False})
        _set_code(email, "999999")
        try:
            r = requests.delete(f"{BASE_URL}/api/auth/account", headers={"Authorization": f"Bearer {tok}"})
            assert r.status_code == 200 and r.json() == {"ok": True}
            assert DB.users.find_one({"user_id": uid}) is None
            for c in ("recipes", "shopping", "meal_plan", "user_sessions"):
                assert DB[c].count_documents({"user_id": uid}) == 0, c
            assert DB.files.find_one({"owner_id": uid})["is_deleted"] is True
            assert DB.password_resets.find_one({"email": email}) is None
            assert requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401
            for c, n in other_counts.items():
                assert DB[c].count_documents({"user_id": "user_test01"}) == n
            assert DB.files.count_documents({"owner_id": "user_test01", "is_deleted": False}) == other_files
            assert requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {GOOGLE_TOKEN}"}).status_code == 200
            # email reusable after deletion
            r2 = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_del2", "email": email, "password": "deletepw12"})
            assert r2.status_code == 200
            DB.users.delete_one({"user_id": r2.json()["user"]["user_id"]})
            DB.user_sessions.delete_many({"user_id": r2.json()["user"]["user_id"]})
        finally:
            DB.files.delete_one({"storage_path": f"TEST/{uid}.png", "owner_id": uid})
            DB.users.delete_one({"user_id": uid})
            for c in ("recipes", "shopping", "meal_plan", "user_sessions"):
                DB[c].delete_many({"user_id": uid})
