"""Copie dans la nouvelle base les fichiers JSON téléchargés depuis Emergent (ou une sauvegarde).

Depuis backend/, avec un fichier .env rempli :
    python -m outils.importer_donnees donnees/emergent              vérifie seulement, n'écrit rien
    python -m outils.importer_donnees donnees/emergent --appliquer  copie dans la base DB_NAME

Le dossier contient users.json, recipes.json, shopping.json, meal_plan.json et files.json.
"""

import argparse
import asyncio
import sys
from collections import Counter
from pathlib import Path

from outils.fichiers import COLLECTIONS, read_collection

FILES_PREFIX = "/api/files/"


def load_folder(folder: Path) -> dict[str, list[dict]]:
    missing = [name for name in COLLECTIONS if not (folder / f"{name}.json").exists()]
    if missing:
        raise SystemExit("Fichiers manquants : " + ", ".join(f"{m}.json" for m in missing) + ". Pour une collection vide, mettez un fichier contenant [].")
    return {name: read_collection(folder / f"{name}.json") for name in COLLECTIONS}


def check(data: dict[str, list[dict]]) -> tuple[list[str], list[str]]:
    """Renvoie (erreurs qui bloquent la copie, points à regarder)."""
    errors, notes = [], []
    for name, key in COLLECTIONS.items():
        ids = Counter(d.get(key) for d in data[name])
        if ids.pop(None, 0):
            errors.append(f"{name} : des documents n'ont pas de « {key} »")
        if any(n > 1 for n in ids.values()):
            errors.append(f"{name} : le même « {key} » apparaît plusieurs fois")
    emails = Counter(u["email"] for u in data["users"] if u.get("email"))
    if any(n > 1 for n in emails.values()):
        errors.append("users : une même adresse e-mail est utilisée par plusieurs comptes")
    users = {u.get("user_id") for u in data["users"]}
    recipes = Counter(r.get("user_id") for r in data["recipes"])
    orphans = sum(n for uid, n in recipes.items() if uid not in users)
    if orphans:
        notes.append(f"{orphans} recette(s) sans compte correspondant")
    for u in data["users"]:
        if not u.get("email"):
            notes.append(f"compte créé par SMS, sans autre connexion possible : {u.get('user_id')} ({recipes[u.get('user_id')]} recette(s))")
    if data["users"] and not any(u.get("password_hash") for u in data["users"]):
        notes.append("aucun mot de passe dans users.json : si des personnes se connectent par e-mail, l'export est incomplet")
    known = {f.get("storage_path") for f in data["files"] if not f.get("is_deleted")}
    lost = sum((r.get("image_url") or "").startswith(FILES_PREFIX) and r["image_url"][len(FILES_PREFIX):] not in known for r in data["recipes"])
    if lost:
        notes.append(f"{lost} recette(s) dont la photo n'est pas dans files.json")
    return errors, notes


async def write(db, data: dict[str, list[dict]]) -> None:
    """Copie tout dans une base vide, puis compare les nombres."""
    for name in COLLECTIONS:
        if await db[name].count_documents({}):
            raise SystemExit(f"La base contient déjà des données ({name}). Rien n'a été écrit : choisissez un autre DB_NAME.")
    for name, docs in data.items():
        if docs:
            await db[name].insert_many([{k: v for k, v in d.items() if k != "_id"} for d in docs])
        count = await db[name].count_documents({})
        print(f"  {name} : {count} / {len(docs)}")
        if count != len(docs):
            raise SystemExit(f"Copie incomplète pour {name}.")


async def main() -> None:
    parser = argparse.ArgumentParser(description="Copie les données exportées dans la nouvelle base.")
    parser.add_argument("dossier", type=Path)
    parser.add_argument("--appliquer", action="store_true", help="écrire réellement dans la base")
    args = parser.parse_args()
    data = load_folder(args.dossier)
    print("Lu :", ", ".join(f"{len(docs)} {name}" for name, docs in data.items()))
    errors, notes = check(data)
    for line in notes:
        print("  À regarder :", line)
    for line in errors:
        print("  ERREUR :", line)
    if errors:
        sys.exit(1)
    if not args.appliquer:
        print("Vérification terminée, rien n'a été écrit. Ajoutez --appliquer pour copier.")
        return
    from database import client, db, ensure_indexes
    print(f"Copie dans la base « {db.name} » :")
    await write(db, data)
    await ensure_indexes()
    client.close()
    print("Copie terminée.")


if __name__ == "__main__":
    asyncio.run(main())
