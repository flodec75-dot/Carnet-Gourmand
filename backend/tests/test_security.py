# In-process security tests: hand-off code, Pro limits, rate limits, no cookie auth, safe link fetching.
# Needs mongomock-motor (pip install mongomock-motor); no real database, AI or network is used.
import asyncio
import os
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest

mongomock_motor = pytest.importorskip("mongomock_motor")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "security_tests")
try:
    import emergentintegrations.llm.chat  # noqa: F401
except ModuleNotFoundError:  # outside Emergent the AI library is not available
    chat = types.ModuleType("emergentintegrations.llm.chat")
    chat.ImageContent = chat.LlmChat = chat.UserMessage = object
    for name in ("emergentintegrations", "emergentintegrations.llm"):
        sys.modules[name] = types.ModuleType(name)
    sys.modules["emergentintegrations.llm.chat"] = chat

import security  # noqa: E402
import server  # noqa: E402

RECIPE = {"title": "Crêpes", "ingredients": [{"quantity": 4, "unit": "", "name": "oeufs"}], "steps": ["Mélanger."]}
TEXT = {"text": "Crêpes : 4 oeufs, 250 g de farine, mélanger puis cuire."}
NONCE = "ab" * 24
H = {"Authorization": "Bearer tok"}


@pytest.fixture
def db(monkeypatch):
    d = mongomock_motor.AsyncMongoMockClient()["t"]
    monkeypatch.setattr(server, "db", d)
    monkeypatch.setattr(security, "_pro_until", {})
    monkeypatch.delenv("REVENUECAT_SECRET_KEY", raising=False)
    return d


