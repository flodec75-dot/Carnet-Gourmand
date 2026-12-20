# Tests for the native Google hand-off: GET /api/auth/return, POST /api/auth/handoff, POST /api/auth/handoff/claim
# plus auth regressions (/api/auth/session, /me, email register/login).
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient


def _base():
    url = os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    if not url:
        for line in open("/app/frontend/.env"):
            if line.startswith("EXPO_PUBLIC_BACKEND_URL=") or line.startswith("EXPO_BACKEND_URL="):
                url = line.split("=", 1)[1].strip().strip('"')
                break
    return url.rstrip("/")


BASE_URL = _base()
TOKEN = "test_session_token_123"
CREATED_NONCES = []


def _mongo():
    env = {}
    for line in open("/app/backend/.env"):
        if line.startswith(("MONGO_URL=", "DB_NAME=")):
            k, v = line.strip().split("=", 1)
            env[k] = v.strip('"')
    return MongoClient(env["MONGO_URL"])[env["DB_NAME"]]


def new_nonce():
    n = secrets.token_hex(24)
    CREATED_NONCES.append(n)
    return n


@pytest.fixture(scope="module")
def db():
    d = _mongo()
    yield d
    d.auth_handoffs.delete_many({"nonce": {"$in": CREATED_NONCES}})


@pytest.fixture
def s():
    return requests.Session()


# ---- GET /api/auth/return
class TestReturnPage:
    def _app_value(self, html):
        start = html.index("app=") + 4
        return html[start:html.index(";", start)]

    def test_valid_expo_link_embedded(self, s):
        r = s.get(f"{BASE_URL}/api/auth/return", params={"nonce": "a" * 48, "app": "exp://u.expo.dev/abc/--/"})
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/html")
        assert self._app_value(r.text) == '"exp://u.expo.dev/abc/--/"'
        assert "Connexion en cours" in r.text

    def test_custom_scheme_embedded(self, s):
        r = s.get(f"{BASE_URL}/api/auth/return", params={"app": "carnetgourmand://"})
        assert self._app_value(r.text) == '"carnetgourmand://"'

    @pytest.mark.parametrize("bad", [
        "javascript:alert(1)",
        "https://evil.com",
        'exp://x"</script><script>alert(1)</script>',
        "exp://x';alert(1);//",
        "exp://x\u2028alert(1)",
        "EXP://foo",
    ])
    def test_bad_links_rejected(self, s, bad):
        r = s.get(f"{BASE_URL}/api/auth/return", params={"nonce": "a" * 48, "app": bad})
        assert r.status_code == 200
        assert self._app_value(r.text) == '""'
        assert "alert(1)" not in r.text and "evil.com" not in r.text

    def test_no_app_param(self, s):
        r = s.get(f"{BASE_URL}/api/auth/return")
        assert r.status_code == 200
        assert self._app_value(r.text) == '""'


# ---- POST /api/auth/handoff
class TestHandoff:
    @pytest.mark.parametrize("nonce", ["zz" * 24, "abc", "A" * 48, "a" * 65, ""])
    def test_invalid_nonce_400(self, s, nonce):
        r = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": nonce, "session_id": "x"})
        assert r.status_code == 400

    def test_missing_session_id_400(self, s):
        r = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": new_nonce()})
        assert r.status_code == 400

    def test_too_long_session_id_400(self, s):
        r = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": new_nonce(), "session_id": "x" * 501})
        assert r.status_code == 400

    def test_valid_and_first_write_wins(self, s, db):
        n = new_nonce()
        r = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": n, "session_id": "TEST_first"})
        assert r.status_code == 200 and len(r.json()["code"]) == 6
        r2 = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": n, "session_id": "TEST_second"})
        assert r2.status_code == 409 and "code" not in r2.json()
        doc = db.auth_handoffs.find_one({"nonce": n})
        assert doc["session_id"] == "TEST_first"
        exp = doc["expires_at"].replace(tzinfo=timezone.utc)
        assert timedelta(minutes=9) < exp - datetime.now(timezone.utc) <= timedelta(minutes=10, seconds=5)


# ---- POST /api/auth/handoff/claim
class TestClaim:
    def test_unknown_nonce_404(self, s):
        r = s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": new_nonce()})
        assert r.status_code == 404

    def test_invalid_nonce_400(self, s):
        r = s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": "nothex"})
        assert r.status_code == 400

    def test_fake_session_401_and_consumed(self, s, db):
        n = new_nonce()
        parked = s.post(f"{BASE_URL}/api/auth/handoff", json={"nonce": n, "session_id": "TEST_fake_sid"})
        assert parked.status_code == 200
        assert s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": n}).status_code == 400  # no code
        r = s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": n, "code": parked.json()["code"]}, timeout=30)
        assert r.status_code == 401
        assert r.json()["detail"] == "Session Google invalide"
        assert db.auth_handoffs.find_one({"nonce": n}) is None
        r2 = s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": n})
        assert r2.status_code == 404

    def test_expired_404(self, s, db):
        n = new_nonce()
        now = datetime.now(timezone.utc)
        db.auth_handoffs.insert_one({"nonce": n, "session_id": "TEST_expired", "created_at": now - timedelta(minutes=20),
                                     "expires_at": now - timedelta(minutes=1)})
        r = s.post(f"{BASE_URL}/api/auth/handoff/claim", json={"nonce": n})
        assert r.status_code == 404

    def test_indexes(self, db):
        names = {i["name"]: i for i in db.auth_handoffs.list_indexes()}
        assert names["nonce"]["unique"] is True
        assert names["expires_ttl"]["expireAfterSeconds"] == 0


# ---- Regression
class TestAuthRegression:
    def test_session_fake_401(self, s):
        r = s.post(f"{BASE_URL}/api/auth/session", json={"session_id": "TEST_made_up"}, timeout=30)
        assert r.status_code == 401

    def test_session_with_token_value_401(self, s):
        r = s.post(f"{BASE_URL}/api/auth/session", json={"session_id": TOKEN}, timeout=30)
        assert r.status_code == 401

    def test_me_with_bearer(self, s):
        r = s.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {TOKEN}"})
        assert r.status_code == 200
        assert r.json()["user_id"] == "user_test01"
        assert "_id" not in r.json() and "password_hash" not in r.json()

    def test_me_no_token_401(self, s):
        assert s.get(f"{BASE_URL}/api/auth/me").status_code == 401

    def test_email_register_login(self, s, db):
        email = f"test_{uuid.uuid4().hex[:8]}@example.com"
        try:
            r = s.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_hand", "email": email, "password": "motdepasse1"})
            assert r.status_code in (200, 201), r.text
            assert r.json()["session_token"]
            r2 = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "motdepasse1"})
            assert r2.status_code == 200
            tok = r2.json()["session_token"]
            me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
            assert me.status_code == 200 and me.json()["email"] == email
            bad = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": "wrongpass1"})
            assert bad.status_code == 401
        finally:
            u = db.users.find_one({"email": email})
            if u:
                db.user_sessions.delete_many({"user_id": u["user_id"]})
                db.users.delete_one({"user_id": u["user_id"]})
