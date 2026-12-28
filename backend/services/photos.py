"""Photos de recette et de profil : envoi vers le stockage et remplacement de l'ancienne."""

import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from config import MAX_IMAGE_BYTES, PHOTOS_PER_DAY, PROFILE_PHOTO_SIDE, STORED_PHOTO_SIDE
from database import db
from models.recipe import Recipe
from services.images import prepare_image
from services.rate_limit import rate_limit
from services.recipes import get_owned
from services.safe_fetch import fetch_public
from services.storage import APP_NAME, delete_object, put_object

logger = logging.getLogger(__name__)

FILES_PREFIX = "/api/files/"


async def discard_photo(user: dict, image_url: Optional[str]) -> None:
    """Efface une photo stockée par l'app ; les images venant d'autres sites sont ignorées."""
    if (image_url or "").startswith(FILES_PREFIX):
        path = image_url[len(FILES_PREFIX):]
        mine = {"storage_path": path, "owner_id": user["user_id"]}
        if not (await db.files.update_one(mine, {"$set": {"is_deleted": True}})).matched_count:
            return
        try:
            await run_in_threadpool(delete_object, path)
            await db.files.delete_one(mine)
        except Exception as exc:  # la photo reste masquée ; elle sera effacée avec le compte
            logger.warning("photo delete failed: %s", exc)


async def store_photo(user: dict, raw: bytes, filename: Optional[str], side: int) -> str:
    """Enregistre une photo et renvoie son adresse dans l'app."""
    await rate_limit(f"photo:day:{user['user_id']}", PHOTOS_PER_DAY, 86400, "Trop de photos envoyées aujourd'hui. Réessayez demain.")
    data = await prepare_image(raw, side, "WEBP")
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4()}.webp"
    try:
        await run_in_threadpool(put_object, path, data, "image/webp")
    except Exception as exc:
        logger.error("photo upload failed: %s", exc)
        raise HTTPException(502, "L'envoi de la photo a échoué. Réessayez.")
    await db.files.insert_one({
        "id": str(uuid.uuid4()), "owner_id": user["user_id"], "storage_path": path,
        "original_filename": filename, "content_type": "image/webp", "size": len(data),
        "is_deleted": False, "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return f"{FILES_PREFIX}{path}"


async def keep_remote_photo(user: dict, image_url: Optional[str]) -> Optional[str]:
    """Copie chez nous l'image d'une page importée : les liens Facebook et Instagram expirent au bout de quelques jours.

    Une image illisible ne fait jamais échouer l'import : son adresse d'origine est alors gardée."""
    if not image_url:
        return None
    try:
        status, raw, _ = await fetch_public(image_url, {"User-Agent": "Mozilla/5.0", "Accept": "image/*"}, MAX_IMAGE_BYTES + 1, timeout=10)
        if status != 200:
            raise ValueError(f"status {status}")
        return await store_photo(user, raw, "import", STORED_PHOTO_SIDE)
    except Exception as exc:
        logger.warning("remote photo not copied: %s", exc)
        return image_url


async def set_recipe_photo(user: dict, recipe_id: str, raw: bytes, filename: Optional[str]):
    url = await store_photo(user, raw, filename, STORED_PHOTO_SIDE)
    await discard_photo(user, (await get_owned(recipe_id, user)).get("image_url"))
    await db.recipes.update_one({"recipe_id": recipe_id}, {"$set": {"image_url": url}})
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


async def set_profile_photo(user: dict, raw: Optional[bytes], filename: Optional[str] = None) -> None:
    """Change la photo de profil, ou la retire si `raw` vaut None."""
    url = await store_photo(user, raw, filename, PROFILE_PHOTO_SIDE) if raw is not None else None
    await discard_photo(user, user.get("picture"))
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"picture": url}})
