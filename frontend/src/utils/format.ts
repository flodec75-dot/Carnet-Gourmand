/** Mise en forme des quantités, des durées et de la recette en texte. */

import type { Ingredient, Recipe } from "@/src/api/types";
import { recipeSections, sectionLabel } from "@/src/utils/sections";
import { locale, t } from "@/src/i18n";

const ingredientLine = (i: Ingredient) => `• ${[formatQty(i.quantity, 1), i.unit, i.name].filter(Boolean).join(" ")}`;
const stepLine = (s: string, i: number) => `${i + 1}. ${s}`;

/** Recette complète en texte, partie par partie s'il y en a plusieurs. */
export function recipeAsText(r: Recipe): string {
  const sections = recipeSections(r);
  const time = formatMinutes((r.prep_time ?? 0) + (r.cook_time ?? 0) || null);
  const lines = [r.title, [`${r.servings} ${t("pers.")}`, time].filter(Boolean).join(" · ")];
  sections.forEach((s, i) => {
    if (sections.length > 1) lines.push("", `— ${sectionLabel(s.name, i)} —`);
    if (s.ingredients.length) lines.push("", t("INGRÉDIENTS"), ...s.ingredients.map(ingredientLine));
    if (s.steps.length) lines.push("", t("PRÉPARATION"), ...s.steps.map(stepLine));
  });
  if (r.source_url) lines.push("", t("Source : {url}", { url: r.source_url }));
  lines.push("", t("Partagé avec Carnet Gourmand"));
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
  return locale() === "fr-FR" ? String(rounded).replace(".", ",") : String(rounded);
}

export function formatMinutes(m: number | null): string | null {
  if (!m) return null;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}
