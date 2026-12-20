"""Photo d'une recette : envoi vers le stockage et remplacement de l'ancienne."""

import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

import requests
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from database import db
from models.recipe import Recipe
from services.images import prepare_jpeg
from services.recipes import get_owned
from services.storage import APP_NAME, put_object

logger = logging.getLogger(__name__)

FILES_PREFIX = "/api/files/"


async def discard_photo(user: dict, image_url: Optional[str]) -> None:
    """Masque une photo stockée par l'app ; les images venant d'autres sites sont ignorées."""
    if (image_url or "").startswith(FILES_PREFIX):
        path = image_url[len(FILES_PREFIX):]
        await db.files.update_one({"storage_path": path, "owner_id": user["user_id"]}, {"$set": {"is_deleted": True}})


async def set_recipe_photo(user: dict, recipe_id: str, raw: bytes, filename: Optional[str]):
    data = await prepare_jpeg(raw)
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4()}.jpg"
    try:
        result = await run_in_threadpool(put_object, path, data, "image/jpeg")
    except requests.HTTPError as exc:
        code = exc.response.status_code if exc.response is not None else 0
        logger.error("photo upload failed: %s", code)
        msg = "Stockage indisponible (crédits épuisés)." if code in (402, 439) else "L'envoi de la photo a échoué. Réessayez."
        raise HTTPException(502, msg)
    except Exception as exc:
        logger.error("photo upload failed: %s", exc)
        raise HTTPException(502, "L'envoi de la photo a échoué. Réessayez.")
    await db.files.insert_one({
        "id": str(uuid.uuid4()), "owner_id": user["user_id"], "storage_path": result["path"],
        "original_filename": filename, "content_type": "image/jpeg", "size": result.get("size"),
        "is_deleted": False, "created_at": datetime.now(timezone.utc).isoformat(),
    })
    await discard_photo(user, (await get_owned(recipe_id, user)).get("image_url"))
    await db.recipes.update_one({"recipe_id": recipe_id}, {"$set": {"image_url": f"{FILES_PREFIX}{result['path']}"}})
    return Recipe(**await get_owned(recipe_id, user)).model_dump()
