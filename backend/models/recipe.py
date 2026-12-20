"""Recettes : données enregistrées et données reçues."""

from typing import List, Optional

from pydantic import BaseModel, Field, model_validator


class Ingredient(BaseModel):
    quantity: Optional[float] = None
    unit: str = ""
    name: str


class Section(BaseModel):
    """Partie d'une recette, par exemple « Pâte » ou « Crème ». Une recette simple a une seule partie, sans nom."""
    name: str = Field("", max_length=100)
    ingredients: List[Ingredient] = []
    steps: List[str] = []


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
    sections: List[Section] = []
    # Toutes les parties mises bout à bout : utilisé par les courses et les anciennes versions de l'app.
    ingredients: List[Ingredient] = []
    steps: List[str] = []
    favorite: bool = False
    notes: str = ""
    created_at: str

    @model_validator(mode="after")
    def keep_sections_and_lists_in_sync(self):
        if self.sections:
            self.ingredients = [i for s in self.sections for i in s.ingredients]
            self.steps = [step for s in self.sections for step in s.steps]
        else:  # recette enregistrée avant l'arrivée des parties
            self.sections = [Section(ingredients=self.ingredients, steps=self.steps)]
        return self


class RecipeUpdate(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    notes: Optional[str] = Field(None, max_length=5000)
    description: Optional[str] = Field(None, max_length=1000)
    category: Optional[str] = None
    favorite: Optional[bool] = None
    servings: Optional[int] = Field(None, ge=1, le=100)
    prep_time: Optional[int] = Field(None, ge=0, le=10000)
    cook_time: Optional[int] = Field(None, ge=0, le=10000)
    sections: Optional[List[Section]] = Field(None, max_length=20)
    ingredients: Optional[List[Ingredient]] = None
    steps: Optional[List[str]] = None
