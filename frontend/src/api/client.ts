/** Appels au serveur : jeton de connexion, erreurs et envoi des photos. */

import { Platform } from "react-native";

import { PLACEHOLDER_IMAGE } from "@/src/constants";
import { uploadForm, LocalFile } from "@/src/utils/upload";
import type { Recipe } from "./types";

export const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export const setAuthToken = (t: string | null) => {
  token = t;
};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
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

/** Sur téléphone la photo part en base64 (JSON) ; sur le web, en pièce jointe. */
async function sendPhoto(path: string, file: LocalFile & { base64?: string }): Promise<Recipe> {
  if (file.base64) return api<Recipe>(`${path}-b64`, { method: "POST", body: { image_b64: file.base64 } });
  const sent = token;
  if (!sent) throw new AuthError("Non connecté.");
  const res = await uploadForm(`${BASE_URL}/api${path}`, {
    files: { image: file },
    headers: { Authorization: `Bearer ${sent}` },
  });
  return handle<Recipe>(res as unknown as Response, sent);
}

export const uploadRecipeImage = (file: LocalFile & { base64?: string }) => sendPhoto("/import/image", file);
export const uploadRecipePhoto = (recipeId: string, file: LocalFile & { base64?: string }) => sendPhoto(`/recipes/${recipeId}/photo`, file);

/** Image source for a recipe: stored photos need auth (header on native, ?auth= on web). */
export function recipeImageSource(url: string | null | undefined) {
  if (!url) return { uri: PLACEHOLDER_IMAGE };
  if (!url.startsWith("/api/")) return { uri: url };
  if (Platform.OS === "web") return { uri: `${BASE_URL}${url}?auth=${encodeURIComponent(token ?? "")}` };
  return { uri: `${BASE_URL}${url}`, headers: { Authorization: `Bearer ${token ?? ""}` } };
}
