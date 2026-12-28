import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius, spacing } from "@/src/fonts";
import { CameraModal } from "@/src/components/camera-modal";
import { CropModal, type PickedPhoto } from "@/src/components/crop-modal";
import { useCameraPermission } from "@/src/hooks/use-camera-permission";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = {
  visible: boolean;
  uploading: boolean;
  onClose: () => void;
  /** Reçoit la photo une fois recadrée. */
  onPicked: (photo: PickedPhoto) => void;
  title: string;
  /** Cadre rond, pour la photo de profil. */
  round?: boolean;
  /** Affiche « Retirer la photo ». */
  onRemove?: () => void;
  error?: string | null;
};

/** Fenêtre pour prendre ou choisir une photo, puis la recadrer. Gère l'autorisation de l'appareil photo. */
export function PhotoSheet({ visible, uploading, onClose, onPicked, title, round, onRemove, error }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const [pickError, setPickError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [toCrop, setToCrop] = useState<PickedPhoto | null>(null);

  const close = () => {
    camera.dismiss();
    setPickError(null);
    onClose();
  };
  const run = async (fn: () => Promise<ImagePicker.ImagePickerResult>) => {
    setPickError(null);
    // iOS cannot present the system picker on top of an open RN Modal: hide the sheet first.
    setHidden(true);
    await new Promise((r) => setTimeout(r, Platform.OS === "ios" ? 450 : 50));
    try {
      const res = await fn();
      if (!res.canceled) setToCrop(res.assets[0]);
    } catch (e: any) {
      console.warn("[photo] picker failed", e);
      setPickError(`${t("Impossible d'ouvrir la galerie.")} ${e?.message ?? ""}`);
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
  const camera = useCameraPermission(launchCamera);
  const takePhoto = () => (Platform.OS === "web" ? pick() : camera.open());
  const pick = () => run(() => ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"] }));

  return (
    <>
      <Modal visible={visible && !hidden && !showCamera && !toCrop} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={uploading ? undefined : close}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="photo-sheet">
            <Text style={styles.title}>{title}</Text>
            {uploading ? (
              <View style={styles.uploading} testID="photo-uploading">
                <ActivityIndicator color={colors.brandPrimary} />
                <Text style={styles.body}>{t("Envoi de la photo…")}</Text>
              </View>
            ) : camera.state === "explain" ? (
              <View testID="photo-camera-explain">
                <Text style={styles.body}>{t("Autorisez l’appareil photo pour prendre une photo.")}</Text>
                <Pressable testID="photo-camera-allow" style={styles.primary} onPress={camera.request}>
                  <Text style={styles.primaryText}>{t("Autoriser")}</Text>
                </Pressable>
                <Pressable testID="photo-camera-later" style={styles.option} onPress={camera.dismiss}>
                  <Text style={styles.optionText}>{t("Plus tard")}</Text>
                </Pressable>
              </View>
            ) : camera.state === "blocked" ? (
              <View testID="photo-camera-blocked">
                <Text style={styles.body}>
                  {t("L’accès à l’appareil photo est désactivé. Activez-le dans les réglages, ou choisissez une photo de votre galerie.")}
                </Text>
                <Pressable testID="photo-open-settings" style={styles.primary} onPress={() => Linking.openSettings()}>
                  <Text style={styles.primaryText}>{t("Ouvrir les réglages")}</Text>
                </Pressable>
                <Pressable testID="photo-blocked-gallery" style={styles.option} onPress={pick}>
                  <Text style={styles.optionText}>{t("Choisir dans la galerie")}</Text>
                </Pressable>
              </View>
            ) : (
              <View>
                {(pickError || error) && (
                  <Text style={[styles.body, { color: colors.error }]} testID="photo-pick-error">
                    {pickError || error}
                  </Text>
                )}
                <Pressable testID="photo-take-button" style={styles.row} onPress={takePhoto}>
                  <Feather name="camera" size={20} color={colors.brandPrimary} />
                  <Text style={styles.rowText}>{t("Prendre une photo")}</Text>
                </Pressable>
                <Pressable testID="photo-pick-button" style={styles.row} onPress={pick}>
                  <Feather name="image" size={20} color={colors.brandPrimary} />
                  <Text style={styles.rowText}>{t("Choisir dans la galerie")}</Text>
                </Pressable>
                {onRemove && (
                  <Pressable testID="photo-remove-button" style={styles.row} onPress={onRemove}>
                    <Feather name="trash-2" size={20} color={colors.error} />
                    <Text style={[styles.rowText, { color: colors.error }]}>{t("Retirer la photo")}</Text>
                  </Pressable>
                )}
                <Pressable testID="photo-cancel-button" style={styles.option} onPress={close}>
                  <Text style={styles.optionText}>{t("Annuler")}</Text>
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
          setToCrop(p);
        }}
      />
      <CropModal
        photo={visible ? toCrop : null}
        round={round}
        onCancel={() => setToCrop(null)}
        onDone={(cropped) => {
          setToCrop(null);
          onPicked(cropped);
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
  primary: {
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.lg,
  },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  option: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  optionText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
