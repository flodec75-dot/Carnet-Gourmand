# Iteration 14: personal notes, shopping list, meal plan endpoints (+ user isolation)
import os
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or dotenv_values("/app/frontend/.env")["EXPO_PUBLIC_BACKEND_URL"]
API = f"{BASE_URL.strip(chr(34)).rstrip('/')}/api"
H = {"Authorization": "Bearer test_session_token_123"}
OTHER_UID, OTHER_TOK = "TEST_it14_other", "test_session_TEST_it14_other"
H2 = {"Authorization": f"Bearer {OTHER_TOK}"}
env = dotenv_values("/app/backend/.env")
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]

STATE = {"recipes": [], "shopping": [], "plan": []}


@pytest.fixture(scope="module", autouse=True)
def module_env():
    db.users.update_one({"user_id": OTHER_UID}, {"$set": {"user_id": OTHER_UID, "email": "test_it14_other@example.com",
                        "name": OTHER_UID, "created_at": datetime.now(timezone.utc)}}, upsert=True)
    db.user_sessions.update_one({"session_token": OTHER_TOK}, {"$set": {"session_token": OTHER_TOK, "user_id": OTHER_UID,
                                "expires_at": datetime.now(timezone.utc) + timedelta(hours=2)}}, upsert=True)
    pre_ids = {d["item_id"] for d in db.shopping.find({"user_id": "user_test01"}, {"item_id": 1})}
    STATE["pre_shopping"] = pre_ids
    yield
    for rid in STATE["recipes"]:
        requests.delete(f"{API}/recipes/{rid}", headers=H, timeout=30)
    for eid in STATE["plan"]:
        db.meal_plan.delete_one({"entry_id": eid})
    # delete only shopping items created during this run (by id)
    for d in db.shopping.find({"user_id": "user_test01"}, {"item_id": 1}):
        if d["item_id"] not in pre_ids:
            db.shopping.delete_one({"item_id": d["item_id"]})
    db.shopping.delete_many({"user_id": OTHER_UID})
    db.meal_plan.delete_many({"user_id": OTHER_UID})
    db.user_sessions.delete_one({"session_token": OTHER_TOK})
    db.users.delete_one({"user_id": OTHER_UID})


def mk_recipe(title, servings=4, ings=None):
    r = requests.post(f"{API}/recipes", headers=H, timeout=30, json={
        "title": title, "servings": servings,
        "ingredients": ings if ings is not None else [
            {"quantity": 200, "unit": "g", "name": "TEST_farine"},
            {"quantity": 2, "unit": "", "name": "TEST_oeufs"},
            {"quantity": None, "unit": "", "name": "TEST_sel"}],
        "steps": ["Mélanger"]})
    assert r.status_code == 200, r.text
    STATE["recipes"].append(r.json()["recipe_id"])
    return r.json()


def shop():
    r = requests.get(f"{API}/shopping", headers=H, timeout=30)
    assert r.status_code == 200
    return [i for i in r.json() if i["item_id"] not in STATE["pre_shopping"]]


class TestNotes:
    # notes persist via PATCH and are returned by GET; can be cleared
    def test_notes_persist_and_clear(self):
        rec = mk_recipe("TEST_it14 notes")
        assert rec["notes"] == ""
        r = requests.patch(f"{API}/recipes/{rec['recipe_id']}", headers=H, json={"notes": "Moins de sucre"}, timeout=30)
        assert r.status_code == 200 and r.json()["notes"] == "Moins de sucre"
        g = requests.get(f"{API}/recipes/{rec['recipe_id']}", headers=H, timeout=30).json()
        assert g["notes"] == "Moins de sucre"
        r = requests.patch(f"{API}/recipes/{rec['recipe_id']}", headers=H, json={"notes": ""}, timeout=30)
        g = requests.get(f"{API}/recipes/{rec['recipe_id']}", headers=H, timeout=30).json()
        assert g["notes"] == "", f"clearing notes failed: {g['notes']!r}"

    def test_notes_too_long(self):
        rec = mk_recipe("TEST_it14 notes long")
        r = requests.patch(f"{API}/recipes/{rec['recipe_id']}", headers=H, json={"notes": "x" * 5001}, timeout=30)
        assert r.status_code == 422


