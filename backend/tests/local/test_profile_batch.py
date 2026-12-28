"""Profil (nom et photo) et actions sur plusieurs recettes."""

import base64

import pytest

from services import google_auth

GOOGLE = {"sub": "g1", "email": "u1@b.fr", "name": "Nom Google", "picture": "https://p/1"}


def b64(photo):
    return {"image_b64": base64.b64encode(photo).decode()}


@pytest.mark.parametrize("phone", [True, False])
def test_profile_photo(run, stored, make_jpeg, phone):
    async def s(c):
        def send(photo):
            if phone:
                return c.post("/api/auth/me/photo-b64", json=b64(photo))
            return c.post("/api/auth/me/photo", files={"image": ("a.jpg", photo, "image/jpeg")})
        first = (await send(make_jpeg())).json()["picture"]
        assert first.startswith("/api/files/") and (await c.get(first)).status_code == 200
        assert (await c.get(first, headers={"Authorization": "Bearer tok2"})).status_code == 404
        second = (await send(make_jpeg())).json()["picture"]
        assert second != first and len(stored) == 1  # l'ancienne est effacée
        assert (await send(b"pas une image")).status_code == 400
        assert (await send(b"")).status_code in (400, 422)
        assert (await c.get("/api/auth/me")).json()["picture"] == second
        assert (await c.delete("/api/auth/me/photo")).json()["picture"] is None and not stored
    run(s)


def test_profile_name(run):
    async def s(c):
        r = await c.patch("/api/auth/me", json={"name": "  Flo  "})
        assert r.json()["name"] == "Flo" and "password_hash" not in r.json()
        for bad in ("   ", "x" * 101):
            assert (await c.patch("/api/auth/me", json={"name": bad})).status_code == 422
        r = await c.patch("/api/auth/me", json={"name": "Flo", "email": "autre@b.fr", "user_id": "u2"})
        assert r.json()["email"] == "u1@b.fr" and r.json()["user_id"] == "u1"
        assert (await c.patch("/api/auth/me", json={"name": "Flo"}, headers={"Authorization": ""})).status_code == 401
    run(s)


def test_google_keeps_the_chosen_name_and_photo(run, stored, make_jpeg):
    async def s(c):
        assert (await google_auth.sign_in_google_user(GOOGLE))["user"]["name"] == "Nom Google"
        await c.patch("/api/auth/me", json={"name": "Flo"})
        photo = (await c.post("/api/auth/me/photo-b64", json=b64(make_jpeg()))).json()["picture"]
        user = (await google_auth.sign_in_google_user(GOOGLE))["user"]
        assert (user["name"], user["picture"]) == ("Flo", photo)
        await c.delete("/api/auth/me/photo")
        assert (await google_auth.sign_in_google_user(GOOGLE))["user"]["picture"] == "https://p/1"
    run(s)


def test_batch(run, stored, make_jpeg):
    async def s(c):
        async def new(title, token="tok"):
            r = await c.post("/api/recipes", json={"title": title}, headers={"Authorization": f"Bearer {token}"})
            return r.json()["recipe_id"]

        def batch(ids, action, **more):
            return c.post("/api/recipes/batch", json={"recipe_ids": ids, "action": action, **more})
        a, b, kept, other = await new("A"), await new("B"), await new("C"), await new("D", "tok2")
        await c.post(f"/api/recipes/{a}/photo-b64", json=b64(make_jpeg()))
        assert (await batch([a, b, other], "favorite")).json() == {"count": 2}
        assert len((await c.get("/api/recipes?favorite=true")).json()) == 2
        assert (await batch([a], "unfavorite")).json() == {"count": 1}
        assert (await batch([a, b], "category", category="Dessert")).json() == {"count": 2}
        assert len((await c.get("/api/recipes?category=Dessert")).json()) == 2
        for bad in ({"category": "Inconnue"}, {}):
            assert (await batch([a], "category", **bad)).status_code == 400
        assert (await batch([], "delete")).status_code == 422 and (await batch([a], "autre")).status_code == 422
        assert (await batch([a, b, other], "delete")).json() == {"count": 2}
        assert not stored and [r["recipe_id"] for r in (await c.get("/api/recipes")).json()] == [kept]
        assert (await c.get(f"/api/recipes/{other}", headers={"Authorization": "Bearer tok2"})).status_code == 200
    run(s)
