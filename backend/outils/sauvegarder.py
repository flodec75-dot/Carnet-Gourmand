"""Sauvegarde la base dans un dossier daté : la formule gratuite de MongoDB Atlas n'en fait pas.

Depuis backend/ :
    python -m outils.sauvegarder            dans donnees/sauvegardes/
    python -m outils.sauvegarder --vers-r2  envoie aussi un fichier zip sur Cloudflare R2

Pour restaurer : python -m outils.importer_donnees donnees/sauvegardes/<date> --appliquer
Ces fichiers contiennent les comptes des utilisateurs : ne les partagez pas.
"""

import argparse
import asyncio
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from outils.fichiers import COLLECTIONS, write_collection
from services import storage


async def save(db, folder: Path) -> dict[str, int]:
    folder.mkdir(parents=True)
    counts = {}
    for name in COLLECTIONS:
        docs = await db[name].find({}, {"_id": 0}).to_list(None)
        write_collection(folder / f"{name}.json", docs)
        counts[name] = len(docs)
    return counts


def send_to_r2(folder: Path) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(shutil.make_archive(str(Path(tmp) / folder.name), "zip", folder))
        key = f"sauvegardes/{archive.name}"
        storage.put_object(key, archive.read_bytes(), "application/zip")
    return key


async def main() -> None:
    parser = argparse.ArgumentParser(description="Sauvegarde la base.")
    parser.add_argument("--vers-r2", action="store_true")
    parser.add_argument("--dossier", type=Path, default=Path("donnees/sauvegardes"))
    args = parser.parse_args()
    from database import client, db
    folder = args.dossier / datetime.now(timezone.utc).strftime("%Y-%m-%d_%H-%M-%S")
    counts = await save(db, folder)
    client.close()
    print(f"Sauvegardé dans {folder} :", ", ".join(f"{n} {name}" for name, n in counts.items()))
    if args.vers_r2:
        print("Envoyé sur R2 :", send_to_r2(folder))


if __name__ == "__main__":
    asyncio.run(main())
