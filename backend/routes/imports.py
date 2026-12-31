"""Import d'une recette par l'IA, depuis un lien, un texte ou des photos."""

import base64
import logging
from typing import List

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from config import MAX_IMPORT_TEXT, MAX_PHOTOS
from database import db
from models.imports import ImageB64In, ImagesB64In, TextIn, UrlIn
from services.ai import ai_extract
from services.images import decode_b64, prepare_image
from services.photos import keep_remote_photo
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
        return await save_recipe(user, data, "url", source_url=url, image_url=await keep_remote_photo(user, image_url))


@router.post("/import/text")
async def import_text(body: TextIn, request: Request):
    user = await current_user(request)
    if len(body.text.strip()) < 20:
        raise HTTPException(422, "Le texte est trop court pour contenir une recette.")
    if len(body.text) > MAX_IMPORT_TEXT:  # refuser plutôt que couper : la fin de la recette manquerait sans que personne le voie
        raise HTTPException(422, "Le texte est trop long. Gardez seulement la partie avec la recette.")
    async with ai_import_slot(user):
        data = await ai_extract(body.text)
        return await save_recipe(user, data, "text")


@router.post("/import/images")
async def import_images(request: Request, images: List[UploadFile] = File(...)):
    """Web : les photos arrivent en pièces jointes."""
    user = await current_user(request)
    return await import_photos(user, [await image.read() for image in images[:MAX_PHOTOS + 1]])


@router.post("/import/images-b64")
async def import_images_b64(body: ImagesB64In, request: Request):
    """Téléphone : les photos arrivent en base64, une forme que le téléphone ne peut pas abîmer."""
    user = await current_user(request)
    return await import_photos(user, [decode_b64(b64) for b64 in body.images_b64])


# Anciennes adresses, pour les versions de l'app qui n'envoient qu'une photo.
@router.post("/import/image")
async def import_image(request: Request, image: UploadFile = File(...)):
    return await import_images(request, [image])


@router.post("/import/image-b64")
async def import_image_b64(body: ImageB64In, request: Request):
    user = await current_user(request)
    return await import_photos(user, [decode_b64(body.image_b64)])


async def import_photos(user: dict, photos: List[bytes]):
    """Une ou plusieurs photos d'une même recette, dans l'ordre des pages. Compte pour un seul import."""
    if len(photos) > MAX_PHOTOS:
        raise HTTPException(422, f"{MAX_PHOTOS} photos maximum par recette.")
    logger.info("import photos: %s bytes", [len(raw) for raw in photos])
    pages = [base64.b64encode(await prepare_image(raw, 2048, "JPEG")).decode() for raw in photos]
    if len(pages) == 1:
        prompt = "Extrais la recette visible sur cette image (capture d'écran ou photo)."
    else:
        prompt = (f"Ces {len(pages)} images montrent, dans l'ordre, les pages d'une même recette. "
                  "Réunis-les en une seule recette complète, sans répéter ce qui apparaît sur plusieurs images.")
    async with ai_import_slot(user):
        data = await ai_extract(prompt, images_b64=pages)
        return await save_recipe(user, data, "photo")
