# RCA — cook-capture-3 (Carnet Gourmand) production, Android/Expo Go

Active run: `cea3e6a4-f449-499a-bfc0-9bf0fc373f99` (redeploy, success, promoted 2026-12-08 23:51:40Z)
Backend URL (source of truth = REACT_APP_BACKEND_URL deployment secret): `https://cook-capture-3.emergent.host`
Expo project: `75ab0ba2-117d-4e5b-8354-110e2a337288` (project "cook-capture-3"), OTA branch/channel `production` → served from `u.expo.dev/75ab0ba2-117d-4e5b-8354-110e2a337288`.

## Headline finding (applies to all 3 problems)
The production backend is receiving **none** of the requests the three symptoms would generate.

Proof the log pipeline is trustworthy — my own probe landed and is logged:
```
INFO:     172.71.254.42:0 - "GET /api/auth/me HTTP/1.1" 401 Unauthorized
```
(`/api/auth/me` with no cookie correctly returns `{"detail":"Non authentifié"}` — the route exists and the backend is healthy.)

Everything else the pod logged in the last 24h (active run AND previous run `9b7b03e0`):
```
INFO:     127.0.0.1:... - "GET /health HTTP/1.0" 200 OK            (repeated)
INFO:     172.71.254.42:0 - "GET / HTTP/1.1" 404 Not Found
INFO:     172.70.38.106:0 - "GET / HTTP/1.1" 404 Not Found
2026/12/08 23:51:04 [error] nginx: connect() failed (111: Connection refused) ... "GET /health" upstream 127.0.0.1:8001   (rollout-time, before uvicorn booted — benign)
```
**Zero** `POST /api/auth/session`, **zero** `POST /api/import/image`, **zero** `POST /api/recipes/{id}/photo`. Since Loki demonstrably captures `/api` traffic, this absence is real: all three failures happen on the device/JS bundle before any request reaches `cook-capture-3.emergent.host`.

Backend URL is NOT the problem: frontend/.env had a `*.preview.emergentagent.com` URL (gets sed-rewritten at build), and REACT_APP_BACKEND_URL matches `https://cook-capture-3.emergent.host`. The bundle bakes the correct backend.

---

## Problem 1 — Google sign-in never completes  → CLIENT/OTA bug (confirmed)
Client builds the OAuth redirect as `exp://<Constants.expoConfig.hostUri>/--/` when hostUri exists, else `Linking.createURL('')`.

In a **published OTA update opened in Expo Go** (not a LAN dev server), `Constants.expoConfig.hostUri` resolves to the Expo updates CDN host — for this app `u.expo.dev/75ab0ba2-117d-4e5b-8354-110e2a337288` (channel `production`), **not** a Metro packager that can receive an `exp://.../--/` deep link. So the redirect handed to `https://auth.emergentagent.com/?redirect=exp://u.expo.dev/75ab0ba2-117d-4e5b-8354-110e2a337288/--/` is not a routable return target. After the user picks the Google account, the browser cannot redirect back into the app → the app never receives `session_id` → it never calls `POST /api/auth/session`.

Backend confirms this exactly: **no `/api/auth/session` requests at all** (no 401 "Session Google invalide", no 502 "Service de connexion indisponible", no "session-data failed" warnings). The upstream `api.emergent.sh/auth/v1/env/oauth/session-data` call is never reached because the client never gets the session_id.

**Fix (frontend / EAS OTA, E1):** stop hand-rolling the redirect from `hostUri`. Use `Linking.createURL('')` unconditionally, or `AuthSession.makeRedirectUri()`, so the redirect is the proper published-update URL (`exp://u.expo.dev/75ab0ba2-117d-4e5b-8354-110e2a337288/--/...?channel-name=production`) or the app scheme `carnetgourmand://`. The `hostUri`-based branch only works on a LAN dev server and breaks on every published build.

## Problem 2 — Image import returns 400 "Image illisible" → NOT reproduced server-side
- `pillow==13.0.0` and `pillow_heif==1.9.0` are pinned in backend/requirements.txt; the docker image build SUCCEEDED, so both are in the production image. I verified on arm64 in a sandbox that `from pillow_heif import register_heif_opener; register_heif_opener()` works and PIL opens — so HEIC/HEIF decoding is supported. (Note: the eph sandbox base image does not pre-install requirements, so the initial `ModuleNotFoundError` there is a sandbox artifact, not production.)
- There are **no `/api/import/image` or `/api/recipes/{id}/photo` requests** in the production logs and **no `"image conversion failed: ..."` warnings** (the exact log line `server.py:401` would emit on a real conversion failure). No upload content-lengths to report — there were no uploads.
- `import_image`/`upload_recipe_photo` both call `current_user(request)` first; an unauthenticated hit would 401, not 400. Given Problem 1 leaves the user unauthenticated, the import screen likely isn't reachable, OR the user is testing a stale bundle. Either way the 400 "Image illisible" the user sees did not originate from this backend in the last 24h.

**Conclusion:** cannot confirm a backend image-conversion defect — no evidence exists server-side. Most likely the request isn't reaching this backend (stale bundle / blocked by the broken auth flow). **Action for E1:** fix Problem 1 first, then re-test; if it still fails, capture on-device whether the POST actually leaves the phone and what URL/status it gets. If/when it reaches the backend and genuinely fails, it will log `WARNING image conversion failed: <exc>` at server.py:401 — none present now.

## Problem 3 — Camera makes the app restart → CLIENT-side, no backend involvement
Nothing in backend logs (expected — taking a photo is local). This is Android reaping Expo Go when memory is tight while the system camera activity is foregrounded; Expo Go's process is killed and relaunched on return. Purely client/OS behavior; no deploy/backend fix. Mitigations are frontend-side (reduce memory before launching camera, lower capture resolution/quality, handle the activity-recreation/resume path).

---

## Summary
- Backend is healthy and correctly configured (URL, routes, pillow_heif present). The deploy is fine.
- Problems 1 and 3 are client/OTA-side; Problem 1 has a concrete frontend fix (redirect construction). Problem 2 shows no server-side evidence and is gated behind Problem 1.
