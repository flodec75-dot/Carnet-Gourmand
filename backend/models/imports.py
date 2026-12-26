"""Données reçues par les routes d'import."""

from typing import Annotated, List

from pydantic import BaseModel, Field, StringConstraints

from config import MAX_PHOTOS


class UrlIn(BaseModel):
    url: str = Field(..., max_length=2000)


class TextIn(BaseModel):
    text: str = Field(..., max_length=200_000)


class ImageB64In(BaseModel):
    image_b64: str = Field(..., max_length=21_000_000)


class ImagesB64In(BaseModel):
    """Pages d'une même recette, dans l'ordre. Le téléphone les réduit avant l'envoi (moins de 1 Mo chacune)."""
    images_b64: List[Annotated[str, StringConstraints(max_length=7_000_000)]] = Field(..., min_length=1, max_length=MAX_PHOTOS)
