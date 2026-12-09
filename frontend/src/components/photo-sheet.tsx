import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius, spacing } from "@/src/fonts";
import { CameraModal } from "@/src/components/camera-modal";
import { makeStyles, useTheme } from "@/src/theme";

type Props = {
  visible: boolean;
  uploading: boolean;
  onClose: () => void;
  onPicked: (asset: ImagePicker.ImagePickerAsset) => void;
};
type CamState = "idle" | "explain" | "blocked";

/** Bottom sheet to take or pick the recipe's photo, with the camera permission flow. */
export function PhotoSheet({ visible, uploading, onClose, onPicked }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const [cam, setCam] = useState<CamState>("idle");
  const [pickError, setPickError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const close = () => {
    setCam("idle");
    setPickError(null);
    onClose();
  };
  const run = async (fn: () => Promise<ImagePicker.ImagePickerResult>, what: string) => {
    setPickError(null);
    // iOS cannot present the system picker on top of an open RN Modal: hide the sheet first.
    setHidden(true);
    await new Promise((r) => setTimeout(r, Platform.OS === "ios" ? 450 : 50));
    try {
      const res = await fn();
      if (!res.canceled) onPicked(res.assets[0]);
    } catch (e: any) {
      console.warn("[photo] picker failed", e);
      setPickError(`Impossible d'ouvrir ${what}. ${e?.message ?? ""}`);
    } finally {
      setHidden(false);
    }
  };
  const [showCamera, setShowCamera] = useState(false);
  // In-app camera: the system camera app can make Android kill and restart the app.
  const launchCamera = () => {
    setPickError(null);
    setShowCamera(true);
  };
  const takePhoto = async () => {
    if (Platform.OS === "web") return pick();
    const perm = await ImagePicker.getCameraPermissionsAsync();
    if (perm.granted) return launchCamera();
    setCam(perm.canAskAgain ? "explain" : "blocked");
  };
  const requestCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.granted) {
      setCam("idle");
      return launchCamera();
    }
    setCam(perm.canAskAgain ? "explain" : "blocked");
  };
  const pick = () => run(() => ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"] }), "la galerie");

  return (
    <>
    <Modal visible={visible && !hidden && !showCamera} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={uploading ? undefined : close}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="photo-sheet">
          <Text style={styles.title}>Photo de la recette</Text>
          {uploading ? (
            <View style={styles.uploading} testID="photo-uploading">
              <ActivityIndicator color={colors.brandPrimary} />
              <Text style={styles.body}>Envoi de la photo…</Text>
            </View>
          ) : cam === "explain" ? (
            <View testID="photo-camera-explain">
              <Text style={styles.body}>Autorisez l’appareil photo pour photographier votre plat.</Text>
              <Pressable testID="photo-camera-allow" style={styles.primary} onPress={requestCamera}>
                <Text style={styles.primaryText}>Autoriser</Text>
              </Pressable>
              <Pressable testID="photo-camera-later" style={styles.option} onPress={() => setCam("idle")}>
                <Text style={styles.optionText}>Plus tard</Text>
              </Pressable>
            </View>
          ) : cam === "blocked" ? (
            <View testID="photo-camera-blocked">
              <Text style={styles.body}>L’accès à l’appareil photo est désactivé. Activez-le dans les réglages, ou choisissez une photo de votre galerie.</Text>
              <Pressable testID="photo-open-settings" style={styles.primary} onPress={() => Linking.openSettings()}>
                <Text style={styles.primaryText}>Ouvrir les réglages</Text>
              </Pressable>
              <Pressable testID="photo-blocked-gallery" style={styles.option} onPress={pick}>
                <Text style={styles.optionText}>Choisir dans la galerie</Text>
              </Pressable>
            </View>
          ) : (
            <View>
              {pickError && <Text style={[styles.body, { color: colors.error }]} testID="photo-pick-error">{pickError}</Text>}
              <Pressable testID="photo-take-button" style={styles.row} onPress={takePhoto}>
                <Feather name="camera" size={20} color={colors.brandPrimary} />
                <Text style={styles.rowText}>Prendre une photo</Text>
              </Pressable>
              <Pressable testID="photo-pick-button" style={styles.row} onPress={pick}>
                <Feather name="image" size={20} color={colors.brandPrimary} />
                <Text style={styles.rowText}>Choisir dans la galerie</Text>
              </Pressable>
              <Pressable testID="photo-cancel-button" style={styles.option} onPress={close}>
                <Text style={styles.optionText}>Annuler</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
    <CameraModal
      visible={visible && showCamera}
      onClose={() => setShowCamera(false)}
      onCapture={(p) => {
        setShowCamera(false);
        onPicked(p as ImagePicker.ImagePickerAsset);
      }}
    />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginBottom: spacing.md },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted },
  uploading: { flexDirection: "row", alignItems: "center", gap: spacing.md, height: 56 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, height: 56, borderBottomWidth: 1, borderBottomColor: c.divider },
  rowText: { fontFamily: fonts.medium, fontSize: 16, color: c.onSurface },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  option: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  optionText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
