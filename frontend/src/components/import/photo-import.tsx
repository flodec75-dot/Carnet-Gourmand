import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { CameraModal } from "@/src/components/camera-modal";
import { useCameraPermission } from "@/src/hooks/use-camera-permission";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type Props = {
  photo: ImagePicker.ImagePickerAsset | null;
  onChange: (photo: ImagePicker.ImagePickerAsset | null) => void;
  onError: (message: string | null) => void;
};

/** Choix de la photo à importer, depuis la galerie ou l'appareil photo. */
export function PhotoImport({ photo, onChange, onError }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [showCamera, setShowCamera] = useState(false);
  const camera = useCameraPermission(() => setShowCamera(true));

  const takePhoto = () => {
    onError(null);
    camera.open();
  };

  const pickPhoto = async () => {
    onError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"] });
      if (!res.canceled) onChange(res.assets[0]);
    } catch (e: any) {
      console.warn("[import] gallery failed", e);
      onError("Impossible d'ouvrir la galerie. " + (e?.message ?? ""));
    }
  };

  return (
    <View>
      {photo ? (
        <View testID="import-photo-preview">
          <Image source={{ uri: photo.uri }} style={styles.preview} contentFit="contain" />
          <Pressable testID="import-photo-remove" style={styles.linkBtn} onPress={() => onChange(null)}>
            <Feather name="trash-2" size={16} color={colors.error} />
            <Text style={[styles.linkText, { color: colors.error }]}>Retirer la photo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.photoBox}>
          <Feather name="image" size={32} color={colors.brandPrimary} />
          <Text style={styles.photoTitle}>Une capture d’écran suffit</Text>
          <Text style={styles.hint}>Photographiez un livre ou choisissez une capture d’une publication.</Text>
          <View style={styles.photoBtns}>
            {Platform.OS !== "web" && (
              <Pressable testID="import-take-photo-button" style={styles.outlineBtn} onPress={takePhoto}>
                <Feather name="camera" size={18} color={colors.onSurface} />
                <Text style={styles.outlineText}>Prendre une photo</Text>
              </Pressable>
            )}
            <Pressable testID="import-pick-photo-button" style={styles.outlineBtn} onPress={pickPhoto}>
              <Feather name="image" size={18} color={colors.onSurface} />
              <Text style={styles.outlineText}>Choisir une image</Text>
            </Pressable>
          </View>
        </View>
      )}

      {camera.state === "explain" && (
        <View style={styles.permCard} testID="camera-permission-explain">
          <Text style={styles.permTitle}>Accès à l’appareil photo</Text>
          <Text style={styles.hint}>Il permet de photographier une recette pour l’importer automatiquement.</Text>
          <View style={styles.photoBtns}>
            <Pressable testID="camera-permission-allow" style={styles.smallCta} onPress={camera.request}>
              <Text style={styles.smallCtaText}>Autoriser</Text>
            </Pressable>
            <Pressable testID="camera-permission-later" style={styles.outlineBtn} onPress={camera.dismiss}>
              <Text style={styles.outlineText}>Plus tard</Text>
            </Pressable>
          </View>
        </View>
      )}
      {camera.state === "blocked" && (
        <View style={styles.permCard} testID="camera-permission-blocked">
          <Text style={styles.permTitle}>Appareil photo désactivé</Text>
          <Text style={styles.hint}>Activez-le dans les réglages, ou choisissez une image existante.</Text>
          <Pressable
            testID="camera-open-settings"
            style={[styles.smallCta, { marginTop: spacing.md }]}
            onPress={() => Linking.openSettings()}
          >
            <Text style={styles.smallCtaText}>Ouvrir les réglages</Text>
          </Pressable>
        </View>
      )}
      <CameraModal
        visible={showCamera}
        onClose={() => setShowCamera(false)}
        onCapture={(p) => {
          setShowCamera(false);
          onChange(p as ImagePicker.ImagePickerAsset);
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: spacing.sm },
  photoBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.borderStrong,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: "flex-start",
  },
  photoTitle: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, marginTop: spacing.md },
  photoBtns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  outlineBtn: {
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.borderStrong,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  outlineText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  preview: { width: "100%", height: 340, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44 },
  linkText: { fontFamily: fonts.medium, fontSize: 14 },
  permCard: { marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandTertiary },
  permTitle: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  smallCta: {
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  smallCtaText: { fontFamily: fonts.bold, fontSize: 14, color: c.onBrandPrimary },
}));
