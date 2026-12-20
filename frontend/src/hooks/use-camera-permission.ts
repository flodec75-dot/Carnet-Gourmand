import * as ImagePicker from "expo-image-picker";
import { useState } from "react";

/** idle : rien à afficher ; explain : expliquer avant de demander ; blocked : à activer dans les réglages. */
export type CameraPermission = "idle" | "explain" | "blocked";

/** Autorisation de l'appareil photo. `onGranted` est appelé dès que l'appareil photo peut s'ouvrir. */
export function useCameraPermission(onGranted: () => void) {
  const [state, setState] = useState<CameraPermission>("idle");

  const apply = (perm: ImagePicker.PermissionResponse) => {
    if (!perm.granted) return setState(perm.canAskAgain ? "explain" : "blocked");
    setState("idle");
    onGranted();
  };

  return {
    state,
    dismiss: () => setState("idle"),
    /** Ouvre l'appareil photo, ou affiche l'explication si l'accès n'est pas encore donné. */
    open: async () => apply(await ImagePicker.getCameraPermissionsAsync()),
    /** Affiche la demande du téléphone. */
    request: async () => apply(await ImagePicker.requestCameraPermissionsAsync()),
  };
}
