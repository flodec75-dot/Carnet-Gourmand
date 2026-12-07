# Helper: create/remove a disposable session for user_test01 (used by UI logout test so the seeded token survives)
import sys
from datetime import datetime, timedelta, timezone

from dotenv import dotenv_values
from pymongo import MongoClient

env = dotenv_values("/app/backend/.env")
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
TOK = "test_session_ui_logout_t1"
if sys.argv[1:] == ["remove"]:
    db.user_sessions.delete_one({"session_token": TOK})
    print("removed")
else:
    db.user_sessions.update_one({"session_token": TOK}, {"$set": {
        "session_token": TOK, "user_id": "user_test01",
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=2)}}, upsert=True)
    print("seeded", TOK, "recipes:", db.recipes.count_documents({"user_id": "user_test01"}),
          "favs:", db.recipes.count_documents({"user_id": "user_test01", "favorite": True}))
