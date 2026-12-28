"""Outils de sauvegarde et de restauration."""

import json

import pytest

from outils import importer_donnees, sauvegarder
from outils.fichiers import read_collection

DATA = {
    "users": [{"_id": {"$oid": "65a000000000000000000001"}, "user_id": "a", "email": "a@b.fr", "password_hash": "h"},
              {"user_id": "tel", "email": None, "phone": "+336"}],
    "recipes": [{"recipe_id": "r1", "user_id": "a", "title": "Crêpes", "image_url": "/api/files/p/1.jpg"},
                {"recipe_id": "r2", "user_id": "tel", "title": "Tarte", "image_url": "/api/files/p/perdue.jpg"},
                {"recipe_id": "r3", "user_id": "parti", "title": "Soupe"}],
    "shopping": [], "meal_plan": [],
    "files": [{"id": "f1", "storage_path": "p/1.jpg", "size": 3, "is_deleted": False}, {"id": "f2", "storage_path": "p/2.jpg", "is_deleted": True}],
}


@pytest.fixture
def folder(tmp_path):
    for name, docs in DATA.items():
        (tmp_path / f"{name}.json").write_text(json.dumps(docs), encoding="utf-8")
    return tmp_path


async def empty(db):
    for name in DATA:
        await db[name].delete_many({})


def test_formats(tmp_path):
    f = tmp_path / "x.json"
    for text in ('[{"a": 1}, {"a": 2}]', '{"a": 1}\n{"a": 2}\n', '{"documents": [{"a": 1}, {"a": 2}], "total": 2}', '\ufeff[{"a": 1}, {"a": 2}]'):
        f.write_text(text, encoding="utf-8")
        assert read_collection(f) == [{"a": 1}, {"a": 2}]


def test_check_reports_problems(folder):
    data = importer_donnees.load_folder(folder)
    errors, notes = importer_donnees.check(data)
    assert errors == []
    text = " | ".join(notes)
    assert "tel (1 recette(s))" in text and "1 recette(s) sans compte" in text and "1 recette(s) dont la photo" in text
    data["users"].append({"user_id": "a", "email": "a@b.fr"})
    assert len(importer_donnees.check(data)[0]) == 2
    (folder / "files.json").unlink()
    with pytest.raises(SystemExit, match="files.json"):
        importer_donnees.load_folder(folder)


def test_import_save_restore(run, db, folder, tmp_path):
    async def s(c):
        await empty(db)
        await importer_donnees.write(db, importer_donnees.load_folder(folder))
        with pytest.raises(SystemExit, match="déjà des données"):
            await importer_donnees.write(db, importer_donnees.load_folder(folder))
        assert await db.recipes.count_documents({}) == 3
        saved = tmp_path / "sauvegarde"
        assert (await sauvegarder.save(db, saved))["recipes"] == 3
        await empty(db)
        await importer_donnees.write(db, importer_donnees.load_folder(saved))
        assert (await db.recipes.find_one({"recipe_id": "r1"}))["title"] == "Crêpes"
        assert (await db.users.find_one({"user_id": "a"}))["password_hash"] == "h"
    run(s)
