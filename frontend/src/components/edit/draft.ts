/** Brouillon du formulaire de recette : les quantités restent du texte pendant la saisie. */

import type { Ingredient } from "@/src/api";

export type IngDraft = { key: string; quantity: string; unit: string; name: string };
export type StepDraft = { key: string; text: string };

let seq = 0;
const newKey = () => `k${++seq}`;

export const newIngredient = (): IngDraft => ({ key: newKey(), quantity: "", unit: "", name: "" });
export const newStep = (text = ""): StepDraft => ({ key: newKey(), text });
export const toIngDraft = (i: Ingredient): IngDraft => ({ key: newKey(), quantity: qtyToText(i.quantity), unit: i.unit, name: i.name });
export const fromIngDrafts = (list: IngDraft[]): Ingredient[] =>
  list.filter((i) => i.name.trim()).map((i) => ({ quantity: parseQty(i.quantity), unit: i.unit.trim(), name: i.name.trim() }));
export const fromStepDrafts = (list: StepDraft[]): string[] => list.map((s) => s.text.trim()).filter(Boolean);

/** Premier ingrédient dont la quantité ne se lit pas comme un nombre. */
export const findInvalidQuantity = (list: IngDraft[]) =>
  list.find((i) => i.name.trim() && i.quantity.trim() && parseQty(i.quantity) === null);

/** Déplace un élément d'une place vers le haut (-1) ou vers le bas (1). */
export function move<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[index], next[j]] = [next[j], next[index]];
  return next;
}

const qtyToText = (q: number | null) => (q === null || q === undefined ? "" : String(q).replace(".", ","));
/** Comprend « 1,5 », « 1/2 » et « 1 1/2 ». */
const parseQty = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const mixed = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (mixed && Number(mixed[3]) > 0) return Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]);
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const parseInt0 = (s: string): number | null => {
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};
