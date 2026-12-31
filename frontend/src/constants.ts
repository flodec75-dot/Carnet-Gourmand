/** Valeurs partagées par plusieurs écrans. Celles du serveur sont dans backend/config.py. */

export const CATEGORIES = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"];

/** Abonnement Pro. false : tout est ouvert à tous. Même réglage dans backend/config.py. */
export const SUBSCRIPTIONS_ENABLED = false;

/** Imports par l'IA offerts avec la formule gratuite. La saisie manuelle est toujours gratuite. */
export const FREE_AI_IMPORTS = 5;

/** Caractères par import de texte. Même valeur que MAX_IMPORT_TEXT dans backend/config.py. */
export const MAX_IMPORT_TEXT = 100_000;

/** Photos par import : les pages d'une même recette. Même valeur que MAX_PHOTOS dans backend/config.py. */
export const MAX_PHOTOS = 8;

/** Image affichée quand une recette n'a ni photo ni catégorie connue. */
export const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1559811814-e2c57b5e69df?crop=entropy&cs=srgb&fm=jpg&q=70&w=900";

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?crop=entropy&cs=srgb&fm=jpg&q=70&w=900`;

/** Image par défaut de chaque catégorie. */
export const CATEGORY_IMAGES: Record<string, string> = {
  "Apéritif": unsplash("1541529086526-db283c563270"),
  "Entrée": unsplash("1512621776951-a57141f2eefd"),
  Plat: unsplash("1504674900247-0877df9cc836"),
  Dessert: unsplash("1488477181946-6428a0291777"),
  Boisson: unsplash("1544145945-f90425340c7e"),
  "Petit-déjeuner": unsplash("1484723091739-30a097e8f929"),
};

/** Durée de garde dans la corbeille, en jours ; même valeur dans backend/config.py. */
export const TRASH_DAYS = 30;
