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

## Backlog
- P1: edit recipe text/ingredients manually; store uploaded photo as recipe image (object storage)
- P1: share-sheet import from Instagram/Facebook apps (needs native build)
- P2: shopping list, timers in cook mode, recipe sharing
