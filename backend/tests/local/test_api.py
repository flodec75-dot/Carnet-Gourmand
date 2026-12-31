"""Comportement de l'API, écran par écran."""

import base64

U2 = {"Authorization": "Bearer tok2"}
TEXT = {"text": "Crêpes : 4 oeufs, 250 g de farine, mélanger puis cuire."}
CAKE = {
    "title": " Gâteau ", "servings": 4, "category": "Dessert",
    "ingredients": [{"quantity": 200, "unit": "g", "name": " sucre "}, {"quantity": None, "unit": "", "name": "sel"}, {"name": " "}],
    "steps": [" Mélanger. ", "", "Cuire."],
}


async def create(c, **extra):
    r = await c.post("/api/recipes", json={**CAKE, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def names(recipe):
    return [i["name"] for i in recipe["ingredients"]]


# ---- Compte
def test_email_account(run, db):
    async def s(c):
        body = {"name": "Flo", "email": "Flo@B.fr", "password": "motdepasse"}
        r = await c.post("/api/auth/register", json=body)
        assert r.status_code == 200 and "password_hash" not in r.json()["user"]
        assert (await c.post("/api/auth/register", json=body)).status_code == 409
        assert (await c.post("/api/auth/login", json={**body, "password": "non"})).status_code == 401
        token = (await c.post("/api/auth/login", json=body)).json()["session_token"]
        h = {"Authorization": f"Bearer {token}"}
        me = (await c.get("/api/auth/me", headers=h)).json()
        assert me["email"] == "flo@b.fr" and "password_hash" not in me
        assert (await c.post("/api/auth/logout", headers=h)).json() == {"ok": True}
        assert (await c.get("/api/auth/me", headers=h)).status_code == 401
    run(s)


def test_every_private_route_needs_a_token(run):
    async def s(c):
        c.headers.pop("Authorization")
        for path in ("/auth/me", "/usage", "/recipes", "/recipes/x", "/shopping", "/plan?start=2026-01-01", "/files/x"):
            assert (await c.get(f"/api{path}")).status_code == 401, path
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 401
        assert (await c.get("/health")).json() == {"status": "ok"}
    run(s)


# ---- Recettes
def test_recipe_life(run):
    async def s(c):
        r = await create(c)
        assert (r["title"], r["source_type"], r["steps"]) == ("Gâteau", "manual", ["Mélanger.", "Cuire."])
        assert names(r) == ["sucre", "sel"]
        url = f"/api/recipes/{r['recipe_id']}"
        assert (await c.get(url)).json() == r
        r2 = (await c.patch(url, json={"favorite": True, "notes": "Bon", "prep_time": 5})).json()
        assert r2["favorite"] and r2["notes"] == "Bon" and r2["prep_time"] == 5 and names(r2) == names(r)
        assert (await c.patch(url, json={"prep_time": None})).json()["prep_time"] is None
        assert (await c.patch(url, json={"title": " "})).status_code == 400
        assert (await c.patch(url, json={"category": "Nope"})).status_code == 400
        assert (await c.delete(url)).json() == {"ok": True}
        assert (await c.get(url)).status_code == 404
    run(s)


def test_recipes_are_private(run):
    async def s(c):
        url = f"/api/recipes/{(await create(c))['recipe_id']}"
        assert (await c.get(url, headers=U2)).status_code == 404
        assert (await c.patch(url, json={"title": "x"}, headers=U2)).status_code == 404
        assert (await c.delete(url, headers=U2)).status_code == 404
        assert (await c.get("/api/recipes", headers=U2)).json() == []
    run(s)


def test_search_and_filters(run):
    async def s(c):
        await create(c, title="Tarte")
        await create(c, title="Soupe", category="Entrée")
        assert [r["title"] for r in (await c.get("/api/recipes?q=tar")).json()] == ["Tarte"]
        assert [r["title"] for r in (await c.get("/api/recipes", params={"category": "Entrée"})).json()] == ["Soupe"]
        assert (await c.get("/api/recipes?favorite=true")).json() == []
        assert "Dessert" in (await c.get("/api/categories")).json()
    run(s)


# ---- Import
def test_import_text_and_usage(run, ai):
    async def s(c):
        r = (await c.post("/api/import/text", json=TEXT)).json()
        assert (r["title"], r["source_type"], names(r), r["steps"]) == ("Crêpes", "text", ["oeufs", "farine"], ["Mélanger.", "Cuire."])
        assert (await c.get("/api/usage")).json() == {"ai_imports": 1}
        assert (await c.post("/api/import/text", json={"text": "court"})).status_code == 422
        long_text = "recette " * 12_500  # 100 000 caractères : lu en entier
        assert (await c.post("/api/import/text", json={"text": long_text})).status_code == 200
        assert ai.messages[-1].text == long_text
        r = await c.post("/api/import/text", json={"text": long_text + "x"})
        assert r.status_code == 422 and "trop long" in r.json()["detail"]
        ai.reply = {"is_recipe": False}
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 422
        ai.reply = RuntimeError("panne")
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 502
        assert (await c.get("/api/usage")).json() == {"ai_imports": 2}
    run(s)


def test_import_one_image(run, ai, make_jpeg):
    async def s(c):
        raw = make_jpeg()
        r = await c.post("/api/import/image", files={"image": ("a.jpg", raw, "image/jpeg")})
        assert r.status_code == 200 and r.json()["source_type"] == "photo"
        r = await c.post("/api/import/image-b64", json={"image_b64": base64.b64encode(raw).decode()})
        assert r.status_code == 200
        assert [len(m.images) for m in ai.messages] == [1, 1]
        assert (await c.post("/api/import/image-b64", json={"image_b64": "AAAA"})).status_code == 400
    run(s)


# ---- Photo de la recette
def test_recipe_photo(run, stored, make_jpeg):
    async def s(c):
        url = f"/api/recipes/{(await create(c))['recipe_id']}"
        body = {"image_b64": base64.b64encode(make_jpeg()).decode()}
        first = (await c.post(f"{url}/photo-b64", json=body)).json()["image_url"]
        photo = await c.get(first)
        assert photo.content[8:12] == b"WEBP" and photo.headers["content-type"] == "image/webp"
        assert (await c.get(first, headers=U2)).status_code == 404
        c.headers.pop("Authorization")
        assert (await c.get(f"{first}?auth=tok")).status_code == 200
        c.headers["Authorization"] = "Bearer tok"
        second = (await c.post(f"{url}/photo", files={"image": ("a.jpg", make_jpeg("blue"), "image/jpeg")})).json()["image_url"]
        assert second != first and (await c.get(first)).status_code == 404
        await c.delete(url)
        await c.post("/api/recipes/batch", json={"recipe_ids": [url.rsplit("/", 1)[1]], "action": "purge"})
        assert (await c.get(second)).status_code == 404
        assert stored == {}  # les photos remplacées ou supprimées ne prennent plus de place
    run(s)


# ---- Courses
def test_shopping(run):
    async def s(c):
        r = await create(c)
        assert (await c.post(f"/api/shopping/from-recipe/{r['recipe_id']}", json={"servings": 8})).json() == {"added": 2}
        await c.post(f"/api/shopping/from-recipe/{r['recipe_id']}", json={})
        items = (await c.get("/api/shopping")).json()
        assert [(i["name"], i["quantity"]) for i in items] == [("sucre", 600), ("sel", None)]
        await c.post("/api/shopping", json={"name": " lait "})
        item = f"/api/shopping/{items[0]['item_id']}"
        assert (await c.patch(item, json={"checked": True})).json()["checked"]
        assert (await c.patch(item, json={"checked": True}, headers=U2)).status_code == 404
        assert (await c.post("/api/shopping/clear-checked")).json() == {"deleted": 1}
        assert [i["name"] for i in (await c.get("/api/shopping")).json()] == ["sel", "lait"]
        assert (await c.delete(f"/api/shopping/{items[1]['item_id']}")).json() == {"ok": True}
    run(s)


# ---- Planning
def test_plan(run):
    async def s(c):
        r = await create(c)
        body = {"date": "2026-01-07", "meal": "midi", "recipe_id": r["recipe_id"]}
        entry = (await c.post("/api/plan", json=body)).json()
        assert (await c.post("/api/plan", json={**body, "meal": "matin"})).status_code == 400
        assert (await c.post("/api/plan", json={**body, "date": "demain"})).status_code == 400
        await c.patch(f"/api/recipes/{r['recipe_id']}", json={"title": "Renommé"})
        week = (await c.get("/api/plan?start=2026-01-05")).json()
        assert [e["recipe_title"] for e in week] == ["Renommé"]
        assert (await c.get("/api/plan?start=2026-01-12")).json() == []
        assert (await c.post("/api/shopping/from-plan", json={"start": "2026-01-05"})).json() == {"added": 2, "recipes": 1}
        assert (await c.delete(f"/api/plan/{entry['entry_id']}", headers=U2)).status_code == 404
        assert (await c.delete(f"/api/plan/{entry['entry_id']}")).json() == {"ok": True}
    run(s)
