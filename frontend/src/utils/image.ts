import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";

import type { LocalFile } from "@/src/utils/upload";
import { t } from "@/src/i18n";

export type PreparedImage = LocalFile & { base64?: string };

/**
 * Re-encode a picked photo as a reasonably sized JPEG before upload, and on a phone also
 * return it as base64: uploads then go as plain JSON, with no multipart file part that the
 * native runtime could corrupt. On web the original file is sent as multipart.
 */
export async function prepareImage(asset: { uri: string; fileName?: string | null; mimeType?: string | null; width?: number; height?: number }): Promise<PreparedImage> {
  const original: PreparedImage = { uri: asset.uri, name: asset.fileName || "photo.jpg", mimeType: asset.mimeType || "image/jpeg" };
  if (Platform.OS === "web") return original;
  const ctx = ImageManipulator.manipulate(asset.uri);
  const first = await ctx.renderAsync();
  const w = asset.width || first.width;
  const h = asset.height || first.height;
  let img = first;
  if (Math.max(w, h) > 1600) {
    ctx.resize(w >= h ? { width: 1600 } : { height: 1600 });
    img = await ctx.renderAsync();
  }
  const out = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error(t("Photo illisible sur ce téléphone."));
  return { uri: out.uri, name: "photo.jpg", mimeType: "image/jpeg", base64: out.base64 };
}
