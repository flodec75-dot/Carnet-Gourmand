"""Réglages de l'application : variables d'environnement et constantes."""

import logging
from pathlib import Path

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

# Mêmes listes dans l'app : frontend/src/constants.ts
CATEGORIES = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"]
MEALS = ("midi", "soir")

# Abonnement Pro. False : tout est ouvert à tous. Même réglage dans frontend/src/constants.ts
SUBSCRIPTIONS_ENABLED = False
FREE_AI_IMPORTS = 5  # même valeur que FREE_AI_IMPORTS dans frontend/src/constants.ts

# Garde-fous contre les abus, car chaque import a un coût (valables pour tout le monde)
AI_IMPORTS_PER_MINUTE = 10
AI_IMPORTS_PER_DAY = 100
AI_IMPORTS_PER_DAY_TOTAL = 1000  # toute l'app réunie : borne la dépense même si quelqu'un crée plusieurs comptes
PHOTOS_PER_DAY = 200  # photos de recettes envoyées, par personne
RECIPES_PER_DAY = 300  # recettes créées à la main, par personne

TRASH_DAYS = 30  # durée de garde dans la corbeille ; même valeur dans frontend/src/constants.ts

MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_IMAGE_PIXELS = 50_000_000  # une petite image piégée peut occuper énormément de mémoire une fois ouverte
STORED_PHOTO_SIDE = 1280  # plus grand côté, en pixels, des photos de recettes enregistrées (format WebP)
PROFILE_PHOTO_SIDE = 512  # idem pour les photos de profil
MAX_IMPORT_TEXT = 100_000  # caractères par import de texte ; même valeur dans frontend/src/constants.ts
MAX_PHOTOS = 8  # par import ; même valeur dans frontend/src/constants.ts