def run(db, scenario):
    async def go():
        now = datetime.now(timezone.utc)
        await db.users.insert_one({"user_id": "u1", "email": "a@b.fr", "name": "A"})
        await db.user_sessions.insert_one({"session_token": "tok", "user_id": "u1", "expires_at": now + timedelta(days=1)})
        transport = httpx.ASGITransport(app=server.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
            await scenario(c)
    asyncio.run(go())


def set_pro(monkeypatch, value):
    async def fake(_):
        return value
    monkeypatch.setattr(server, "is_pro", fake)


def set_ai(monkeypatch, result=RECIPE):
    calls = []

    async def fake(*a, **k):
        calls.append(1)
        await asyncio.sleep(0)
        if isinstance(result, Exception):
            raise result
        return result
    monkeypatch.setattr(server, "ai_extract", fake)
    return calls


# ---- 1. Hand-off
def fake_session(monkeypatch):
    async def fake(body):
        return {"session_token": "new", "user": {"user_id": "u1"}, "sid": body.session_id}
    monkeypatch.setattr(server, "auth_session", fake)


def test_claim_needs_the_code(db, monkeypatch):
    fake_session(monkeypatch)

    async def s(c):
        code = (await c.post("/api/auth/handoff", json={"nonce": NONCE, "session_id": "sid"})).json()["code"]
        wrong = "000000" if code != "000000" else "111111"
        assert (await c.post("/api/auth/handoff/claim", json={"nonce": NONCE})).status_code == 400
        assert (await c.post("/api/auth/handoff/claim", json={"nonce": NONCE, "code": wrong})).status_code == 400
        ok = await c.post("/api/auth/handoff/claim", json={"nonce": NONCE, "code": code})
        assert ok.status_code == 200 and ok.json()["session_token"] == "new"
        assert (await c.post("/api/auth/handoff/claim", json={"nonce": NONCE, "code": code})).status_code == 404
    run(db, s)


def test_code_cannot_be_guessed(db, monkeypatch):
    fake_session(monkeypatch)

    async def s(c):
        code = (await c.post("/api/auth/handoff", json={"nonce": NONCE, "session_id": "sid"})).json()["code"]
        for _ in range(5):
            assert (await c.post("/api/auth/handoff/claim", json={"nonce": NONCE, "code": "x"})).status_code == 400
        assert (await c.post("/api/auth/handoff/claim", json={"nonce": NONCE, "code": code})).status_code == 404
    run(db, s)


def test_code_not_given_to_another_session(db):
    async def s(c):
        first = await c.post("/api/auth/handoff", json={"nonce": NONCE, "session_id": "sid"})
        again = await c.post("/api/auth/handoff", json={"nonce": NONCE, "session_id": "sid"})
        other = await c.post("/api/auth/handoff", json={"nonce": NONCE, "session_id": "other"})
        assert first.json() == again.json()
        assert other.status_code == 409 and "code" not in other.json()
    run(db, s)


# ---- 2. Pro limits
def test_free_quota_enforced_even_in_parallel(db, monkeypatch):
    set_pro(monkeypatch, False)
    calls = set_ai(monkeypatch)

    async def s(c):
        rs = await asyncio.gather(*[c.post("/api/import/text", json=TEXT, headers=H) for _ in range(8)])
        assert sorted(r.status_code for r in rs) == [200] * 5 + [402] * 3
        assert len(calls) == 5
        assert (await c.get("/api/usage", headers=H)).json() == {"ai_imports": 5}
    run(db, s)


def test_failed_import_is_given_back(db, monkeypatch):
    set_pro(monkeypatch, False)
    set_ai(monkeypatch, server.HTTPException(422, "x"))

    async def s(c):
        assert (await c.post("/api/import/text", json=TEXT, headers=H)).status_code == 422
        assert (await c.get("/api/usage", headers=H)).json() == {"ai_imports": 0}
    run(db, s)


@pytest.mark.parametrize("status", [True, None])
def test_pro_or_unknown_not_blocked(db, monkeypatch, status):
    set_pro(monkeypatch, status)
    set_ai(monkeypatch)

    async def s(c):
        await db.users.update_one({"user_id": "u1"}, {"$set": {"ai_imports": 5}})
        assert (await c.post("/api/import/text", json=TEXT, headers=H)).status_code == 200
        assert (await c.post("/api/shopping", json={"name": "lait"}, headers=H)).status_code == 200
    run(db, s)


def test_shopping_is_pro(db, monkeypatch):
    set_pro(monkeypatch, False)

    async def s(c):
        assert (await c.post("/api/shopping", json={"name": "lait"}, headers=H)).status_code == 402
        assert (await c.post("/api/shopping/from-recipe/x", json={}, headers=H)).status_code == 402
        assert (await c.post("/api/shopping/from-plan", json={"start": "2026-01-01"}, headers=H)).status_code == 402
        assert (await c.get("/api/shopping", headers=H)).status_code == 200
    run(db, s)


def test_entitlement_parsing():
    def ent(**k):
        return {"subscriber": {"entitlements": {"pro": k}}}
    assert security.entitlement_active(ent(expires_date=None))
    assert security.entitlement_active(ent(expires_date="2999-01-01T00:00:00Z"))
    assert not security.entitlement_active(ent(expires_date="2001-01-01T00:00:00Z"))
    assert security.entitlement_active(ent(expires_date="2001-01-01T00:00:00Z", grace_period_expires_date="2999-01-01T00:00:00Z"))
    assert not security.entitlement_active({"subscriber": {"entitlements": {}}})


# ---- 3. Rate limits
def test_login_is_limited(db):
    async def s(c):
        body = {"email": "a@b.fr", "password": "nope"}
        codes = [(await c.post("/api/auth/login", json=body)).status_code for _ in range(11)]
        assert codes == [401] * 10 + [429]
    run(db, s)


def test_ai_is_limited_for_pro(db, monkeypatch):
    set_pro(monkeypatch, True)
    set_ai(monkeypatch)
    monkeypatch.setattr(server, "AI_IMPORTS_PER_DAY", 2)

    async def s(c):
        codes = [(await c.post("/api/import/text", json=TEXT, headers=H)).status_code for _ in range(3)]
        assert codes == [200, 200, 429]
    run(db, s)


# ---- 4. Other websites
def test_cookie_does_not_authenticate(db):
    async def s(c):
        assert (await c.get("/api/auth/me", headers={"Cookie": "session_token=tok"})).status_code == 401
        r = await c.get("/api/auth/me", headers={**H, "Origin": "https://evil.example"})
        assert r.status_code == 200
        assert "access-control-allow-credentials" not in r.headers
    run(db, s)


# ---- 5. Safe fetch
@pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fe80::1%eth0", "224.0.0.1"])
def test_private_addresses(ip):
    assert not security.is_public_ip(ip)


def _fetch(monkeypatch, handler, url):
    async def resolve(host, port):
        if host.startswith("internal"):
            raise ValueError("private address")
        return "93.184.216.34"
    real = httpx.AsyncClient
    monkeypatch.setattr(security, "resolve_public", resolve)
    monkeypatch.setattr(security.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    return asyncio.run(security.fetch_public_page(url, {"User-Agent": "t"}))


def test_redirect_to_internal_is_blocked(monkeypatch):
    seen = []

    def handler(req):
        seen.append(req.headers["host"])
        return httpx.Response(302, headers={"location": "http://internal.local/secret"})
    with pytest.raises(ValueError):
        _fetch(monkeypatch, handler, "https://site.fr/r")
    assert seen == ["site.fr"]


def test_public_redirect_followed_on_checked_address(monkeypatch):
    def handler(req):
        assert req.url.host == "93.184.216.34"
        assert req.extensions["sni_hostname"] == req.headers["host"]
        if req.headers["host"] == "site.fr":
            return httpx.Response(301, headers={"location": "https://www.site.fr/r"})
        return httpx.Response(200, text="crêpes")
    assert _fetch(monkeypatch, handler, "https://site.fr/r") == (200, "crêpes")


@pytest.mark.parametrize("url", ["ftp://site.fr/", "http://site.fr:8001/"])
def test_odd_links_rejected(monkeypatch, url):
    with pytest.raises(ValueError):
        _fetch(monkeypatch, lambda r: httpx.Response(200), url)
