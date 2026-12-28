"""Corbeille : reprise pendant 30 jours, puis suppression définitive."""

import base64
from datetime import datetime, timedelta, timezone

from services.trash import erase_expired

U2 = {"Authorization": "Bearer tok2"}


def test_trash(run, db, stored, make_jpeg):
    async def s(c):
        async def titles(path="/api/recipes", **kw):
            return [r["title"] for r in (await c.get(path, **kw)).json()]

        def batch(action, *ids, **kw):
            return c.post("/api/recipes/batch", json={"recipe_ids": ids, "action": action}, **kw)

        async def age(rid, days):
            old = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            await db.recipes.update_one({"recipe_id": rid}, {"$set": {"deleted_at": old}})
        ids = []
        for title in "ABC":
            r = (await c.post("/api/recipes", json={"title": title, "ingredients": [{"name": "sel"}]})).json()
            assert r["deleted_at"] is None
            ids.append(r["recipe_id"])
            await c.post(f"/api/recipes/{ids[-1]}/photo-b64", json={"image_b64": base64.b64encode(make_jpeg()).decode()})
        a, b, k = ids
        # Recettes enregistrées avant l'arrivée de la corbeille : sans le champ deleted_at
        await db.recipes.update_many({}, {"$unset": {"deleted_at": ""}})
        assert await titles() == ["C", "B", "A"]
        await c.post("/api/plan", json={"date": "2026-01-05", "meal": "midi", "recipe_id": a})

        assert (await c.delete(f"/api/recipes/{a}")).json() == {"ok": True}
        assert (await batch("delete", b, a)).json() == {"count": 1}  # a y est déjà : sa date ne change pas
        assert await titles() == ["C"] and await titles("/api/recipes/trash") == ["B", "A"] and len(stored) == 3
        # Une recette dans la corbeille n'apparaît nulle part et ne se modifie pas
        for call in (c.get(f"/api/recipes/{a}"), c.patch(f"/api/recipes/{a}", json={"title": "X"}), c.delete(f"/api/recipes/{a}"),
                     c.post(f"/api/shopping/from-recipe/{a}", json={}), c.post("/api/plan", json={"date": "2026-01-05", "meal": "soir", "recipe_id": a})):
            assert (await call).status_code == 404
        assert (await batch("favorite", a)).json() == {"count": 0}
        assert (await c.get("/api/plan?start=2026-01-05")).json() == []
        assert (await c.post("/api/shopping/from-plan", json={"start": "2026-01-05"})).json()["added"] == 0
        photo = (await c.get("/api/recipes/trash")).json()[0]["image_url"]
        assert (await c.get(photo)).status_code == 200
        # Personne d'autre ne la voit, ne la reprend ni ne l'efface
        assert await titles("/api/recipes/trash", headers=U2) == []
        for action in ("restore", "purge"):
            assert (await batch(action, a, headers=U2)).json() == {"count": 0}
        assert (await c.get("/api/recipes/trash", headers={"Authorization": ""})).status_code == 401

        assert (await batch("restore", a, k)).json() == {"count": 1}
        assert await titles() == ["C", "A"] and len((await c.get("/api/plan?start=2026-01-05")).json()) == 1
        # « Supprimer définitivement » ne touche que la corbeille
        assert (await batch("purge", b, k)).json() == {"count": 1}
        assert await titles("/api/recipes/trash") == [] and await titles() == ["C", "A"] and len(stored) == 2

        await batch("delete", a, k)
        await age(a, 31)
        await age(k, 29)
        assert await titles("/api/recipes/trash", headers=U2) == [] and len(stored) == 2
        assert await titles("/api/recipes/trash") == ["C"] and len(stored) == 1
        await age(k, 31)
        await erase_expired()  # au démarrage du serveur, pour tout le monde
        assert await db.recipes.count_documents({}) == 0 and stored == {} and await db.files.count_documents({}) == 0
    run(s)
