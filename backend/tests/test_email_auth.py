# Email/password auth + Clerk phone exchange tests (iteration 16)
import os
import uuid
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


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    db = _db()
    for uid in ids:
        db.users.delete_one({"user_id": uid})
        db.user_sessions.delete_many({"user_id": uid})


@pytest.fixture(scope="module")
def email():
    return f"TEST_pw_{uuid.uuid4().hex[:8]}@Example.com"


# Register
class TestRegister:
    def test_register_success(self, created, email):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_User", "email": email, "password": "motdepasse1"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["session_token"]
        assert d["user"]["email"] == email.lower()
        assert "password_hash" not in d["user"] and "_id" not in d["user"]
        assert d["user"]["auth_provider"] == "password"
        created.append(d["user"]["user_id"])
        pytest.token = d["session_token"]

    def test_register_duplicate_409(self, email):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "X", "email": email.upper(), "password": "motdepasse1"})
        assert r.status_code == 409
        assert "existe déjà" in r.json()["detail"]

    def test_register_invalid_email_400(self):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "X", "email": "notanemail", "password": "motdepasse1"})
        assert r.status_code == 400

    def test_register_short_password_422(self):
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "X", "email": f"TEST_{uuid.uuid4().hex[:6]}@ex.com", "password": "short"})
        assert r.status_code == 422


# Me + isolation
class TestMe:
    def test_me_no_hash(self, email):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {pytest.token}"})
        assert r.status_code == 200
        assert r.json()["email"] == email.lower()
        assert "password_hash" not in r.text

    def test_new_user_zero_recipes(self):
        r = requests.get(f"{BASE_URL}/api/recipes", headers={"Authorization": f"Bearer {pytest.token}"})
        assert r.status_code == 200
        d = r.json()
        items = d if isinstance(d, list) else d.get("recipes", d.get("items", []))
        assert len(items) == 0


# Login
class TestLogin:
    def test_login_success(self, email):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email.upper(), "password": "motdepasse1"})
        assert r.status_code == 200
        d = r.json()
        assert d["session_token"] and "password_hash" not in d["user"]
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {d['session_token']}"})
        assert me.status_code == 200 and "password_hash" not in me.text

    def test_login_wrong_password(self, email):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "wrongpass1"})
        assert r.status_code == 401
        assert r.json()["detail"] == "E-mail ou mot de passe incorrect."

    def test_login_unknown_email(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": "TEST_nobody_x@ex.com", "password": "whatever1"})
        assert r.status_code == 401
        assert r.json()["detail"] == "E-mail ou mot de passe incorrect."

    def test_login_google_user(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": "test.user@example.com", "password": "whatever1"})
        assert r.status_code == 401
        assert r.json()["detail"] == "Ce compte utilise la connexion Google ou téléphone."

    def test_google_session_still_works(self):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {GOOGLE_TOKEN}"})
        assert r.status_code == 200 and r.json()["user_id"] == "user_test01"


# Clerk phone exchange
class TestClerk:
    def test_clerk_invalid_bearer_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/clerk", headers={"Authorization": "Bearer invalid.jwt.token"})
        assert r.status_code == 401

    def test_clerk_no_bearer_401(self):
        r = requests.post(f"{BASE_URL}/api/auth/clerk")
        assert r.status_code == 401

    def test_clerk_config_enabled(self):
        r = requests.get(f"{BASE_URL}/api/clerk/config")
        assert r.status_code == 200
        assert r.json().get("enabled") is True
