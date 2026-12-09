# Helper (iteration 18): seed/remove a fresh TEST_ user for web UI photo-import tests + write a recipe JPEG.
# usage: python seed_b64_ui_user.py seed | remove
import sys
from datetime import datetime, timedelta, timezone

from dotenv import dotenv_values
from pymongo import MongoClient

sys.path.insert(0, "/app/backend/tests")
from test_image_formats import encode, recipe_img  # noqa: E402

env = dotenv_values("/app/backend/.env")
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
UID, TOK = "TEST_b64ui_18", "test_session_TEST_b64ui_18"
if sys.argv[1] == "seed":
    now = datetime.now(timezone.utc)
    db.users.update_one({"user_id": UID}, {"$set": {"user_id": UID, "email": "test.user.b64ui18@example.com",
                        "name": "TEST b64ui", "picture": None, "ai_imports": 0, "created_at": now}}, upsert=True)
    db.user_sessions.update_one({"session_token": TOK}, {"$set": {"session_token": TOK, "user_id": UID,
                                "expires_at": now + timedelta(hours=2)}}, upsert=True)
    open("/tmp/recipe18.jpg", "wb").write(encode(recipe_img(), "JPEG"))
    open("/tmp/photo18.png", "wb").write(encode(recipe_img(600, 400), "PNG"))
else:
    print("recipes", db.recipes.delete_many({"user_id": UID}).deleted_count)
    db.files.update_many({"owner_id": UID}, {"$set": {"is_deleted": True}})
    db.user_sessions.delete_one({"session_token": TOK})
    db.users.delete_one({"user_id": UID})
print(sys.argv[1], db.users.count_documents({"user_id": UID}))
