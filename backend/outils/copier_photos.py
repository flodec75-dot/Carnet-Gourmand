"""Copie les photos du stockage d'Emergent vers Cloudflare R2, sous le même nom. À relancer sans risque.

À faire après importer_donnees, tant qu'Emergent est actif. Depuis backend/ :
    python -m outils.copier_photos

Demande EMERGENT_STORAGE_KEY et les réglages R2_... dans .env.
"""

import asyncio
import os
import sys

import httpx
from botocore.exceptions import ClientError

from services import storage

EMERGENT_URL = "https://integrations.emergentagent.com"


def already_copied(path: str) -> bool:
    try:
        return storage.r2().head_object(Bucket=os.environ["R2_BUCKET"], Key=path)["ContentLength"] > 0
    except ClientError as exc:
        if exc.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return False
        raise


async def copy_all(db, client: httpx.AsyncClient) -> tuple[int, int, list[str]]:
    """Renvoie (copiées, déjà présentes, échecs)."""
    base = (os.environ.get("INTEGRATION_PROXY_URL") or EMERGENT_URL).rstrip("/") + "/objstore/api/v1/storage/objects/"
    copied, present, failed = 0, 0, []
    async for doc in db.files.find({"is_deleted": {"$ne": True}}, {"_id": 0}):
        path = doc["storage_path"]
        try:
            if await asyncio.to_thread(already_copied, path):
                present += 1
                continue
            r = await client.get(base + path, headers={"X-Storage-Key": os.environ["EMERGENT_STORAGE_KEY"]})
            r.raise_for_status()
            if not r.content or (doc.get("size") and doc["size"] != len(r.content)):
                raise ValueError(f"taille inattendue ({len(r.content)} octets)")
            await asyncio.to_thread(storage.put_object, path, r.content, doc.get("content_type") or "image/jpeg")
            copied += 1
        except Exception as exc:
            failed.append(f"{path} : {exc}")
    return copied, present, failed


async def main() -> None:
    from database import client as mongo, db
    async with httpx.AsyncClient(timeout=60) as client:
        copied, present, failed = await copy_all(db, client)
    mongo.close()
    print(f"{copied} photo(s) copiée(s), {present} déjà présente(s), {len(failed)} échec(s).")
    for line in failed:
        print("  ÉCHEC :", line)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
