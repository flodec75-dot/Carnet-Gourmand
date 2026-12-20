"""Ajout des ingrédients d'une recette à la liste de courses."""

import re
import uuid
from datetime import datetime, timezone

from database import db
from models.shopping import ShoppingItem


async def add_ingredients(user: dict, recipe: dict, factor: float) -> int:
    added = 0
    for ing in recipe.get("ingredients", []):
        name = (ing.get("name") or "").strip()
        if not name:
            continue
        unit = (ing.get("unit") or "").strip()
        qty = ing.get("quantity")
        qty = round(qty * factor, 2) if isinstance(qty, (int, float)) else None
        existing = await db.shopping.find_one(
            {"user_id": user["user_id"], "checked": False, "unit": unit,
             "name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}},
            {"_id": 0},
        )
        if existing and (qty is not None) == (existing.get("quantity") is not None):
            new_qty = round(existing["quantity"] + qty, 2) if qty is not None else None
            await db.shopping.update_one({"item_id": existing["item_id"]}, {"$set": {"quantity": new_qty}})
        else:
            item = ShoppingItem(
                item_id=f"shp_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], name=name, quantity=qty, unit=unit,
                recipe_id=recipe["recipe_id"], recipe_title=recipe.get("title"),
                created_at=datetime.now(timezone.utc).isoformat(),
            )
            await db.shopping.insert_one(item.model_dump())
        added += 1
    return added
