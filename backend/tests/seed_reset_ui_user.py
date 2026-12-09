# Seed a fresh TEST_ email user with one photo-less recipe per category + plan entries (iteration 19 UI test)
import os
import json
import uuid
from datetime import date
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
CATS = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"]

email = f"test_ui_reset_{uuid.uuid4().hex[:8]}@example.com"
r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_ui", "email": email, "password": "oldpassword1"})
r.raise_for_status()
tok = r.json()["session_token"]
uid = r.json()["user"]["user_id"]
h = {"Authorization": f"Bearer {tok}"}
rids = []
for c in CATS:
    rr = requests.post(f"{BASE_URL}/api/recipes", headers=h, json={"title": f"TEST_{c}", "category": c})
    rr.raise_for_status()
    rids.append(rr.json()["recipe_id"])
today = date.today().isoformat()
requests.post(f"{BASE_URL}/api/plan", headers=h, json={"date": today, "meal": "midi", "recipe_id": rids[3]}).raise_for_status()
requests.post(f"{BASE_URL}/api/plan", headers=h, json={"date": today, "meal": "soir", "recipe_id": rids[6]}).raise_for_status()
json.dump({"email": email, "user_id": uid, "token": tok, "recipe_ids": rids}, open("/tmp/ui_reset_user.json", "w"))
print(json.dumps({"email": email, "user_id": uid, "recipe_ids": rids}))
