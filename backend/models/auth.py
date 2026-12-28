"""Données reçues par les routes de connexion."""

from pydantic import BaseModel, Field


class RegisterIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str = Field(..., max_length=200)
    password: str = Field(..., max_length=200)


class ForgotIn(BaseModel):
    email: str = Field(..., max_length=200)


class ResetIn(BaseModel):
    email: str = Field(..., max_length=200)
    code: str = Field(..., max_length=20)
    password: str = Field(..., min_length=8, max_length=200)


class GoogleClaimIn(BaseModel):
    nonce: str
    code: str = Field(..., max_length=20)


class GoogleTokenIn(BaseModel):
    id_token: str = Field(..., max_length=5000)
