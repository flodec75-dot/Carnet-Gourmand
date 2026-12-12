# Seed 2 TEST_ users (beta + free) with one recipe each for iteration 21 UI race tests. Usage: python seed_iter21_beta_ui.py [cleanup]
import json, sys, uuid
import requests
from dotenv import dotenv_values

BASE = dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"].strip('"').rstrip("/")
STATE = "/tmp/iter21_users.json"

if len(sys.argv) > 1 and sys.argv[1] == "cleanup":
    for u in json.load(open(STATE)).values():
        r = requests.delete(f"{BASE}/api/auth/account", headers={"Authorization": f"Bearer {u['token']}"}, timeout=30)
        print("deleted", u["email"], r.status_code)
    sys.exit()

out = {}
for kind in ("beta", "free"):
    email = f"TEST_ui21_{kind}_{uuid.uuid4().hex[:6]}@example.com"
    d = requests.post(f"{BASE}/api/auth/register", json={"name": f"TEST_{kind}", "email": email, "password": "motdepasse1"}, timeout=30).json()
    H = {"Authorization": f"Bearer {d['session_token']}"}
    rec = requests.post(f"{BASE}/api/recipes", headers=H, json={"title": f"TEST_Recette {kind}", "ingredients": [{"quantity": 200, "unit": "g", "name": "farine"}, {"quantity": 2, "unit": "", "name": "oeufs"}], "steps": ["Mélanger"]}, timeout=30)
    print(kind, "recipe", rec.status_code, rec.text[:120])
    if kind == "beta":
        r = requests.post(f"{BASE}/api/beta/redeem", headers=H, json={"code": "GOURMAND-143B63"}, timeout=30)
        print("redeem", r.status_code, r.json())
    out[kind] = {"email": email, "token": d["session_token"], "recipe_id": rec.json().get("recipe_id") or rec.json().get("id")}
json.dump(out, open(STATE, "w"))
print(json.dumps({k: {"email": v["email"], "recipe_id": v["recipe_id"]} for k, v in out.items()}))
