import { getShareExtensionKey } from "expo-share-intent";

// Content shared from another app (iOS share extension) opens a special deep link:
// send it to the Import tab, where the shared link, text or image is picked up.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return "/import";
    return path;
  } catch {
    return "/";
  }
}
