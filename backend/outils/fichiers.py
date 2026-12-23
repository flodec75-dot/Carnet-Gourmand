"""Lecture et écriture des collections MongoDB dans des fichiers JSON."""

import json
from pathlib import Path

from bson import json_util

# Collection -> champ qui identifie chaque document. Les sessions ne sont pas reprises : chacun se reconnecte.
COLLECTIONS = {"users": "user_id", "recipes": "recipe_id", "shopping": "item_id", "meal_plan": "entry_id", "files": "id"}


def read_collection(path: Path) -> list[dict]:
    """Accepte une liste JSON, un document par ligne, ou une liste rangée sous une clé comme « documents »."""
    text = path.read_text(encoding="utf-8-sig").strip()
    if not text:
        return []
    try:
        data = json_util.loads(text)
    except json.JSONDecodeError:
        data = [json_util.loads(line) for line in text.splitlines() if line.strip()]
    if isinstance(data, dict):
        lists = [v for v in data.values() if isinstance(v, list)]
        data = lists[0] if len(lists) == 1 else [data]
    if not all(isinstance(d, dict) for d in data):
        raise ValueError(f"{path.name} : format non reconnu")
    return data


def write_collection(path: Path, docs: list[dict]) -> None:
    path.write_text("[\n" + ",\n".join(json_util.dumps(d, ensure_ascii=False) for d in docs) + "\n]\n", encoding="utf-8")
