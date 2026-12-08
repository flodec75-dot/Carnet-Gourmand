# Helper: seed/remove throwaway TEST_ free-plan users (RevenueCat paywall/quota UI tests, iteration 13)
# usage: python seed_rc_free_users.py seed | remove | show
import sys
from datetime import datetime, timedelta, timezone

from dotenv import dotenv_values
from pymongo import MongoClient

env = dotenv_values("/app/backend/.env")
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
USERS = [
    # (user_id, session_token, ai_imports)
    ("TEST_rc13_free_a", "test_session_TEST_rc13_a", 5),
    ("TEST_rc13_free_b", "test_session_TEST_rc13_b", 2),
    ("TEST_rc13_free_c", "test_session_TEST_rc13_c", 0),
    ("TEST_rc13_free_d", "test_session_TEST_rc13_d", 1),
]
cmd = sys.argv[1] if len(sys.argv) > 1 else "show"
for uid, tok, n in USERS:
    if cmd == "seed":
        db.users.update_one({"user_id": uid}, {"$set": {
            "user_id": uid, "email": f"{uid.lower()}@example.com", "name": uid, "picture": None,
            "ai_imports": n, "created_at": datetime.now(timezone.utc)}}, upsert=True)
        db.user_sessions.update_one({"session_token": tok}, {"$set": {
            "session_token": tok, "user_id": uid,
            "expires_at": datetime.now(timezone.utc) + timedelta(hours=2)}}, upsert=True)
    elif cmd == "remove":
        db.user_sessions.delete_one({"session_token": tok})
        db.users.delete_one({"user_id": uid})
        db.recipes.delete_many({"user_id": uid})
print(cmd, [(u["user_id"], u.get("ai_imports")) for u in db.users.find(
    {"user_id": {"$in": [u[0] for u in USERS] + ["user_test01"]}}, {"_id": 0, "user_id": 1, "ai_imports": 1})])
