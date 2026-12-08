import Constants from "expo-constants";
import { Platform } from "react-native";

// Receiving shared content needs the native share extension, which only exists in an
// installed build (not Expo Go, which is served from a dev server, nor the web preview).
export const shareIntentEnabled = Platform.OS !== "web" && !Constants.expoConfig?.hostUri;

const URL_RE = /https?:\/\/[^\s]+/i;

export type SharedPayload = { kind: "url"; url: string } | { kind: "text"; text: string } | { kind: "image"; uri: string; name: string; mimeType: string };

/** Turn what another app shared into an import: an image, a link or a text. */
export function toSharedPayload(s: {
  webUrl: string | null;
  text?: string | null;
  files: { path: string; fileName: string; mimeType: string }[] | null;
}): SharedPayload | null {
  const img = s.files?.find((f) => f.mimeType?.startsWith("image/"));
  if (img) return { kind: "image", uri: img.path, name: img.fileName || "partage.jpg", mimeType: img.mimeType };
  if (s.webUrl) return { kind: "url", url: s.webUrl };
  const text = (s.text || "").trim();
  if (!text) return null;
  const link = text.match(URL_RE)?.[0];
  // A short message that is mostly a link (e.g. Instagram "share link") imports the link.
  if (link && text.length < link.length + 80) return { kind: "url", url: link };
  return { kind: "text", text };
}
