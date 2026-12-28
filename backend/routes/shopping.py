"""Liste de courses (réservée à Pro pour les ajouts)."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request

from database import db
from models.shopping import FromPlanIn, FromRecipeIn, ShoppingIn, ShoppingItem, ShoppingPatch
from services.recipes import ACTIVE, get_owned
from services.sessions import current_user
from services.shopping import add_ingredients
from services.subscription import require_pro

router = APIRouter(prefix="/shopping")


@router.get("")
async def list_shopping(request: Request):
    user = await current_user(request)
    docs = await db.shopping.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return [ShoppingItem(**d).model_dump() for d in docs]


@router.post("")
async def add_shopping(body: ShoppingIn, request: Request):
    user = await current_user(request)
    await require_pro(user)
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Article vide")
    item = ShoppingItem(item_id=f"shp_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], name=name,
                        created_at=datetime.now(timezone.utc).isoformat())
    await db.shopping.insert_one(item.model_dump())
    return item.model_dump()


@router.post("/from-recipe/{recipe_id}")
async def shopping_from_recipe(recipe_id: str, body: FromRecipeIn, request: Request):
    user = await current_user(request)
    await require_pro(user)
    recipe = await get_owned(recipe_id, user)
    factor = (body.servings or recipe.get("servings") or 1) / (recipe.get("servings") or 1)
    return {"added": await add_ingredients(user, recipe, factor)}


@router.post("/from-plan")
async def shopping_from_plan(body: FromPlanIn, request: Request):
    user = await current_user(request)
    await require_pro(user)
    try:
        start = datetime.strptime(body.start, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Date invalide")
    end = (start + timedelta(days=body.days - 1)).isoformat()
    entries = await db.meal_plan.find(
        {"user_id": user["user_id"], "date": {"$gte": start.isoformat(), "$lte": end}}, {"_id": 0}
    ).to_list(500)
    added = 0
    planned = 0
    for e in entries:
        recipe = await db.recipes.find_one({"recipe_id": e["recipe_id"], "user_id": user["user_id"], **ACTIVE}, {"_id": 0})
        if recipe:
            planned += 1
            added += await add_ingredients(user, recipe, 1.0)
    return {"added": added, "recipes": planned}


@router.patch("/{item_id}")
async def patch_shopping(item_id: str, body: ShoppingPatch, request: Request):
    user = await current_user(request)
    res = await db.shopping.find_one_and_update(
        {"item_id": item_id, "user_id": user["user_id"]}, {"$set": {"checked": body.checked}},
        projection={"_id": 0}, return_document=True,
    )
    if not res:
        raise HTTPException(404, "Article introuvable")
    return ShoppingItem(**res).model_dump()


@router.delete("/{item_id}")
async def delete_shopping(item_id: str, request: Request):
    user = await current_user(request)
    res = await db.shopping.delete_one({"item_id": item_id, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(404, "Article introuvable")
    return {"ok": True}


@router.post("/clear-checked")
async def clear_checked(request: Request):
    user = await current_user(request)
    res = await db.shopping.delete_many({"user_id": user["user_id"], "checked": True})
    return {"deleted": res.deleted_count}
