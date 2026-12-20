"""Point d'entrée du serveur : assemble les routes. Voir README.md pour l'organisation du code."""

import asyncio
import logging
import sys
from contextlib import suppress
from pathlib import Path

# Permet de lancer aussi bien `server:app` depuis backend/ que `backend.server:app` depuis la racine.
sys.path.insert(0, str(Path(__file__).parent))

from fastapi import APIRouter, FastAPI  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402

from clerk_auth import clerk_router  # noqa: E402
from database import client, ensure_indexes  # noqa: E402
from routes import auth, google_handoff, imports, photos, plan, recipes, shopping  # noqa: E402
from services.subscription import revenuecat_key  # noqa: E402

logger = logging.getLogger(__name__)

app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api = APIRouter(prefix="/api")
for module in (auth, google_handoff, imports, recipes, photos, shopping, plan):
    api.include_router(module.router)
app.include_router(api)
app.include_router(clerk_router)  # /api/clerk/config et /api/__clerk/*

# Aucun cookie n'est utilisé : un autre site ne peut pas agir au nom de l'utilisateur connecté.
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def start_index_build():
    if not revenuecat_key():
        logger.warning("REVENUECAT_SECRET_KEY is not set: Pro limits are NOT enforced by the server")
    app.state.index_task = asyncio.create_task(ensure_indexes())


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
