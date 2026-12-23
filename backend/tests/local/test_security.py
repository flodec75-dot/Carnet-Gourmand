"""Sécurité : code de connexion, limites Pro, limites de tentatives, cookies et ouverture des liens."""

import asyncio

import httpx
import pytest

import config
from services import safe_fetch, subscription

TEXT = {"text": "Crêpes : 4 oeufs, 250 g de farine, mélanger puis cuire."}


@pytest.fixture(autouse=True)
def no_cache(monkeypatch):
    monkeypatch.setattr(subscription, "_pro_until", {})


def set_pro(monkeypatch, value):
    async def fake(_):
        return value
    monkeypatch.setattr(subscription, "is_pro", fake)


# ---- 2. Pro limits
def test_free_quota_enforced_even_in_parallel(run, db, ai, monkeypatch):
    set_pro(monkeypatch, False)

    async def s(c):
        rs = await asyncio.gather(*[c.post("/api/import/text", json=TEXT) for _ in range(8)])
        assert sorted(r.status_code for r in rs) == [200] * 5 + [402] * 3
        assert len(ai.messages) == 5
        assert (await c.get("/api/usage")).json() == {"ai_imports": 5}
    run(s)


def test_failed_import_is_given_back(run, db, ai, monkeypatch):
    set_pro(monkeypatch, False)
    ai.reply = {"is_recipe": False}

    async def s(c):
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 422
        assert (await c.get("/api/usage")).json() == {"ai_imports": 0}
    run(s)


@pytest.mark.parametrize("status", [True, None])
def test_pro_or_unknown_not_blocked(run, db, ai, monkeypatch, status):
    set_pro(monkeypatch, status)

    async def s(c):
        await db.users.update_one({"user_id": "u1"}, {"$set": {"ai_imports": 5}})
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 200
        assert (await c.post("/api/shopping", json={"name": "lait"})).status_code == 200
    run(s)


def test_shopping_is_pro(run, db, ai, monkeypatch):
    set_pro(monkeypatch, False)

    async def s(c):
        assert (await c.post("/api/shopping", json={"name": "lait"})).status_code == 402
        assert (await c.post("/api/shopping/from-recipe/x", json={})).status_code == 402
        assert (await c.post("/api/shopping/from-plan", json={"start": "2026-01-01"})).status_code == 402
        assert (await c.get("/api/shopping")).status_code == 200
    run(s)


def test_entitlement_parsing():
    def ent(**k):
        return {"subscriber": {"entitlements": {"pro": k}}}
    assert subscription.entitlement_active(ent(expires_date=None))
    assert subscription.entitlement_active(ent(expires_date="2999-01-01T00:00:00Z"))
    assert not subscription.entitlement_active(ent(expires_date="2001-01-01T00:00:00Z"))
    assert subscription.entitlement_active(ent(expires_date="2001-01-01T00:00:00Z", grace_period_expires_date="2999-01-01T00:00:00Z"))
    assert not subscription.entitlement_active({"subscriber": {"entitlements": {}}})


# ---- 3. Rate limits
def test_login_is_limited(run):
    async def s(c):
        body = {"email": "a@b.fr", "password": "nope"}
        codes = [(await c.post("/api/auth/login", json=body)).status_code for _ in range(11)]
        assert codes == [401] * 10 + [429]
    run(s)


def test_ai_is_limited_for_pro(run, db, ai, monkeypatch):
    set_pro(monkeypatch, True)
    monkeypatch.setattr(config, "AI_IMPORTS_PER_DAY", 2)

    async def s(c):
        codes = [(await c.post("/api/import/text", json=TEXT)).status_code for _ in range(3)]
        assert codes == [200, 200, 429]
    run(s)


def test_address_cannot_be_faked(run):
    async def s(c):
        # Cloud Run ajoute la vraie adresse à la fin ; le début est inventé par l'appelant.
        body = {"name": "x", "email": "invalide", "password": "motdepasse"}
        codes = [(await c.post("/api/auth/register", json=body, headers={"X-Forwarded-For": f"1.1.1.{i}, 9.9.9.9", "cf-connecting-ip": f"2.2.2.{i}"})).status_code
                 for i in range(31)]
        assert codes == [400] * 30 + [429]
    run(s)


def test_long_password(run):
    async def s(c):
        body = {"name": "x", "email": "long@b.fr", "password": "é" * 60}
        assert (await c.post("/api/auth/register", json=body)).status_code == 200
        assert (await c.post("/api/auth/login", json=body)).status_code == 200
        assert (await c.post("/api/auth/login", json={**body, "password": "a" * 60})).status_code == 401
    run(s)


# ---- 4. Other websites
def test_cookie_does_not_authenticate(run):
    async def s(c):
        assert (await c.get("/api/auth/me", headers={"Authorization": "", "Cookie": "session_token=tok"})).status_code == 401
        r = await c.get("/api/auth/me", headers={"Origin": "https://evil.example"})
        assert r.status_code == 200
        assert "access-control-allow-credentials" not in r.headers
    run(s)


# ---- 5. Safe fetch
@pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fe80::1%eth0", "224.0.0.1"])
def test_private_addresses(ip):
    assert not safe_fetch.is_public_ip(ip)


def _fetch(monkeypatch, handler, url):
    async def resolve(host, port):
        if host.startswith("internal"):
            raise ValueError("private address")
        return "93.184.216.34"
    real = httpx.AsyncClient
    monkeypatch.setattr(safe_fetch, "resolve_public", resolve)
    monkeypatch.setattr(safe_fetch.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))
    return asyncio.run(safe_fetch.fetch_public_page(url, {"User-Agent": "t"}))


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
