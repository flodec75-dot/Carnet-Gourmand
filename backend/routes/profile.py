"""Profil : nom et photo de la personne connectée."""

from fastapi import APIRouter, File, Request, UploadFile

from database import db
from models.auth import ProfileIn
from models.imports import ImageB64In
from services.images import decode_b64
from services.photos import set_profile_photo
from services.sessions import current_user

router = APIRouter(prefix="/auth/me")


@router.patch("")
async def update_profile(body: ProfileIn, request: Request):
    user = await current_user(request)
    # `name_custom` : une prochaine connexion Google ne remplacera pas ce nom.
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"name": body.name, "name_custom": True}})
    return await current_user(request)


@router.post("/photo")
async def upload_profile_photo(request: Request, image: UploadFile = File(...)):
    await set_profile_photo(await current_user(request), await image.read(), image.filename)
    return await current_user(request)


@router.post("/photo-b64")
async def upload_profile_photo_b64(body: ImageB64In, request: Request):
    await set_profile_photo(await current_user(request), decode_b64(body.image_b64), "photo.jpg")
    return await current_user(request)


@router.delete("/photo")
async def delete_profile_photo(request: Request):
    await set_profile_photo(await current_user(request), None)
    return await current_user(request)
