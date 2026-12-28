"""Carnet de recettes : liste, lecture, création, modification, suppression."""

import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from config import CATEGORIES, RECIPES_PER_DAY
from database import db
from models.recipe import Recipe, RecipeBatchIn, RecipeUpdate
from services.photos import discard_photo
from services.rate_limit import rate_limit
from services.recipes import apply_content_changes, clean_changes, get_owned
from services.sessions import current_user

router = APIRouter()


@router.get("/categories")
async def categories():
    return CATEGORIES


@router.get("/recipes")
async def list_recipes(request: Request, q: Optional[str] = None, category: Optional[str] = None, favorite: bool = False):
    user = await current_user(request)
    query: dict = {"user_id": user["user_id"]}
    if category:
        query["category"] = category
    if favorite:
        query["favorite"] = True
    if q:
        query["title"] = {"$regex": re.escape(q), "$options": "i"}
    docs = await db.recipes.find(query, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Recipe(**d).model_dump() for d in docs]


@router.get("/recipes/{recipe_id}")
async def get_recipe(recipe_id: str, request: Request):
    user = await current_user(request)
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


@router.post("/recipes")
async def create_recipe(body: RecipeUpdate, request: Request):
    user = await current_user(request)
    data = clean_changes({k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None})
    if not data.get("title"):
        raise HTTPException(400, "Le titre est obligatoire")
    await rate_limit(f"recipe:day:{user['user_id']}", RECIPES_PER_DAY, 86400, "Trop de recettes créées aujourd'hui. Réessayez demain.")
    recipe = Recipe(
        recipe_id=f"rec_{uuid.uuid4().hex[:12]}",
        user_id=user["user_id"],
        source_type="manual",
        created_at=datetime.now(timezone.utc).isoformat(),
        **data,
    )
    await db.recipes.insert_one(recipe.model_dump())
    return recipe.model_dump()


@router.post("/recipes/batch")
async def batch_recipes(body: RecipeBatchIn, request: Request):
    """Supprime ou modifie plusieurs recettes d'un coup. Celles d'une autre personne sont ignorées."""
    user = await current_user(request)
    mine = {"user_id": user["user_id"], "recipe_id": {"$in": body.recipe_ids}}
    if body.action == "delete":
        docs = await db.recipes.find(mine, {"_id": 0, "recipe_id": 1, "image_url": 1}).to_list(500)
        for doc in docs:
            await discard_photo(user, doc.get("image_url"))
            await db.recipes.delete_one({"recipe_id": doc["recipe_id"], "user_id": user["user_id"]})
        return {"count": len(docs)}
    changes = clean_changes({"category": body.category or ""}) if body.action == "category" else {"favorite": body.action == "favorite"}
    return {"count": (await db.recipes.update_many(mine, {"$set": changes})).matched_count}


@router.patch("/recipes/{recipe_id}")
async def update_recipe(recipe_id: str, body: RecipeUpdate, request: Request):
    user = await current_user(request)
    doc = await get_owned(recipe_id, user)
    changes = body.model_dump(exclude_unset=True)
    # Times may be cleared explicitly with null; other fields ignore null.
    changes = clean_changes({k: v for k, v in changes.items() if v is not None or k in ("prep_time", "cook_time")})
    changes = apply_content_changes(doc, changes)
    if changes:
        await db.recipes.update_one({"recipe_id": recipe_id}, {"$set": changes})
    return Recipe(**await get_owned(recipe_id, user)).model_dump()


@router.delete("/recipes/{recipe_id}")
async def delete_recipe(recipe_id: str, request: Request):
    user = await current_user(request)
    doc = await get_owned(recipe_id, user)
    await discard_photo(user, doc.get("image_url"))
    await db.recipes.delete_one({"recipe_id": recipe_id})
    return {"ok": True}
