"""Règles communes aux recettes : accès, nettoyage et enregistrement."""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException

from config import CATEGORIES
from database import db
from models.recipe import Ingredient, Recipe


async def get_owned(recipe_id: str, user: dict) -> dict:
    doc = await db.recipes.find_one({"recipe_id": recipe_id, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Recette introuvable")
    return doc


def clean_changes(changes: dict) -> dict:
    if "category" in changes and changes["category"] not in CATEGORIES:
        raise HTTPException(400, "Catégorie inconnue")
    if "title" in changes:
        changes["title"] = (changes["title"] or "").strip()
        if not changes["title"]:
            raise HTTPException(400, "Le titre est obligatoire")
    if "ingredients" in changes:
        changes["ingredients"] = [
            {**i, "name": i["name"].strip(), "unit": (i.get("unit") or "").strip()} for i in changes["ingredients"] if i["name"].strip()
        ]
    if "steps" in changes:
        changes["steps"] = [s.strip() for s in changes["steps"] if s.strip()]
    return changes


def to_int(v):
    try:
        return int(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


async def save_recipe(user: dict, data: dict, source_type: str, source_url=None, image_url=None) -> dict:
    ingredients = []
    for ing in data.get("ingredients") or []:
        if not isinstance(ing, dict) or not ing.get("name"):
            continue
        q = ing.get("quantity")
        try:
            q = float(q) if q not in (None, "") else None
        except (TypeError, ValueError):
            q = None
        ingredients.append(Ingredient(quantity=q, unit=str(ing.get("unit") or ""), name=str(ing["name"])))
    category = data.get("category") if data.get("category") in CATEGORIES else "Autre"

    recipe = Recipe(
        recipe_id=f"rec_{uuid.uuid4().hex[:12]}",
        user_id=user["user_id"],
        title=str(data.get("title") or "Recette sans titre"),
        description=str(data.get("description") or ""),
        image_url=image_url,
        source_url=source_url,
        source_type=source_type,
        servings=to_int(data.get("servings")) or 4,
        prep_time=to_int(data.get("prep_time")),
        cook_time=to_int(data.get("cook_time")),
        category=category,
        ingredients=ingredients,
        steps=[str(s) for s in (data.get("steps") or []) if s],
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    await db.recipes.insert_one(recipe.model_dump())
    return recipe.model_dump()
