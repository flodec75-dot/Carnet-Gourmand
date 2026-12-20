"""Recettes en plusieurs parties et import de plusieurs photos."""

import base64

import pytest

DOUGH = {"name": " Pâte ", "ingredients": [{"quantity": 200, "unit": "g", "name": "sucre"}], "steps": ["Mélanger.", " "]}
CREAM = {"name": "Crème", "ingredients": [{"quantity": 50, "unit": "g", "name": "sucre"}], "steps": ["Fouetter."]}
TEXT = {"text": "Un gâteau avec une pâte et une crème au sucre."}


def shape(recipe):
    return [(s["name"], [i["quantity"] for i in s["ingredients"]], s["steps"]) for s in recipe["sections"]]


def test_create_with_sections(run):
    async def s(c):
        empty = {"name": "Vide", "ingredients": [{"name": " "}], "steps": [""]}
        r = (await c.post("/api/recipes", json={"title": "Gâteau", "sections": [DOUGH, empty, CREAM]})).json()
        assert shape(r) == [("Pâte", [200], ["Mélanger."]), ("Crème", [50], ["Fouetter."])]
        assert r["steps"] == ["Mélanger.", "Fouetter."] and len(r["ingredients"]) == 2
        assert (await c.get(f"/api/recipes/{r['recipe_id']}")).json() == r
        await c.post(f"/api/shopping/from-recipe/{r['recipe_id']}", json={})
        assert [(i["name"], i["quantity"]) for i in (await c.get("/api/shopping")).json()] == [("sucre", 250)]
    run(s)


def test_edit_sections(run):
    async def s(c):
        url = f"/api/recipes/{(await c.post('/api/recipes', json={'title': 'G', 'sections': [DOUGH, CREAM]})).json()['recipe_id']}"
        r = (await c.patch(url, json={"favorite": True})).json()
        assert len(r["sections"]) == 2
        r = (await c.patch(url, json={"sections": [CREAM, DOUGH]})).json()
        assert [p[0] for p in shape(r)] == ["Crème", "Pâte"] and r["steps"] == ["Fouetter.", "Mélanger."]
        r = (await c.patch(url, json={"sections": []})).json()
        assert r["steps"] == [] and r["ingredients"] == []
        assert (await c.patch(url, json={"sections": [CREAM] * 21})).status_code == 422
    run(s)


def test_recipe_saved_before_sections(run, db):
    async def s(c):
        await db.recipes.insert_one({"recipe_id": "old", "user_id": "u1", "title": "Ancienne", "created_at": "2026-01-01",
                                     "ingredients": CREAM["ingredients"], "steps": ["A", "B"]})
        assert shape((await c.get("/api/recipes/old")).json()) == [("", [50], ["A", "B"])]
        assert shape((await c.get("/api/recipes")).json()[0]) == [("", [50], ["A", "B"])]
        # Une ancienne version de l'app n'envoie que les listes complètes.
        r = (await c.patch("/api/recipes/old", json={"steps": ["C"]})).json()
        assert shape(r) == [("", [50], ["C"])] and r["steps"] == ["C"]
    run(s)


def test_import_with_sections(run, ai):
    async def s(c):
        ai.reply = {"title": "Gâteau", "sections": [DOUGH, "bizarre", {"name": "Vide"}, CREAM]}
        assert [p[0] for p in shape((await c.post("/api/import/text", json=TEXT)).json())] == ["Pâte", "Crème"]
        ai.reply = {"title": "Simple", "sections": [DOUGH]}
        assert [p[0] for p in shape((await c.post("/api/import/text", json=TEXT)).json())] == [""]
        ai.reply = {"title": "Rien", "sections": [{"name": "Vide", "ingredients": [], "steps": []}]}
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 422
    run(s)


@pytest.mark.parametrize("phone", [True, False])
def test_import_several_photos(run, ai, make_jpeg, phone):
    def send(c, photos):
        if phone:
            return c.post("/api/import/images-b64", json={"images_b64": [base64.b64encode(p).decode() for p in photos]})
        return c.post("/api/import/images", files=[("images", (f"{i}.jpg", p, "image/jpeg")) for i, p in enumerate(photos)])

    async def s(c):
        r = await send(c, [make_jpeg(size=(40, 30)), make_jpeg(size=(50, 30)), make_jpeg(size=(60, 30))])
        assert r.status_code == 200 and r.json()["source_type"] == "photo"
        assert len(ai.messages) == 1 and "3 images" in ai.messages[0].text
        from io import BytesIO

        from PIL import Image
        widths = [Image.open(BytesIO(base64.b64decode(f.image_base64))).width for f in ai.messages[0].file_contents]
        assert widths == [40, 50, 60]  # l'ordre des pages est gardé
        assert (await c.get("/api/usage")).json() == {"ai_imports": 1}
        assert (await send(c, [make_jpeg()] * 9)).status_code == 422
        assert (await send(c, [make_jpeg(), b"pas une image"])).status_code == 400
        assert (await c.get("/api/usage")).json() == {"ai_imports": 1}
    run(s)
