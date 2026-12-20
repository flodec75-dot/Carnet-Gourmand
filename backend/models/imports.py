"""Données reçues par les routes d'import."""

from pydantic import BaseModel, Field


class UrlIn(BaseModel):
    url: str


class TextIn(BaseModel):
    text: str


class ImageB64In(BaseModel):
    image_b64: str = Field(..., max_length=21_000_000)
