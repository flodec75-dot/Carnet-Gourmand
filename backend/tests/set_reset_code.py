# Helper: set a known reset code (246810) for the seeded UI test user (iteration 19)
import json, hashlib
from datetime import datetime, timezone, timedelta
from pymongo import MongoClient

env = {}
for line in open("/app/backend/.env"):
    if "=" in line:
        k, v = line.strip().split("=", 1)
        env[k] = v.strip('"')
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
email = json.load(open("/tmp/ui_reset_user.json"))["email"]
now = datetime.now(timezone.utc)
db.password_resets.update_one({"email": email}, {"$set": {"email": email, "code_hash": hashlib.sha256(f"{email}:246810".encode()).hexdigest(),
                                                        "attempts": 0, "created_at": now, "expires_at": now + timedelta(minutes=15)}}, upsert=True)
print("set", db.password_resets.find_one({"email": email}, {"_id": 0, "attempts": 1}))
