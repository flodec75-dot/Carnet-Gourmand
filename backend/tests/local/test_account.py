"""Tout est ouvert sans abonnement ; mot de passe oublié ; suppression du compte."""

import re

import pytest

from routes import account
from services import emails, subscription

TEXT = {"text": "Une recette de crêpes assez longue pour passer."}
EMAIL = "oubli@b.fr"


@pytest.fixture
def mailbox(monkeypatch):
    sent = []
    for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.setenv(k, "x@y.fr")
    monkeypatch.setattr(emails, "_send", sent.append)
    return sent


def test_everything_is_open(run, db, ai, monkeypatch):
    def no_call():
        raise AssertionError("RevenueCat ne doit pas être interrogé quand l'abonnement est coupé")
    monkeypatch.setattr(subscription, "revenuecat_key", no_call)

    async def s(c):
        await db.users.update_one({"user_id": "u1"}, {"$set": {"ai_imports": 500}})
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 200
        assert (await c.post("/api/shopping", json={"name": "lait"})).status_code == 200
    run(s)


async def ask_code(c, mailbox):
    assert (await c.post("/api/auth/forgot", json={"email": EMAIL.upper()})).json() == {"ok": True}
    return re.search(r": (\d{6})", mailbox[-1].get_content())[1]


def reset(c, code, password="nouveau-mdp"):
    return c.post("/api/auth/reset", json={"email": EMAIL, "code": code, "password": password})


def test_reset_password(run, db, mailbox):
    async def s(c):
        old = (await c.post("/api/auth/register", json={"name": "O", "email": EMAIL, "password": "ancien-mdp"})).json()["session_token"]
        code = await ask_code(c, mailbox)
        assert mailbox[0]["To"] == EMAIL and code not in str(await db.password_resets.find_one({"email": EMAIL}))
        assert (await c.post("/api/auth/forgot", json={"email": EMAIL})).status_code == 429
        assert (await reset(c, "abcdef")).status_code == 400
        r = await reset(c, code)
        assert r.status_code == 200 and "password_hash" not in r.json()["user"]
        assert (await reset(c, code)).status_code == 400  # une seule fois
        assert (await c.get("/api/auth/me", headers={"Authorization": f"Bearer {old}"})).status_code == 401
        assert (await c.post("/api/auth/login", json={"email": EMAIL, "password": "ancien-mdp"})).status_code == 401
        assert (await c.post("/api/auth/login", json={"email": EMAIL, "password": "nouveau-mdp"})).status_code == 200
    run(s)


def test_reset_code_cannot_be_guessed(run, db, mailbox):
    async def s(c):
        await c.post("/api/auth/register", json={"name": "O", "email": EMAIL, "password": "ancien-mdp"})
        code = await ask_code(c, mailbox)
        for _ in range(account.MAX_ATTEMPTS):
            assert (await reset(c, "abcdef")).status_code == 400
        assert (await reset(c, code)).status_code == 400
    run(s)


def test_forgot_unknown_address_and_no_email_service(run, mailbox, monkeypatch):
    async def s(c):
        assert (await c.post("/api/auth/forgot", json={"email": "inconnu@b.fr"})).json() == {"ok": True}
        assert mailbox == []
        monkeypatch.delenv("SMTP_HOST")
        assert (await c.post("/api/auth/forgot", json={"email": "autre@b.fr"})).status_code == 503
    run(s)


def test_delete_account(run, db, stored):
    async def s(c):
        for uid in ("u1", "u2"):
            stored[f"p/{uid}.jpg"] = b"x"
            await db.files.insert_one({"id": uid, "owner_id": uid, "storage_path": f"p/{uid}.jpg", "is_deleted": False})
            for name in ("recipes", "shopping", "meal_plan"):
                await db[name].insert_one({"user_id": uid, "recipe_id": f"suppr_{uid}"})
        assert (await c.delete("/api/auth/account")).json() == {"ok": True}
        assert (await c.get("/api/auth/me")).status_code == 401
        assert list(stored) == ["p/u2.jpg"]
        for name in ("users", "recipes", "shopping", "meal_plan", "user_sessions"):
            assert not await db[name].count_documents({"user_id": "u1"}) and await db[name].count_documents({"user_id": "u2"})
        assert not await db.files.count_documents({"owner_id": "u1"})
    run(s)
