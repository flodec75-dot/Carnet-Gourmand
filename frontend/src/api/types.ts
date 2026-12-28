/** Forme des données échangées avec le serveur (voir backend/models/). */

export type Ingredient = { quantity: number | null; unit: string; name: string };
/** Partie d'une recette (« Pâte », « Crème »…). Une recette simple a une seule partie, sans nom. */
export type Section = { name: string; ingredients: Ingredient[]; steps: string[] };
export type Recipe = {
  recipe_id: string;
  title: string;
  description: string;
  image_url: string | null;
  source_url: string | null;
  source_type: "url" | "text" | "photo" | "manual";
  servings: number;
  prep_time: number | null;
  cook_time: number | null;
  category: string;
  sections: Section[];
  /** Toutes les parties mises bout à bout. */
  ingredients: Ingredient[];
  steps: string[];
  favorite: boolean;
  notes: string;
  created_at: string;
  /** Date de mise à la corbeille ; null pour une recette du carnet. */
  deleted_at?: string | null;
};
export type ShoppingItem = {
  item_id: string;
  name: string;
  quantity: number | null;
  unit: string;
  recipe_id: string | null;
  recipe_title: string | null;
  checked: boolean;
};
export type PlanEntry = {
  entry_id: string;
  date: string;
  meal: "midi" | "soir";
  recipe_id: string;
  recipe_title: string;
  image_url: string | null;
  category?: string | null;
};

export type User = { user_id: string; email: string; name?: string; picture?: string | null };
