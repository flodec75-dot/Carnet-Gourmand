"""Protections contre les abus : images piégées, dépense totale, tailles, jetons."""

import io

import config
from PIL import Image

TEXT = {"text": "Une recette de crêpes assez longue pour passer."}


def picture(fmt, size):
    buf = io.BytesIO()
    Image.new("RGB", size, "red").save(buf, format=fmt)
    return buf.getvalue()


def test_image_formats_and_size(run, db, ai, monkeypatch):
    monkeypatch.setattr("services.images.MAX_IMAGE_PIXELS", 1_000_000)

    async def s(c):
        async def send(raw):
            return (await c.post("/api/import/images", files={"images": ("a", raw)})).status_code
        assert await send(picture("PNG", (900, 900))) == 200
        assert await send(picture("PNG", (2000, 2000))) == 400
        assert await send(picture("TIFF", (50, 50))) == 400
    run(s)


def test_total_ai_limit_across_accounts(run, db, ai, monkeypatch):
    monkeypatch.setattr(config, "AI_IMPORTS_PER_DAY_TOTAL", 1)

    async def s(c):
        assert (await c.post("/api/import/text", json=TEXT)).status_code == 200
        r = await c.post("/api/import/text", json=TEXT, headers={"Authorization": "Bearer tok2"})
        assert r.status_code == 429 and len(ai.messages) == 1
    run(s)


def test_photo_limit(run, db, stored, monkeypatch, make_jpeg):
    monkeypatch.setattr("services.photos.PHOTOS_PER_DAY", 1)

    async def s(c):
        rid = (await c.post("/api/recipes", json={"title": "A"})).json()["recipe_id"]
        codes = [(await c.post(f"/api/recipes/{rid}/photo", files={"image": ("a.jpg", make_jpeg())})).status_code for _ in range(2)]
        assert codes == [200, 429]
    run(s)


def test_recipe_text_size_is_bounded(run):
    async def s(c):
        assert (await c.post("/api/recipes", json={"title": "A", "steps": ["x" * 5001]})).status_code == 422
        assert (await c.post("/api/recipes", json={"title": "A", "sections": [{"ingredients": [{"name": "x" * 301}]}]})).status_code == 422
    run(s)


def test_session_token_is_not_stored_and_docs_are_closed(run, db):
    async def s(c):
        r = await c.post("/api/auth/register", json={"name": "O", "email": "j@b.fr", "password": "mot-de-passe"})
        token = r.json()["session_token"]
        assert not await db.user_sessions.find_one({"session_token": token})
        me = {"Authorization": f"Bearer {token}"}
        assert (await c.get("/api/auth/me", headers=me)).status_code == 200
        await c.post("/api/auth/logout", headers=me)
        assert (await c.get("/api/auth/me", headers=me)).status_code == 401
        assert (await c.get("/docs")).status_code == (await c.get("/openapi.json")).status_code == 404
    run(s)


def test_stored_photo_is_small_and_has_no_location():
    from services.images import shrink
    exif = Image.Exif()
    exif[0x010E] = "lieu secret"
    exif[0x0112] = 6  # photo prise en tenant le téléphone debout
    buf = io.BytesIO()
    Image.effect_noise((3000, 2000), 40).convert("RGB").save(buf, format="JPEG", exif=exif)
    small = shrink(buf.getvalue(), config.STORED_PHOTO_SIDE, "WEBP")
    img = Image.open(io.BytesIO(small))
    assert img.format == "WEBP" and img.height == 1280 and img.width < img.height
    assert b"lieu secret" not in small and not img.getexif()
