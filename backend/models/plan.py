"""Planning des repas : données enregistrées et données reçues."""

from typing import Optional

from pydantic import BaseModel


class PlanEntry(BaseModel):
    entry_id: str
    user_id: str
    date: str
    meal: str
    recipe_id: str
    recipe_title: str
    image_url: Optional[str] = None
    category: Optional[str] = None
    created_at: str


class PlanIn(BaseModel):
    date: str
    meal: str
    recipe_id: str
