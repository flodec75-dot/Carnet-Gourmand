/**
 * Textes de l'app. Le texte français sert de clé : t("Annuler").
 * Pour ajouter une langue : un fichier comme en.ts, puis l'ajouter à DICTIONARIES et à LANGUAGES.
 *
 * Les écrans se mettent à jour au changement de langue car useTheme() et makeStyles() suivent les préférences.
 * Appelez donc t() pendant l'affichage, jamais dans une constante en haut d'un fichier.
 */

import { getPreferences, type Language } from "@/src/preferences";
import { en } from "./en";

const DICTIONARIES: Record<Language, Record<string, string>> = { fr: {}, en };
export const LANGUAGES: { key: Language; label: string }[] = [
  { key: "fr", label: "Français" },
  { key: "en", label: "English" },
];

/** Traduit un texte. `{nom}` est remplacé par la valeur du même nom. Sans traduction, le français est gardé. */
export function t(text: string, values: Record<string, string | number> = {}): string {
  const found = DICTIONARIES[getPreferences().language][text] ?? text;
  return found.replace(/\{(\w+)\}/g, (all, key) => String(values[key] ?? all));
}

/** Comme t(), avec un texte pour « un » et un autre pour « plusieurs ». `{n}` est le nombre. */
export const tn = (n: number, one: string, many: string) => t((getPreferences().language === "fr" ? n < 2 : n === 1) ? one : many, { n });

/** Pour les dates. */
export const locale = () => (getPreferences().language === "en" ? "en-GB" : "fr-FR");