class TestShopping:
    # manual add, toggle, delete, clear-checked
    def test_manual_crud(self):
        r = requests.post(f"{API}/shopping", headers=H, json={"name": "  TEST_it14 pain  "}, timeout=30)
        assert r.status_code == 200
        it = r.json()
        assert it["name"] == "TEST_it14 pain" and it["checked"] is False and "_id" not in it
        assert any(i["item_id"] == it["item_id"] for i in shop())
        r = requests.patch(f"{API}/shopping/{it['item_id']}", headers=H, json={"checked": True}, timeout=30)
        assert r.status_code == 200 and r.json()["checked"] is True
        assert next(i for i in shop() if i["item_id"] == it["item_id"])["checked"] is True
        r = requests.delete(f"{API}/shopping/{it['item_id']}", headers=H, timeout=30)
        assert r.status_code == 200
        assert not any(i["item_id"] == it["item_id"] for i in shop())
        assert requests.delete(f"{API}/shopping/{it['item_id']}", headers=H, timeout=30).status_code == 404

    def test_empty_name_rejected(self):
        assert requests.post(f"{API}/shopping", headers=H, json={"name": ""}, timeout=30).status_code == 422
        assert requests.post(f"{API}/shopping", headers=H, json={"name": "   "}, timeout=30).status_code in (400, 422)

    def test_from_recipe_scales_and_merges(self):
        rec = mk_recipe("TEST_it14 crepes", servings=4)
        r = requests.post(f"{API}/shopping/from-recipe/{rec['recipe_id']}", headers=H, json={"servings": 8}, timeout=30)
        assert r.status_code == 200 and r.json()["added"] == 3
        items = {i["name"]: i for i in shop() if i["recipe_id"] == rec["recipe_id"]}
        assert items["TEST_farine"]["quantity"] == 400 and items["TEST_farine"]["unit"] == "g"
        assert items["TEST_oeufs"]["quantity"] == 4
        assert items["TEST_sel"]["quantity"] is None
        assert items["TEST_farine"]["recipe_title"] == "TEST_it14 crepes"
        # second add at default servings merges into the same unchecked rows
        r = requests.post(f"{API}/shopping/from-recipe/{rec['recipe_id']}", headers=H, json={}, timeout=30)
        assert r.status_code == 200
        farine = [i for i in shop() if i["name"].lower() == "test_farine" and not i["checked"]]
        assert len(farine) == 1 and farine[0]["quantity"] == 600
        # checked item is not merged into
        requests.patch(f"{API}/shopping/{farine[0]['item_id']}", headers=H, json={"checked": True}, timeout=30)
        requests.post(f"{API}/shopping/from-recipe/{rec['recipe_id']}", headers=H, json={"servings": 2}, timeout=30)
        farine = [i for i in shop() if i["name"].lower() == "test_farine"]
        assert len(farine) == 2
        assert sorted(i["quantity"] for i in farine) == [100, 600]
        r = requests.post(f"{API}/shopping/clear-checked", headers=H, timeout=30)
        assert r.status_code == 200 and r.json()["deleted"] >= 1
        assert not any(i["checked"] for i in shop())

    def test_from_recipe_bad_servings(self):
        rec = mk_recipe("TEST_it14 bad servings")
        r = requests.post(f"{API}/shopping/from-recipe/{rec['recipe_id']}", headers=H, json={"servings": 0}, timeout=30)
        assert r.status_code == 422

    def test_isolation(self):
        rec = mk_recipe("TEST_it14 iso")
        it = requests.post(f"{API}/shopping", headers=H, json={"name": "TEST_it14 iso item"}, timeout=30).json()
        assert requests.patch(f"{API}/shopping/{it['item_id']}", headers=H2, json={"checked": True}, timeout=30).status_code == 404
        assert requests.delete(f"{API}/shopping/{it['item_id']}", headers=H2, timeout=30).status_code == 404
        assert requests.post(f"{API}/shopping/from-recipe/{rec['recipe_id']}", headers=H2, json={}, timeout=30).status_code == 404
        assert requests.get(f"{API}/shopping", headers=H2, timeout=30).json() == []
        assert requests.get(f"{API}/shopping", timeout=30).status_code == 401


