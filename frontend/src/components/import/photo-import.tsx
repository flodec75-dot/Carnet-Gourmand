import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { CameraModal } from "@/src/components/camera-modal";
import { PhotoPages } from "@/src/components/import/photo-pages";
import { MAX_PHOTOS } from "@/src/constants";
import { useCameraPermission } from "@/src/hooks/use-camera-permission";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = {
  photos: ImagePicker.ImagePickerAsset[];
  onChange: (photos: ImagePicker.ImagePickerAsset[]) => void;
  onError: (message: string | null) => void;
};

/** Choix des photos à importer, depuis la galerie ou l'appareil photo. Toutes forment une seule recette. */
export function PhotoImport({ photos, onChange, onError }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [showCamera, setShowCamera] = useState(false);
  const camera = useCameraPermission(() => setShowCamera(true));

  const takePhoto = () => {
    onError(null);
    camera.open();
  };

  const left = MAX_PHOTOS - photos.length;

  /** Ajoute à la suite, sans dépasser la limite (l'aperçu web ne la contrôle pas lui-même). */
  const add = (picked: ImagePicker.ImagePickerAsset[]) => {
    onChange([...photos, ...picked.slice(0, left)]);
    if (picked.length > left) onError(t("{n} photos maximum : les dernières n'ont pas été ajoutées.", { n: MAX_PHOTOS }));
  };

  const pickPhotos = async () => {
    onError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        quality: 0.8,
        mediaTypes: ["images"],
        allowsMultipleSelection: left > 1,
        orderedSelection: true,
        selectionLimit: left,
      });
      if (!res.canceled) add(res.assets);
    } catch (e: any) {
      console.warn("[import] gallery failed", e);
      onError(t("Impossible d'ouvrir la galerie.") + " " + (e?.message ?? ""));
    }
  };

  const sourceButtons = (
    <View style={styles.photoBtns}>
      {Platform.OS !== "web" && (
        <Pressable testID="import-take-photo-button" style={styles.outlineBtn} onPress={takePhoto}>
          <Feather name="camera" size={18} color={colors.onSurface} />
          <Text style={styles.outlineText}>{t("Prendre des photos")}</Text>
        </Pressable>
      )}
      <Pressable testID="import-pick-photo-button" style={styles.outlineBtn} onPress={pickPhotos}>
        <Feather name="image" size={18} color={colors.onSurface} />
        <Text style={styles.outlineText}>{photos.length ? t("Ajouter des images") : t("Choisir des images")}</Text>
      </Pressable>
    </View>
  );

  return (
    <View>
      {photos.length > 0 ? (
        <>
          <PhotoPages photos={photos} onChange={onChange} />
          <Text style={styles.hint} testID="import-photo-count">
            {photos.length > 1
              ? t("{n} photos, réunies en une seule recette. Vérifiez l’ordre des pages.", { n: photos.length })
              : t("La recette continue sur une autre page ? Ajoutez-la.")}
          </Text>
        </>
      ) : (
        <View style={styles.photoBox}>
          <Feather name="image" size={32} color={colors.brandPrimary} />
          <Text style={styles.photoTitle}>{t("Une capture d’écran suffit")}</Text>
          <Text style={styles.hint}>
            {t("Photographiez un livre ou choisissez des captures d’une publication : jusqu’à {n} photos pour une même recette.", { n: MAX_PHOTOS })}
          </Text>
          {sourceButtons}
        </View>
      )}
      {photos.length > 0 && left > 0 && sourceButtons}

      {camera.state === "explain" && (
        <View style={styles.permCard} testID="camera-permission-explain">
          <Text style={styles.permTitle}>{t("Accès à l’appareil photo")}</Text>
          <Text style={styles.hint}>{t("Il permet de photographier une recette pour l’importer automatiquement.")}</Text>
          <View style={styles.photoBtns}>
            <Pressable testID="camera-permission-allow" style={styles.smallCta} onPress={camera.request}>
              <Text style={styles.smallCtaText}>{t("Autoriser")}</Text>
            </Pressable>
            <Pressable testID="camera-permission-later" style={styles.outlineBtn} onPress={camera.dismiss}>
              <Text style={styles.outlineText}>{t("Plus tard")}</Text>
            </Pressable>
          </View>
        </View>
      )}
      {camera.state === "blocked" && (
        <View style={styles.permCard} testID="camera-permission-blocked">
          <Text style={styles.permTitle}>{t("Appareil photo désactivé")}</Text>
          <Text style={styles.hint}>{t("Activez-le dans les réglages, ou choisissez une image existante.")}</Text>
          <Pressable
            testID="camera-open-settings"
            style={[styles.smallCta, { marginTop: spacing.md }]}
            onPress={() => Linking.openSettings()}
          >
            <Text style={styles.smallCtaText}>{t("Ouvrir les réglages")}</Text>
          </Pressable>
        </View>
      )}
      <CameraModal
        visible={showCamera}
        onClose={() => setShowCamera(false)}
        count={photos.length}
        onCapture={(p) => {
          add([p as ImagePicker.ImagePickerAsset]);
          if (left <= 1) setShowCamera(false);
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
