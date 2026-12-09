import { Platform } from "react-native";

import { uploadForm, LocalFile } from "@/src/utils/upload";

export const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export const setAuthToken = (t: string | null) => {
  token = t;
};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

export type Ingredient = { quantity: number | null; unit: string; name: string };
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
  ingredients: Ingredient[];
  steps: string[];
  favorite: boolean;
  notes: string;
  created_at: string;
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
export type PlanEntry = { entry_id: string; date: string; meal: "midi" | "soir"; recipe_id: string; recipe_title: string; image_url: string | null; category?: string | null };

/** Local date as YYYY-MM-DD (no timezone shift). */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
export const dayLabel = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });
export type User = { user_id: string; email: string; name?: string; picture?: string };

export const CATEGORIES = ["Apéritif", "Entrée", "Plat", "Dessert", "Boisson", "Petit-déjeuner", "Autre"];
export const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1559811814-e2c57b5e69df?crop=entropy&cs=srgb&fm=jpg&q=70&w=900";

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?crop=entropy&cs=srgb&fm=jpg&q=70&w=900`;
/** Default picture per category, used when a recipe has no photo of its own. */
const CATEGORY_IMAGES: Record<string, string> = {
  "Apéritif": unsplash("1541529086526-db283c563270"),
  "Entrée": unsplash("1512621776951-a57141f2eefd"),
  Plat: unsplash("1504674900247-0877df9cc836"),
  Dessert: unsplash("1488477181946-6428a0291777"),
  Boisson: unsplash("1544145945-f90425340c7e"),
  "Petit-déjeuner": unsplash("1484723091739-30a097e8f929"),
};

export class AuthError extends Error {}

async function handle<T>(res: Response, sentToken: string | null): Promise<T> {
  if (res.status === 401) {
    // Only log out if the rejected token is still the current one; a late 401 from a
    // request sent before sign-in finished must not wipe the fresh session.
    if (sentToken && sentToken === token) onUnauthorized();
    throw new AuthError("Session expirée, reconnectez-vous.");
  }
  if (!res.ok) {
    let msg = "Une erreur est survenue.";
    try {
      const j = await res.json();
      if (typeof j.detail === "string") msg = j.detail;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const sent = token;
  if (!sent) throw new AuthError("Non connecté.");
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method: init.method ?? "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sent}` },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  return handle<T>(res, sent);
}

export async function uploadRecipeImage(file: LocalFile & { base64?: string }): Promise<Recipe> {
  if (file.base64) return api<Recipe>("/import/image-b64", { method: "POST", body: { image_b64: file.base64 } });
  const sent = token;
  if (!sent) throw new AuthError("Non connecté.");
  const res = await uploadForm(`${BASE_URL}/api/import/image`, {
    files: { image: file },
    headers: { Authorization: `Bearer ${sent}` },
  });
  return handle<Recipe>(res as unknown as Response, sent);
}

export async function uploadRecipePhoto(recipeId: string, file: LocalFile & { base64?: string }): Promise<Recipe> {
  if (file.base64) return api<Recipe>(`/recipes/${recipeId}/photo-b64`, { method: "POST", body: { image_b64: file.base64 } });
  const sent = token;
  if (!sent) throw new AuthError("Non connecté.");
  const res = await uploadForm(`${BASE_URL}/api/recipes/${recipeId}/photo`, {
    files: { image: file },
    headers: { Authorization: `Bearer ${sent}` },
  });
  return handle<Recipe>(res as unknown as Response, sent);
}

/** Image source for a recipe: stored photos need auth (header on native, ?auth= on web). */
export function recipeImageSource(url: string | null | undefined, category?: string | null) {
  if (!url) return { uri: (category && CATEGORY_IMAGES[category]) || PLACEHOLDER_IMAGE };
  if (!url.startsWith("/api/")) return { uri: url };
  if (Platform.OS === "web") return { uri: `${BASE_URL}${url}?auth=${encodeURIComponent(token ?? "")}` };
  return { uri: `${BASE_URL}${url}`, headers: { Authorization: `Bearer ${token ?? ""}` } };
}

export function recipeAsText(r: Recipe): string {
  const time = formatMinutes((r.prep_time ?? 0) + (r.cook_time ?? 0) || null);
  const lines = [
    r.title,
    [`${r.servings} pers.`, time].filter(Boolean).join(" · "),
    "",
    "INGRÉDIENTS",
    ...r.ingredients.map((i) => `• ${[formatQty(i.quantity, 1), i.unit, i.name].filter(Boolean).join(" ")}`),
    "",
    "PRÉPARATION",
    ...r.steps.map((s, i) => `${i + 1}. ${s}`),
  ];
  if (r.source_url) lines.push("", `Source : ${r.source_url}`);
  lines.push("", "Partagé avec Carnet Gourmand");
  return lines.join("\n");
}

export function formatQty(q: number | null, factor: number): string {
  if (q === null || q === undefined) return "";
  const v = q * factor;
  const rounded = v >= 10 ? Math.round(v) : Math.round(v * 100) / 100;
  const fractions: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾", "0.33": "⅓", "0.67": "⅔" };
  const int = Math.floor(rounded);
  const dec = (Math.round((rounded - int) * 100) / 100).toString();
  if (fractions[dec]) return int > 0 ? `${int}${fractions[dec]}` : fractions[dec];
  return String(rounded).replace(".", ",");
}

export function formatMinutes(m: number | null): string | null {
  if (!m) return null;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}
