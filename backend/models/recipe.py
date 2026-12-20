"""Recettes : données enregistrées et données reçues."""

from typing import List, Optional

from pydantic import BaseModel, Field


class Ingredient(BaseModel):
    quantity: Optional[float] = None
    unit: str = ""
    name: str


class Recipe(BaseModel):
    recipe_id: str
    user_id: str
    title: str
    description: str = ""
    image_url: Optional[str] = None
    source_url: Optional[str] = None
    source_type: str = "text"  # url | text | photo | manual
    servings: int = 4
    prep_time: Optional[int] = None
    cook_time: Optional[int] = None
    category: str = "Autre"
    ingredients: List[Ingredient] = []
    steps: List[str] = []
    favorite: bool = False
    notes: str = ""
    created_at: str


class RecipeUpdate(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    notes: Optional[str] = Field(None, max_length=5000)
    description: Optional[str] = Field(None, max_length=1000)
    category: Optional[str] = None
    favorite: Optional[bool] = None
    servings: Optional[int] = Field(None, ge=1, le=100)
    prep_time: Optional[int] = Field(None, ge=0, le=10000)
    cook_time: Optional[int] = Field(None, ge=0, le=10000)
    ingredients: Optional[List[Ingredient]] = None
    steps: Optional[List[str]] = None
