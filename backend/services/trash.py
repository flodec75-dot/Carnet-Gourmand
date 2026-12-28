"""Corbeille : une recette supprimée peut être reprise pendant TRASH_DAYS jours, puis elle est effacée avec sa photo."""

import logging
from datetime import datetime, timedelta, timezone

from config import TRASH_DAYS
from database import db
from services.photos import discard_photo
from services.recipes import ACTIVE

logger = logging.getLogger(__name__)

IN_TRASH = {"deleted_at": {"$type": "string"}}


async def move_to_trash(mine: dict) -> int:
    now = datetime.now(timezone.utc).isoformat()
    return (await db.recipes.update_many({**mine, **ACTIVE}, {"$set": {"deleted_at": now}})).modified_count


async def restore(mine: dict) -> int:
    return (await db.recipes.update_many({**mine, **IN_TRASH}, {"$set": {"deleted_at": None}})).modified_count


async def erase(query: dict) -> int:
    """Efface pour de bon. Chaque recette est retirée avant sa photo : une recette reprise entre-temps n'est pas touchée."""
    count = 0
    while doc := await db.recipes.find_one_and_delete({**IN_TRASH, **query}):
        await discard_photo({"user_id": doc["user_id"]}, doc.get("image_url"))
        count += 1
    return count


async def erase_expired(owner: dict | None = None) -> None:
    """Efface ce qui a dépassé la durée de garde : au démarrage du serveur et à l'ouverture de la corbeille."""
    limit = (datetime.now(timezone.utc) - timedelta(days=TRASH_DAYS)).isoformat()
    try:
        count = await erase({**(owner or {}), "deleted_at": {"$type": "string", "$lt": limit}})
        if count:
            logger.info("trash: %d expired recipe(s) erased", count)
    except Exception as exc:
        logger.error("trash: %s", exc)
