import { CameraView } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, spacing } from "@/src/fonts";
import { t } from "@/src/i18n";

export type CapturedPhoto = { uri: string; width: number; height: number; mimeType: string; fileName: string };

type Props = {
  visible: boolean;
  onClose: () => void;
  onCapture: (p: CapturedPhoto) => void;
  /** Plusieurs photos à la suite : nombre déjà pris, affiché à côté du bouton « Terminé ». */
  count?: number;
};

/**
 * Full-screen in-app camera. Android can kill the app while the system camera app is open
 * (the app "restarts"); shooting inside the app avoids that. Permission is requested by the caller.
 */
export function CameraModal({ visible, onClose, onCapture, count }: Props) {
  const insets = useSafeAreaInsets();
  const ref = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A fresh camera session starts not-ready, so the shutter waits for onCameraReady again.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!visible) setReady(false);
  }, [visible]);

  const shoot = async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const p = await ref.current.takePictureAsync({ quality: 0.7, skipProcessing: false });
      onCapture({ uri: p.uri, width: p.width, height: p.height, mimeType: "image/jpeg", fileName: "photo.jpg" });
    } catch (e: any) {
      console.warn("[camera] capture failed", e);
      setError(t("La photo n'a pas pu être prise. Réessayez."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root} testID="camera-modal">
        {visible && (
          <CameraView ref={ref} style={StyleSheet.absoluteFill} facing={facing} onCameraReady={() => setReady(true)} onMountError={(e) => setError(e.message)} />
        )}
        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
          <Pressable testID="camera-close-button" onPress={onClose} style={styles.round} hitSlop={6}>
            <Feather name="x" size={24} color="#FFFFFF" />
          </Pressable>
          <Pressable testID="camera-flip-button" onPress={() => setFacing((f) => (f === "back" ? "front" : "back"))} style={styles.round} hitSlop={6}>
            <Feather name="refresh-cw" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
        {error && <Text style={styles.error} testID="camera-error">{error}</Text>}
        <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.xl }]}>
          <Pressable testID="camera-shutter-button" onPress={shoot} disabled={!ready || busy} style={[styles.shutter, (!ready || busy) && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#000000" /> : <View style={styles.shutterInner} />}
          </Pressable>
          {!!count && (
            <Pressable testID="camera-done-button" onPress={onClose} disabled={busy} style={styles.done}>
              <Text style={styles.doneText}>{t("Terminé")} ({count})</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

// Camera chrome stays black/white in both themes, like the system camera.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  top: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  error: { position: "absolute", top: "45%", alignSelf: "center", color: "#FFFFFF", fontFamily: fonts.medium, fontSize: 15, backgroundColor: "rgba(0,0,0,0.6)", padding: spacing.md, borderRadius: 8 },
  bottom: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" },
  done: { height: 48, marginTop: spacing.md, paddingHorizontal: spacing.xl, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center" },
  doneText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 16 },
  shutter: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", borderWidth: 4, borderColor: "rgba(255,255,255,0.5)" },
  shutterInner: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: "#000000" },
});
