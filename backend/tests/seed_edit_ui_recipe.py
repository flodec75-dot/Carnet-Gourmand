# Seed / remove a TEST_ recipe for the edit-recipe UI test. Usage: python seed_edit_ui_recipe.py [add|del]
import sys
from datetime import datetime, timezone

from dotenv import dotenv_values
from pymongo import MongoClient

env = dotenv_values("/app/backend/.env")
db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
RID = "TEST_ui_edit_recipe"

if sys.argv[1] == "add":
    db.recipes.delete_one({"recipe_id": RID})
    db.recipes.insert_one({
        "recipe_id": RID, "user_id": "user_test01", "title": "TEST_Tarte UI", "description": "Desc orig",
        "source_type": "text", "servings": 4, "prep_time": 15, "cook_time": 30, "category": "Dessert",
        "ingredients": [{"quantity": 200, "unit": "g", "name": "farine"}, {"quantity": 2, "unit": "", "name": "oeufs"}],
        "steps": ["Etape A", "Etape B", "Etape C"], "favorite": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    print("added", RID)
else:
    print(db.recipes.find_one({"recipe_id": RID}, {"_id": 0}))
    db.recipes.delete_one({"recipe_id": RID})
    print("deleted", RID)
