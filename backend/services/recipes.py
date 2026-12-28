"""Règles communes aux recettes : accès, nettoyage et enregistrement."""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException

from config import CATEGORIES
from database import db
from models.recipe import Ingredient, Recipe, Section


ACTIVE = {"deleted_at": None}  # à ajouter à toute recherche de recettes : écarte celles de la corbeille


async def get_owned(recipe_id: str, user: dict) -> dict:
    doc = await db.recipes.find_one({"recipe_id": recipe_id, "user_id": user["user_id"], **ACTIVE}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Recette introuvable")
    return doc


def clean_ingredients(items: list) -> list:
    return [{**i, "name": i["name"].strip(), "unit": (i.get("unit") or "").strip()} for i in items if i["name"].strip()]


def clean_steps(steps: list) -> list:
    return [s.strip() for s in steps if s.strip()]


def clean_changes(changes: dict) -> dict:
    """Contrôle et nettoie les champs envoyés par l'app."""
    if "category" in changes and changes["category"] not in CATEGORIES:
        raise HTTPException(400, "Catégorie inconnue")
    if "title" in changes:
        changes["title"] = (changes["title"] or "").strip()
        if not changes["title"]:
            raise HTTPException(400, "Le titre est obligatoire")
    if "ingredients" in changes:
        changes["ingredients"] = clean_ingredients(changes["ingredients"])
    if "steps" in changes:
        changes["steps"] = clean_steps(changes["steps"])
    if "sections" in changes:
        parts = [
            {"name": p["name"].strip(), "ingredients": clean_ingredients(p["ingredients"]), "steps": clean_steps(p["steps"])}
            for p in changes["sections"]
        ]
        changes["sections"] = [p for p in parts if p["ingredients"] or p["steps"]]
    return changes


def apply_content_changes(doc: dict, changes: dict) -> dict:
    """Garde les parties et les listes complètes d'accord entre elles avant l'enregistrement."""
    fields = {"sections", "ingredients", "steps"} & changes.keys()
    if not fields:
        return changes
    merged = {**doc, **changes}
    if "sections" not in changes:  # ancienne version de l'app : elle ne connaît que les listes complètes
        merged["sections"] = []
    elif not changes["sections"]:
        merged["ingredients"], merged["steps"] = [], []
    recipe = Recipe(**merged).model_dump()
    return {**changes, **{f: recipe[f] for f in ("sections", "ingredients", "steps")}}


def to_int(v):
    try:
        return int(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def to_float(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def read_ai_sections(data: dict) -> list[Section]:
    """Parties renvoyées par l'IA, en ignorant ce qui est vide ou mal formé."""
    sections = []
    for part in data.get("sections") or [data]:
        if not isinstance(part, dict):
            continue
        ingredients = [
            Ingredient(quantity=to_float(i.get("quantity")), unit=str(i.get("unit") or ""), name=str(i["name"]))
            for i in part.get("ingredients") or [] if isinstance(i, dict) and i.get("name")
        ]
        steps = [str(s) for s in part.get("steps") or [] if s]
        if ingredients or steps:
            sections.append(Section(name=str(part.get("name") or "").strip()[:100], ingredients=ingredients, steps=steps))
    if len(sections) == 1:
        sections[0].name = ""  # une recette simple n'a pas besoin de titre de partie
    return sections


async def save_recipe(user: dict, data: dict, source_type: str, source_url=None, image_url=None) -> dict:
    """Enregistre une recette extraite par l'IA."""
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
        category=data.get("category") if data.get("category") in CATEGORIES else "Autre",
        sections=read_ai_sections(data),
        created_at=datetime.now(timezone.utc).isoformat(),
    )
    await db.recipes.insert_one(recipe.model_dump())
    return recipe.model_dump()
