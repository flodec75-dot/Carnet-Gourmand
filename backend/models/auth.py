"""Données reçues par les routes de connexion."""

from typing import Optional

from pydantic import BaseModel, Field


class SessionIn(BaseModel):
    session_id: str


class RegisterIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str = Field(..., max_length=200)
    password: str = Field(..., max_length=200)


class HandoffIn(BaseModel):
    nonce: str
    session_id: Optional[str] = None
    code: Optional[str] = Field(None, max_length=20)
