"""Enregistre dans Cloudflare R2 les photos rangées dans <dossier>/photos/<recipe_id>.jpg. À relancer sans risque.

À faire après importer_donnees, depuis backend/ :
    python -m outils.importer_photos <dossier>

Une recette dont la photo a changé depuis la copie n'est pas touchée.
"""

import argparse
import asyncio
import sys
from pathlib import Path

from outils.fichiers import read_collection


async def send_photos(db, folder: Path) -> tuple[int, int, list[str]]:
    """Renvoie (envoyées, déjà faites ou modifiées, échecs)."""
    from services.photos import set_recipe_photo
    before = {r["recipe_id"]: r.get("image_url") for r in read_collection(folder / "recipes.json")}
    sent, skipped, failed = 0, 0, []
    for photo in sorted((folder / "photos").iterdir()):
        recipe = await db.recipes.find_one({"recipe_id": photo.stem}, {"_id": 0})
        if not recipe:
            failed.append(f"{photo.name} : recette absente de la base")
        elif recipe.get("image_url") != before.get(photo.stem):
            skipped += 1
        else:
            try:
                await set_recipe_photo({"user_id": recipe["user_id"]}, photo.stem, photo.read_bytes(), photo.name)
                sent += 1
            except Exception as exc:
                failed.append(f"{photo.name} : {getattr(exc, 'detail', exc)}")
    return sent, skipped, failed


async def main() -> None:
    parser = argparse.ArgumentParser(description="Envoie les photos des recettes vers Cloudflare R2.")
    parser.add_argument("dossier", type=Path)
    folder = parser.parse_args().dossier
    from database import client, db
    print(f"Photos pour la base « {db.name} » :")
    sent, skipped, failed = await send_photos(db, folder)
    client.close()
    print(f"  {sent} envoyée(s), {skipped} déjà faite(s), {len(failed)} échec(s)")
    for line in failed:
        print("  ÉCHEC :", line)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
