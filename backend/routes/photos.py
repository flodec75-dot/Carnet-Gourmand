"""Photo d'une recette : envoi et lecture."""

import logging
from typing import Optional

from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from database import db
from models.imports import ImageB64In
from services.images import decode_b64
from services.photos import set_recipe_photo
from services.recipes import get_owned
from services.sessions import current_user
from services.storage import get_object

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/recipes/{recipe_id}/photo")
async def upload_recipe_photo(recipe_id: str, request: Request, image: UploadFile = File(...)):
    user = await current_user(request)
    await get_owned(recipe_id, user)
    raw = await image.read()
    logger.info("recipe photo: %d bytes, content_type=%s, head=%r", len(raw), image.content_type, raw[:12])
    return await set_recipe_photo(user, recipe_id, raw, image.filename)


@router.post("/recipes/{recipe_id}/photo-b64")
async def upload_recipe_photo_b64(recipe_id: str, body: ImageB64In, request: Request):
    user = await current_user(request)
    await get_owned(recipe_id, user)
    raw = decode_b64(body.image_b64)
    logger.info("recipe photo b64: %d bytes, head=%r", len(raw), raw[:12])
    return await set_recipe_photo(user, recipe_id, raw, "photo.jpg")


# Sur le web, une image ne peut pas envoyer d'en-tête : ?auth=<jeton> est donc accepté aussi.
@router.get("/files/{path:path}")
async def download_file(path: str, request: Request, auth: Optional[str] = None):
    user = await current_user(request, auth)
    record = await db.files.find_one({"storage_path": path, "owner_id": user["user_id"], "is_deleted": False}, {"_id": 0})
    if not record:
        raise HTTPException(404, "Fichier introuvable")
    try:
        data, ctype = await run_in_threadpool(get_object, path)
    except Exception as exc:
        logger.error("file download failed: %s", exc)
        raise HTTPException(502, "Image indisponible")
    return Response(content=data, media_type=record.get("content_type", ctype),
                    headers={"Cache-Control": "private, max-age=31536000, immutable"})
