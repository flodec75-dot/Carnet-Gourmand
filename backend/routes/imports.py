"""Import d'une recette par l'IA, depuis un lien, un texte ou une photo."""

import base64
import logging

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from database import db
from models.imports import ImageB64In, TextIn, UrlIn
from services.ai import ai_extract
from services.images import decode_b64, prepare_jpeg
from services.rate_limit import rate_limit
from services.recipes import save_recipe
from services.sessions import current_user
from services.subscription import ai_import_slot
from services.web_page import read_recipe_page

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/usage")
async def usage(request: Request):
    user = await current_user(request)
    doc = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "ai_imports": 1})
    return {"ai_imports": int((doc or {}).get("ai_imports", 0))}


@router.post("/import/url")
async def import_url(body: UrlIn, request: Request):
    user = await current_user(request)
    await rate_limit(f"fetch:{user['user_id']}", 20, 60, "Trop d'imports à la suite. Patientez une minute.")
    url, content, image_url = await read_recipe_page(body.url)
    async with ai_import_slot(user):
        data = await ai_extract(f"Source : {url}\n\n{content}")
        return await save_recipe(user, data, "url", source_url=url, image_url=image_url)


@router.post("/import/text")
async def import_text(body: TextIn, request: Request):
    user = await current_user(request)
    if len(body.text.strip()) < 20:
        raise HTTPException(422, "Le texte est trop court pour contenir une recette.")
    async with ai_import_slot(user):
        data = await ai_extract(body.text[:20000])
        return await save_recipe(user, data, "text")


@router.post("/import/image")
async def import_image(request: Request, image: UploadFile = File(...)):
    user = await current_user(request)
    raw = await image.read()
    logger.info("import image: %d bytes, content_type=%s, head=%r", len(raw), image.content_type, raw[:12])
    return await import_image_bytes(user, raw)


@router.post("/import/image-b64")
async def import_image_b64(body: ImageB64In, request: Request):
    """Phones send the photo as base64 JSON: no multipart part that a runtime could mangle."""
    user = await current_user(request)
    raw = decode_b64(body.image_b64)
    logger.info("import image b64: %d bytes, head=%r", len(raw), raw[:12])
    return await import_image_bytes(user, raw)


async def import_image_bytes(user: dict, raw: bytes):
    b64 = base64.b64encode(await prepare_jpeg(raw, 2048)).decode()
    async with ai_import_slot(user):
        data = await ai_extract("Extrais la recette visible sur cette image (capture d'écran ou photo).", image_b64=b64)
        return await save_recipe(user, data, "photo")
