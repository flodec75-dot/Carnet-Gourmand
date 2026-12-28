/** Choix de la personne, gardés sur le téléphone : langue et thème. */

import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";

import { storage } from "@/src/utils/storage";

export type Language = "fr" | "en";
export type ThemeChoice = "light" | "dark" | "auto";
export type Preferences = { language: Language; theme: ThemeChoice };

const KEY = "preferences";
let current: Preferences = { language: "fr", theme: "light" };
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

function apply(next: Preferences) {
  current = next;
  // Les fenêtres du téléphone (galerie, clavier…) suivent aussi le thème. Absent sur le web.
  Appearance.setColorScheme?.(next.theme === "auto" ? "unspecified" : next.theme);
  listeners.forEach((fn) => fn());
}

export const getPreferences = () => current;
export const usePreferences = () => useSyncExternalStore(subscribe, getPreferences, getPreferences);

export function setPreferences(change: Partial<Preferences>) {
  apply({ ...current, ...change });
  void storage.setItem(KEY, JSON.stringify(current));
}

/** À appeler au lancement, avant d'afficher l'app. */
export async function loadPreferences() {
  let saved: Partial<Preferences> = {};
  try {
    saved = JSON.parse(String(await storage.getItem(KEY, "{}"))) ?? {};
  } catch {}
  apply({
    language: saved.language === "en" ? "en" : "fr",
    theme: saved.theme === "dark" || saved.theme === "auto" ? saved.theme : "light",
  });
}
