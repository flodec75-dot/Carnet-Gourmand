"""Liste de courses : données enregistrées et données reçues."""

from typing import Optional

from pydantic import BaseModel, Field


class ShoppingItem(BaseModel):
    item_id: str
    user_id: str
    name: str
    quantity: Optional[float] = None
    unit: str = ""
    recipe_id: Optional[str] = None
    recipe_title: Optional[str] = None
    checked: bool = False
    created_at: str


class ShoppingIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class ShoppingPatch(BaseModel):
    checked: bool


class FromRecipeIn(BaseModel):
    servings: Optional[int] = Field(None, ge=1, le=100)


class FromPlanIn(BaseModel):
    start: str
    days: int = Field(7, ge=1, le=31)
