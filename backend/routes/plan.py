"""Planning des repas : une recette par créneau, midi ou soir."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request

from config import MEALS
from database import db
from models.plan import PlanEntry, PlanIn
from services.recipes import ACTIVE, get_owned
from services.sessions import current_user

router = APIRouter(prefix="/plan")


@router.get("")
async def list_plan(request: Request, start: str, days: int = 7):
    user = await current_user(request)
    try:
        s = datetime.strptime(start, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(400, "Date invalide")
    days = max(1, min(days, 31))
    end = (s + timedelta(days=days - 1)).isoformat()
    docs = await db.meal_plan.find(
        {"user_id": user["user_id"], "date": {"$gte": s.isoformat(), "$lte": end}}, {"_id": 0}
    ).sort("created_at", 1).to_list(500)
    # Keep title/photo in sync with the recipe.
    ids = list({d["recipe_id"] for d in docs})
    recipes = {r["recipe_id"]: r async for r in db.recipes.find({"recipe_id": {"$in": ids}, "user_id": user["user_id"], **ACTIVE}, {"_id": 0, "recipe_id": 1, "title": 1, "image_url": 1, "category": 1})}
    out = []
    for d in docs:
        r = recipes.get(d["recipe_id"])
        if not r:
            continue
        d["recipe_title"], d["image_url"], d["category"] = r["title"], r.get("image_url"), r.get("category")
        out.append(PlanEntry(**d).model_dump())
    return out


@router.post("")
async def add_plan(body: PlanIn, request: Request):
    user = await current_user(request)
    if body.meal not in MEALS:
        raise HTTPException(400, "Repas inconnu")
    try:
        datetime.strptime(body.date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "Date invalide")
    recipe = await get_owned(body.recipe_id, user)
    entry = PlanEntry(
        entry_id=f"pln_{uuid.uuid4().hex[:12]}", user_id=user["user_id"], date=body.date, meal=body.meal,
        recipe_id=recipe["recipe_id"], recipe_title=recipe["title"], image_url=recipe.get("image_url"),
        category=recipe.get("category"),
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    await db.meal_plan.insert_one(entry.model_dump())
    return entry.model_dump()


@router.delete("/{entry_id}")
async def delete_plan(entry_id: str, request: Request):
    user = await current_user(request)
    res = await db.meal_plan.delete_one({"entry_id": entry_id, "user_id": user["user_id"]})
    if not res.deleted_count:
        raise HTTPException(404, "Entrée introuvable")
    return {"ok": True}
