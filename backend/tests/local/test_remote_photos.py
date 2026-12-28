"""Les photos des pages importées sont copiées chez nous, et transférées avec les anciennes recettes."""

import asyncio
import json

import pytest

from outils import importer_photos

PAGE = "<html><head><meta property='og:image' content='{}'></head><body>" + "Une belle recette de crêpes. " * 10 + "</body></html>"


@pytest.fixture
def web(monkeypatch):
    """Faux web : adresse -> (statut, contenu). Une adresse absente provoque une erreur."""
    pages: dict = {}

    async def fetch(url, headers, max_bytes, timeout=20):
        status, body = pages[url]
        return status, body[:max_bytes], "utf-8"
    monkeypatch.setattr("services.safe_fetch.fetch_public", fetch)
    monkeypatch.setattr("services.photos.fetch_public", fetch)
    return pages


def test_import_keeps_photo(run, db, ai, stored, web, make_jpeg):
    web["https://site.test/crepes"] = 200, PAGE.format("/photo.jpg").encode()
    web["https://site.test/photo.jpg"] = 200, make_jpeg()

    async def s(c):
        recipe = (await c.post("/api/import/url", json={"url": "https://site.test/crepes"})).json()
        assert recipe["image_url"].startswith("/api/files/") and len(stored) == 1
        photo = await c.get(recipe["image_url"])
        assert photo.status_code == 200 and photo.content[8:12] == b"WEBP"
        await c.delete(f"/api/recipes/{recipe['recipe_id']}")
        assert stored == {}
    run(s)


@pytest.mark.parametrize("answer", [None, (403, b"non"), (200, b"pas une image"), (200, b"x" * (15 * 1024 * 1024 + 5))])
def test_unreadable_photo_never_blocks_import(run, ai, stored, web, answer):
    web["https://site.test/crepes"] = 200, PAGE.format("https://cdn.test/a.jpg").encode()
    if answer:
        web["https://cdn.test/a.jpg"] = answer

    async def s(c):
        r = await c.post("/api/import/url", json={"url": "https://site.test/crepes"})
        assert r.status_code == 200 and r.json()["image_url"] == "https://cdn.test/a.jpg" and stored == {}
    run(s)


def test_private_address_is_refused():
    from services.photos import keep_remote_photo
    assert asyncio.run(keep_remote_photo({"user_id": "u1"}, "http://127.0.0.1/a.jpg")) == "http://127.0.0.1/a.jpg"


def test_transfer_photos(run, db, stored, tmp_path, make_jpeg):
    recipes = [{"recipe_id": n, "user_id": "u1", "title": n, "image_url": f"https://x.test/{n}.jpg", "created_at": "2026"} for n in ("r1", "r2")]
    (tmp_path / "recipes.json").write_text(json.dumps(recipes), encoding="utf-8")
    (tmp_path / "photos").mkdir()
    for n in ("r1", "r2", "inconnue"):
        (tmp_path / "photos" / f"{n}.jpg").write_bytes(make_jpeg())

    async def s(c):
        await db.recipes.insert_many([dict(r) for r in recipes])
        await db.recipes.update_one({"recipe_id": "r2"}, {"$set": {"image_url": "https://x.test/autre.jpg"}})
        sent, skipped, failed = await importer_photos.send_photos(db, tmp_path)
        assert (sent, skipped, len(failed)) == (1, 1, 1) and len(stored) == 1
        assert (await importer_photos.send_photos(db, tmp_path))[:2] == (0, 2)
        url = (await c.get("/api/recipes/r1")).json()["image_url"]
        assert (await c.get(url)).status_code == 200
    run(s)