class TestPlan:
    # add/list/delete plan entries, validation, from-plan, deleted recipes hidden
    def test_plan_flow(self):
        rec = mk_recipe("TEST_it14 plan", ings=[{"quantity": 1, "unit": "kg", "name": "TEST_pommes"}])
        start = "2030-01-07"
        r = requests.post(f"{API}/plan", headers=H, json={"date": "2030-01-08", "meal": "soir", "recipe_id": rec["recipe_id"]}, timeout=30)
        assert r.status_code == 200
        e = r.json()
        STATE["plan"].append(e["entry_id"])
        assert e["recipe_title"] == "TEST_it14 plan" and e["meal"] == "soir" and "_id" not in e
        lst = requests.get(f"{API}/plan", headers=H, params={"start": start, "days": 7}, timeout=30).json()
        assert any(x["entry_id"] == e["entry_id"] for x in lst)
        # outside the window
        lst2 = requests.get(f"{API}/plan", headers=H, params={"start": "2030-01-09", "days": 7}, timeout=30).json()
        assert not any(x["entry_id"] == e["entry_id"] for x in lst2)
        # title sync after recipe rename
        requests.patch(f"{API}/recipes/{rec['recipe_id']}", headers=H, json={"title": "TEST_it14 plan renamed"}, timeout=30)
        lst = requests.get(f"{API}/plan", headers=H, params={"start": start, "days": 7}, timeout=30).json()
        assert next(x for x in lst if x["entry_id"] == e["entry_id"])["recipe_title"] == "TEST_it14 plan renamed"
        # from-plan
        r = requests.post(f"{API}/shopping/from-plan", headers=H, json={"start": start, "days": 7}, timeout=30)
        assert r.status_code == 200 and r.json()["added"] >= 1 and r.json()["recipes"] >= 1
        assert any(i["name"] == "TEST_pommes" and i["quantity"] == 1 for i in shop())
        assert requests.post(f"{API}/shopping/from-plan", headers=H, json={"start": "bad"}, timeout=30).status_code == 400
        # isolation
        assert requests.delete(f"{API}/plan/{e['entry_id']}", headers=H2, timeout=30).status_code == 404
        assert requests.post(f"{API}/plan", headers=H2, json={"date": "2030-01-08", "meal": "midi", "recipe_id": rec["recipe_id"]}, timeout=30).status_code == 404
        # delete
        assert requests.delete(f"{API}/plan/{e['entry_id']}", headers=H, timeout=30).status_code == 200
        lst = requests.get(f"{API}/plan", headers=H, params={"start": start, "days": 7}, timeout=30).json()
        assert not any(x["entry_id"] == e["entry_id"] for x in lst)
        assert requests.delete(f"{API}/plan/{e['entry_id']}", headers=H, timeout=30).status_code == 404

    @pytest.mark.parametrize("body", [{"date": "2030-01-08", "meal": "matin"}, {"date": "08/01/2030", "meal": "midi"}, {"date": "2030-13-40", "meal": "midi"}])
    def test_plan_validation(self, body):
        rec = mk_recipe("TEST_it14 val")
        r = requests.post(f"{API}/plan", headers=H, json={**body, "recipe_id": rec["recipe_id"]}, timeout=30)
        assert r.status_code == 400

    def test_plan_bad_start(self):
        assert requests.get(f"{API}/plan", headers=H, params={"start": "nope"}, timeout=30).status_code == 400

    def test_deleted_recipe_hidden(self):
        rec = mk_recipe("TEST_it14 del")
        e = requests.post(f"{API}/plan", headers=H, json={"date": "2030-02-04", "meal": "midi", "recipe_id": rec["recipe_id"]}, timeout=30).json()
        STATE["plan"].append(e["entry_id"])
        requests.delete(f"{API}/recipes/{rec['recipe_id']}", headers=H, timeout=30)
        lst = requests.get(f"{API}/plan", headers=H, params={"start": "2030-02-01", "days": 7}, timeout=30).json()
        assert not any(x["entry_id"] == e["entry_id"] for x in lst)
        # from-plan should report 0 recipes for a week with only a deleted recipe
        r = requests.post(f"{API}/shopping/from-plan", headers=H, json={"start": "2030-02-01", "days": 7}, timeout=30).json()
        assert r["added"] == 0
        assert r["recipes"] == 0, f"from-plan counts orphan entries of deleted recipes: {r}"
