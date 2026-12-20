/** Valeurs partagées par plusieurs écrans. Celles du serveur sont dans backend/config.py. */

export const CATEGORIES = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"];

/** Imports par l'IA offerts avec la formule gratuite. La saisie manuelle est toujours gratuite. */
export const FREE_AI_IMPORTS = 5;

/** Photos par import : les pages d'une même recette. Même valeur que MAX_PHOTOS dans backend/config.py. */
export const MAX_PHOTOS = 8;

/** Image affichée quand une recette n'a pas de photo. */
export const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1559811814-e2c57b5e69df?crop=entropy&cs=srgb&fm=jpg&q=70&w=900";
