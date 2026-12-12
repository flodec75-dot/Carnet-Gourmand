# Carnet Gourmand — PRD

## Original problem statement
"Créer une application mobile : je voudrais une application mobile qui permette de récupérer les recettes de sites internet, de publication Facebook ou instagram. les mettre en forme pour pouvoir les faire ensuite"

User choices: import via link, pasted text, screenshot/photo; servings adjuster, step-by-step cook mode, categories & favorites; Google login.

## Architecture
- Expo Router app (French UI), tabs: Recettes / Importer / Profil; stack: recipe/[id], cook/[id] (fullscreen modal)
- FastAPI + MongoDB (users, user_sessions, recipes); Emergent-managed Google auth (Bearer token)
- AI extraction: gpt-5.4 via Emergent LLM key (text, page content/JSON-LD, image vision)

## Implemented (2026-12-07)
- Google sign-in, session restore, logout
- Import by URL (JSON-LD/og tags + page text, SSRF guard), pasted text, photo/screenshot (camera with permission flow / gallery)
- Library: search, filter chips (Tous, Favoris, categories), 2-column cards, pull-to-refresh
- Recipe detail: hero, times, category change, favorite, servings scaling, steps, source link, delete
- Cook mode: one step at a time, big text, ingredients sheet, keep-awake (native)

## Fixes (2026-12-07)
- Phone Google sign-in hardened: late 401s no longer wipe a new session, stale launch session_id never resent, Android deep-link wait, offline keeps session, queries refetch after sign-in

## Edit recipe (2026-12-07)
- Edit screen /edit/[id]: title, description, servings, times, ingredients (add/remove), steps (add/remove/reorder); PATCH /api/recipes/{id} extended
- Expo Go Google redirect fixed (exp://hostUri/--/)

## Own recipes (2026-12-08)
- POST /api/recipes (source_type manual); Import tab 'Saisir ma propre recette' -> /edit/new; category picker in form

## Photo, share card, share-to-app (2026-12-08)
- Recipe photo via Emergent object storage (POST /api/recipes/{id}/photo, GET /api/files/{path} with Bearer or ?auth=); old file soft-deleted on replace/delete
- Share screen /share/[id]: image card (view-shot + expo-sharing, native) + text share
- expo-share-intent: receive links/text/images from other apps -> Import tab prefilled (native build only)

## Subscription (2026-12-09)
- RevenueCat (proj9659c877) entitlement pro, $rc_monthly 9.99 / $rc_annual 79.99; src/revenuecat.tsx, /paywall, quota banner on Import, plan card on Profile
- Free plan: 5 AI imports (counter users.ai_imports via GET /api/usage, client-side gating); manual entry free

## Pro features (2026-12-09)
- Prices 2.99€/mois, 24.99€/an, 7-day trial (RevenueCat products upsert)
- Notes per recipe (Recipe.notes), Meal plan tab (/api/plan, midi/soir, week view, picker), Shopping tab (Pro-only; /api/shopping, from-recipe scaled, from-plan, merge same name+unit, clear checked)
- Tabs: Recettes, Importer, Planning, Courses; Profile moved to /profile (avatar in library header)

## Image import fix (2026-12-09)
- HEIC support (pillow-heif), to_jpeg in thread; device-side JPEG re-encode (expo-image-manipulator, src/utils/image.ts prepareImage); photo-sheet hides Modal before iOS picker; picker try/catch errors

## Auth + device fixes (2026-12-09)
- Google redirect in published Expo Go (hostUri u.expo.dev) uses Linking.createURL (deployer RCA)
- Email+password (/api/auth/register|login, bcrypt, 30-day sessions); Google sign-in on same email drops unverified password + sessions
- Phone SMS via Emergent Clerk (/login-phone, Clerk session exchanged at /api/auth/clerk for app session)
- In-app camera (expo-camera CameraModal) replaces system camera; native upload no longer re-wraps Blob

## Google native hand-off (2026-12-09)
- Native Google login redirects to backend /api/auth/return (nonce) -> /api/auth/handoff; app polls /api/auth/handoff/claim. Avoids Expo Go deep-link issue (deployer RCA: zero /auth/session calls in prod)

## Account features (2026-12-09)
- Forgot password: /api/auth/forgot (6-digit code via Emergent managed email, 60s + 5/day per address, no enumeration) + /api/auth/reset; screen /login-reset
- Delete account: DELETE /api/auth/account (data removed, files soft-deleted, Clerk user removed); profile button + confirm dialog
- Category default images (recipeImageSource(url, category))

## Beta access (2026-12-09)
- BETA_CODE env (backend/.env, copied to prod on deploy); POST /api/beta/redeem -> users.beta_until +90d; /api/usage beta flag; usePro() (src/pro.ts) = RevenueCat OR beta

## Backlog
- P1: edit recipe text/ingredients manually; store uploaded photo as recipe image (object storage)
- P1: share-sheet import from Instagram/Facebook apps (needs native build)
- P2: shopping list, timers in cook mode, recipe sharing
