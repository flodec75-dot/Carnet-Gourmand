"""Connexion à MongoDB et index des collections."""

import logging
import os

from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

import config  # noqa: F401  (charge le fichier .env)

logger = logging.getLogger(__name__)

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]

INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
    ],
    "shopping": [IndexModel([("user_id", ASCENDING), ("created_at", ASCENDING)], name="user_created")],
    "meal_plan": [IndexModel([("user_id", ASCENDING), ("date", ASCENDING)], name="user_date")],
    "auth_handoffs": [
        IndexModel([("nonce", ASCENDING)], name="nonce", unique=True),
        IndexModel([("state", ASCENDING)], name="state", sparse=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "password_resets": [
        IndexModel([("email", ASCENDING)], name="email", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "rate_limits": [IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "user_sessions": [
        IndexModel([("session_token", ASCENDING)], name="session_token", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "recipes": [
        IndexModel([("recipe_id", ASCENDING)], name="recipe_id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("deleted_at", ASCENDING)], name="deleted_at", partialFilterExpression={"deleted_at": {"$type": "string"}}),
    ],
}


async def ensure_indexes() -> None:
    try:
        info = await db.users.index_information()
        if "email_1" in info and "partialFilterExpression" not in info["email_1"]:
            await db.users.drop_index("email_1")
        await db.users.create_index("email", unique=True, partialFilterExpression={"email": {"$type": "string"}})
    except Exception as exc:
        logger.error("email index: %s", exc)
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
