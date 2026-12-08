# Image format support (iteration 15): POST /api/import/image and POST /api/recipes/{id}/photo
# accept JPEG / PNG / HEIC (pillow-heif), reject garbage (400) and >15MB (413).
import io
import os

import pytest
import requests
from dotenv import dotenv_values
from PIL import Image, ImageDraw, ImageFont
from pillow_heif import from_pillow

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
H = {"Authorization": "Bearer test_session_token_123"}
AI_TIMEOUT = 150
CREATED: list[str] = []


def recipe_img(w=1000, h=800) -> Image.Image:
    img = Image.new("RGB", (w, h), "white")
    dr = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 32)
    except Exception:
        font = ImageFont.load_default()
    lines = ["Crêpes sucrées (4 personnes)", "", "Ingrédients :", "- 250 g de farine", "- 4 oeufs",
             "- 50 cl de lait", "- 1 pincée de sel", "", "Préparation :",
             "1. Mélanger la farine et les oeufs.", "2. Ajouter le lait petit à petit.", "3. Cuire à la poêle."]
    for i, ln in enumerate(lines):
        dr.text((40, 30 + i * 58), ln, fill="black", font=font)
    dr.rectangle([5, 5, w - 5, h - 5], outline="darkred", width=6)
    return img


def encode(img: Image.Image, fmt: str) -> bytes:
    buf = io.BytesIO()
    if fmt == "HEIC":
        from_pillow(img).save(buf, quality=80)
    else:
        img.save(buf, format=fmt, quality=85) if fmt == "JPEG" else img.save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for rid in CREATED:
        requests.delete(f"{API}/recipes/{rid}", headers=H, timeout=30)


@pytest.fixture(scope="module")
def recipe():
    r = requests.post(f"{API}/recipes", headers=H, json={"title": "TEST_formats photo", "steps": ["x"]}, timeout=30)
    assert r.status_code == 200, r.text
    CREATED.append(r.json()["recipe_id"])
    return r.json()


class TestImportImageFormats:
    def _import(self, data: bytes, name: str, mime: str):
        return requests.post(f"{API}/import/image", headers=H, timeout=AI_TIMEOUT, files={"image": (name, data, mime)})

    def _check(self, r):
        assert r.status_code == 200, r.text
        d = r.json()
        CREATED.append(d["recipe_id"])
        assert d["source_type"] == "photo"
        names = " ".join(i["name"].lower() for i in d["ingredients"])
        assert "farine" in names and ("oeuf" in names or "œuf" in names), names
        assert len(d["steps"]) >= 2
        r2 = requests.get(f"{API}/recipes/{d['recipe_id']}", headers=H, timeout=30)
        assert r2.status_code == 200 and r2.json()["title"] == d["title"]

    def test_heic(self):
        self._check(self._import(encode(recipe_img(), "HEIC"), "IMG_0001.HEIC", "image/heic"))

    def test_jpeg(self):
        self._check(self._import(encode(recipe_img(), "JPEG"), "photo.jpg", "image/jpeg"))

    def test_heic_mislabeled_as_jpeg(self):
        # Phones sometimes send HEIC bytes named photo.jpg; server must sniff content.
        self._check(self._import(encode(recipe_img(), "HEIC"), "photo.jpg", "image/jpeg"))

    def test_invalid_bytes_400(self):
        r = self._import(b"definitely not an image", "x.jpg", "image/jpeg")
        assert r.status_code == 400 and "Image illisible" in r.json()["detail"]

    def test_too_large_413(self):
        r = self._import(b"\xff\xd8" + os.urandom(16 * 1024 * 1024), "big.jpg", "image/jpeg")
        assert r.status_code == 413, r.text

    def test_no_auth_401(self):
        r = requests.post(f"{API}/import/image", timeout=30, files={"image": ("a.jpg", encode(recipe_img(), "JPEG"), "image/jpeg")})
        assert r.status_code == 401


class TestRecipePhotoFormats:
    def _up(self, recipe, data, name, mime):
        return requests.post(f"{API}/recipes/{recipe['recipe_id']}/photo", headers=H, timeout=60, files={"image": (name, data, mime)})

    @pytest.mark.parametrize("fmt,name,mime", [("HEIC", "IMG.HEIC", "image/heic"), ("JPEG", "p.jpg", "image/jpeg"), ("PNG", "p.png", "image/png")])
    def test_upload_formats(self, recipe, fmt, name, mime):
        r = self._up(recipe, encode(recipe_img(2400, 1800), fmt), name, mime)
        assert r.status_code == 200, r.text
        url = r.json()["image_url"]
        assert url.startswith("/api/files/") and url.endswith(".jpg")
        f = requests.get(f"{BASE_URL.strip(chr(34)).rstrip('/')}{url}", headers=H, timeout=30)
        assert f.status_code == 200 and f.headers["content-type"].startswith("image/jpeg")
        im = Image.open(io.BytesIO(f.content))
        assert im.format == "JPEG" and max(im.size) <= 1600

    def test_photo_invalid_400(self, recipe):
        assert self._up(recipe, b"nope", "x.heic", "image/heic").status_code == 400

    def test_photo_too_large_413(self, recipe):
        assert self._up(recipe, os.urandom(16 * 1024 * 1024), "big.jpg", "image/jpeg").status_code == 413
