import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";

import type { LocalFile } from "@/src/utils/upload";

/**
 * Re-encode a picked photo as a reasonably sized JPEG before upload.
 * iPhone photos can be HEIC and several MB; a 1600px JPEG uploads fast on mobile data
 * and is always readable by the server. Falls back to the original file if anything fails.
 */
export async function prepareImage(asset: { uri: string; fileName?: string | null; mimeType?: string | null; width?: number; height?: number }): Promise<LocalFile> {
  const original: LocalFile = { uri: asset.uri, name: asset.fileName || "photo.jpg", mimeType: asset.mimeType || "image/jpeg" };
  if (Platform.OS === "web") return original;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    const first = await ctx.renderAsync();
    const w = asset.width || first.width;
    const h = asset.height || first.height;
    let img = first;
    if (Math.max(w, h) > 1600) {
      ctx.resize(w >= h ? { width: 1600 } : { height: 1600 });
      img = await ctx.renderAsync();
    }
    const out = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    return { uri: out.uri, name: "photo.jpg", mimeType: "image/jpeg" };
  } catch (e) {
    console.warn("[image] prepare failed, sending original", e);
    return original;
  }
}
