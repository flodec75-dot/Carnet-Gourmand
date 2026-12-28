/** Parties d'une recette. */

import type { Recipe, Section } from "@/src/api/types";
import { t } from "@/src/i18n";

/** Parties de la recette, ou une partie unique pour une recette qui n'en a pas. */
export function recipeSections(r: Pick<Recipe, "sections" | "ingredients" | "steps">): Section[] {
  return r.sections?.length ? r.sections : [{ name: "", ingredients: r.ingredients, steps: r.steps }];
}

/** Nom à afficher : « Partie 2 » si la partie n'a pas de nom. */
export const sectionLabel = (name: string, index: number) => name.trim() || t("Partie {n}", { n: index + 1 });

export type CookStep = { text: string; part: string | null; number: number; total: number };

/** Toutes les étapes à la suite, numérotées dans leur partie. `part` est vide pour une recette simple. */
export function cookSteps(sections: Section[]): CookStep[] {
  return sections.flatMap((s, i) =>
    s.steps.map((text, n) => ({
      text,
      part: sections.length > 1 ? sectionLabel(s.name, i) : null,
      number: n + 1,
      total: s.steps.length,
    })),
  );
}
