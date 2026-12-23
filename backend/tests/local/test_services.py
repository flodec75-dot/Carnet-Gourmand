"""Échanges avec Google (connexion et IA) : les réponses de Google sont simulées."""

import asyncio
import json
import time
from urllib.parse import parse_qs, urlparse

import httpx
import jwt
import pytest

import conftest
from services import ai, google_auth

NONCE = "ab" * 24
APP = "carnetgourmand://"


@pytest.fixture
def google(monkeypatch):
    """Faux Google : `claims` est l'identité renvoyée, `requests` les demandes reçues."""
    class Google:
        status = 200
        requests: list = []
        claims = {"iss": "https://accounts.google.com", "aud": "app-google", "exp": time.time() + 600, "sub": "g1",
                  "email": "Flo@B.fr", "email_verified": True, "name": "Flo", "picture": "https://p/1"}

    Google.requests = []

    def handler(req):
        Google.requests.append(parse_qs(req.content.decode()))
        return httpx.Response(Google.status, json={"id_token": jwt.encode(Google.claims, "x" * 32)})
    real = httpx.AsyncClient
    monkeypatch.setattr(google_auth.httpx, "AsyncClient", lambda **k: real(**{"transport": httpx.MockTransport(handler), **k}))
    return Google


async def start(c, nonce=NONCE, app=APP):
    r = await c.get("/api/auth/google/start", params={"nonce": nonce, "app": app})
    assert r.status_code == 302
    return {k: v[0] for k, v in parse_qs(urlparse(r.headers["location"]).query).items()}


async def shown_code(db):
    return (await db.auth_handoffs.find_one({"nonce": NONCE}))["code"]


def claim(c, code, nonce=NONCE):
    return c.post("/api/auth/google/claim", json={"nonce": nonce, "code": code})


def test_google_sign_in(run, db, google):
    async def s(c):
        q = await start(c)
        assert q["redirect_uri"] == "https://serveur.test/api/auth/google/callback" and q["client_id"] == "app-google"
        assert (await claim(c, "000000")).status_code == 404  # pas encore connecté
        page = await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        code = await shown_code(db)
        assert page.status_code == 200 and f'code="{code}"' in page.text and APP in page.text and page.headers["cache-control"] == "no-store"
        assert google.requests[0]["code"] == ["abc"] and google.requests[0]["client_secret"] == ["secret-google"]
        assert (await claim(c, "111111" if code == "000000" else "000000")).status_code == 400
        r = (await claim(c, code)).json()
        assert r["user"]["email"] == "flo@b.fr" and "password_hash" not in r["user"]
        assert (await c.get("/api/auth/me", headers={"Authorization": f"Bearer {r['session_token']}"})).json()["name"] == "Flo"
        assert (await claim(c, code)).status_code == 404  # un code ne sert qu'une fois
        assert (await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})).status_code == 400
    run(s)


def test_google_finds_the_existing_account(run, db, google):
    async def s(c):
        await db.users.insert_one({"user_id": "ancien", "email": "flo@b.fr", "name": "F", "password_hash": "h"})
        await db.user_sessions.insert_one({"session_token": "intrus", "user_id": "ancien"})
        q = await start(c)
        await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        assert (await claim(c, await shown_code(db))).json()["user"]["user_id"] == "ancien"
        user = await db.users.find_one({"user_id": "ancien"})
        assert "password_hash" not in user and not await db.user_sessions.find_one({"session_token": "intrus"})
    run(s)


def test_code_cannot_be_guessed(run, db, google):
    async def s(c):
        q = await start(c)
        await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        for _ in range(5):
            assert (await claim(c, "x")).status_code == 400
        assert (await claim(c, await shown_code(db))).status_code == 404
    run(s)


def test_nonce_cannot_be_reused_for_someone_else(run, db, google):
    async def s(c):
        q = await start(c)
        await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        assert (await c.get("/api/auth/google/start", params={"nonce": NONCE})).status_code == 409
        assert (await c.get("/api/auth/google/start", params={"nonce": "court"})).status_code == 400
    run(s)


@pytest.mark.parametrize("change", [{"aud": "autre-app"}, {"iss": "https://evil.example"}, {"exp": 1}, {"email_verified": False}, {"email": None}])
def test_bad_google_identity_refused(run, db, google, monkeypatch, change):
    monkeypatch.setattr(google, "claims", {**google.claims, **change})

    async def s(c):
        q = await start(c)
        page = await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        assert page.status_code == 401 and 'code=""' in page.text
        assert (await claim(c, "000000")).status_code == 404
    run(s)


def test_refusal_and_unknown_state(run, google):
    async def s(c):
        q = await start(c)
        assert (await c.get("/api/auth/google/callback", params={"state": q["state"], "error": "access_denied"})).status_code == 400
        assert (await c.get("/api/auth/google/callback", params={"state": "inconnu", "code": "abc"})).status_code == 400
        assert google.requests == []
    run(s)


def test_app_link_is_checked(run, db, google):
    async def s(c):
        q = await start(c, app="https://evil.example/")
        page = await c.get("/api/auth/google/callback", params={"state": q["state"], "code": "abc"})
        assert "evil.example" not in page.text
    run(s)


# ---- IA
def ask(monkeypatch, *replies):
    seen, queue = [], list(replies)

    def handler(req):
        seen.append(req)
        return queue.pop(0)
    real = httpx.AsyncClient
    monkeypatch.setattr(ai.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler), **k))

    async def no_wait(_):
        pass
    monkeypatch.setattr(ai.asyncio, "sleep", no_wait)
    return seen, lambda: asyncio.run(conftest.real_ask_model("Extrais", ["AAA", "BBB"]))


def gemini(*parts):
    return httpx.Response(200, json={"candidates": [{"content": {"parts": list(parts)}}]})


def test_gemini_request(monkeypatch):
    seen, go = ask(monkeypatch, httpx.Response(503), gemini({"text": "réflexion", "thought": True}, {"text": '{"a":'}, {"text": "1}"}))
    assert go() == '{"a":1}' and len(seen) == 2
    req = seen[0]
    assert req.url.path == "/v1beta/models/gemini-3.5-flash-lite:generateContent" and "cle-ia" not in str(req.url)
    assert req.headers["x-goog-api-key"] == "cle-ia"
    parts = json.loads(req.content)["contents"][0]["parts"]
    assert [p["inlineData"]["data"] for p in parts[:2]] == ["AAA", "BBB"] and parts[2]["text"] == "Extrais"


@pytest.mark.parametrize("reply", [httpx.Response(429, text="quota"), httpx.Response(200, json={"promptFeedback": {"blockReason": "OTHER"}})])
def test_gemini_failure(monkeypatch, reply):
    _, go = ask(monkeypatch, reply)
    with pytest.raises((RuntimeError, KeyError)):
        go()
