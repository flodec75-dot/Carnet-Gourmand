# Clerk phone exchange check: dev-instance user -> Clerk JWT -> POST /api/auth/clerk -> app session (run with backend env)
import os, json, subprocess, urllib.request, requests
from pymongo import MongoClient


def secret(name):
    if os.environ.get(name):
        return os.environ[name]
    for pid in subprocess.run(["pgrep", "-f", "uvicorn"], capture_output=True, text=True).stdout.split():
        try:
            for kv in open(f"/proc/{pid}/environ", "rb").read().split(b"\0"):
                if kv.startswith(name.encode() + b"="):
                    return kv.split(b"=", 1)[1].decode()
        except OSError:
            pass
    for line in open("/app/backend/.env"):
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit(name + " not set")


SK = secret("CLERK_SECRET_KEY")
BASE = [l.split("=", 1)[1].strip() for l in open("/app/frontend/.env") if l.startswith("EXPO_PUBLIC_BACKEND_URL=")][0]


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None,
                                 method=method, headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


user = bapi("/users", {"phone_number": ["+12015550142"]})
try:
    session = bapi("/sessions", {"user_id": user["id"]})
    token = bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 600})["jwt"]
    r = requests.post(f"{BASE}/api/auth/clerk", headers={"Authorization": f"Bearer {token}"}, timeout=30)
    print("auth/clerk", r.status_code, {k: v for k, v in r.json().get("user", {}).items() if k != "external_id"} if r.ok else r.text)
    if r.ok:
        st = r.json()["session_token"]
        me = requests.get(f"{BASE}/api/auth/me", headers={"Authorization": f"Bearer {st}"})
        print("me", me.status_code, me.json().get("phone"), me.json().get("auth_provider"))
        recs = requests.get(f"{BASE}/api/recipes", headers={"Authorization": f"Bearer {st}"})
        print("recipes", recs.status_code, len(recs.json()) if isinstance(recs.json(), list) else recs.json())
        r2 = requests.post(f"{BASE}/api/auth/clerk", headers={"Authorization": f"Bearer {token}"}, timeout=30)
        print("second exchange same user_id:", r2.json()["user"]["user_id"] == r.json()["user"]["user_id"])
        env = {l.split("=", 1)[0]: l.split("=", 1)[1].strip().strip('"') for l in open("/app/backend/.env") if "=" in l}
        db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
        uid = r.json()["user"]["user_id"]
        db.users.delete_one({"user_id": uid}); db.user_sessions.delete_many({"user_id": uid})
        print("cleaned app user", uid)
finally:
    bapi(f"/users/{user['id']}", method="DELETE")
    print("deleted clerk user")
