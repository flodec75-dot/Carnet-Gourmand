import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius, spacing } from "@/src/fonts";
import { t } from "@/src/i18n";
import { useTheme } from "@/src/theme";
import { MAX_ZOOM, clampOffset, coverScale, cropRect } from "@/src/utils/crop";

export type PickedPhoto = { uri: string; width?: number; height?: number; fileName?: string | null; mimeType?: string | null };
type Working = { uri: string; width: number; height: number };

const MAX_SIDE = 2000; // taille de travail, pour ne pas saturer la mémoire du téléphone
const OUTPUT_SIDE = 1280;

type Props = {
  /** Photo à ajuster ; rien n'est affiché sans photo. */
  photo: PickedPhoto | null;
  /** Montre un cadre rond, pour la photo de profil. */
  round?: boolean;
  onCancel: () => void;
  onDone: (photo: PickedPhoto) => void;
};

/** Choix de la partie visible d'une photo, dans un cadre carré : déplacer, zoomer, pivoter. */
export function CropModal({ photo, round = false, onCancel, onDone }: Props) {
  return (
    <Modal visible={!!photo} animationType="fade" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      {/* Sur Android, une fenêtre Modal a besoin de sa propre racine pour les gestes. */}
      <GestureHandlerRootView style={styles.root}>
        {photo && <Editor key={photo.uri} photo={photo} round={round} onCancel={onCancel} onDone={onDone} />}
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Enregistre la photo dans le bon sens et à une taille raisonnable, tournée de `degrees`. */
async function prepare(uri: string, degrees = 0): Promise<Working> {
  const context = ImageManipulator.manipulate(uri);
  if (degrees) context.rotate(degrees);
  let image = await context.renderAsync();
  if (Math.max(image.width, image.height) > MAX_SIDE) {
    context.resize(image.width >= image.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    image = await context.renderAsync();
  }
  const saved = await image.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: image.width, height: image.height };
}

function Editor({ photo, round, onCancel, onDone }: Required<Omit<Props, "photo">> & { photo: PickedPhoto }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { colors } = useTheme();
  const [image, setImage] = useState<Working | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const frame = Math.max(160, Math.min(window.width - spacing.xl * 2, window.height - insets.top - insets.bottom - 300));
  const base = image ? coverScale(image, frame) : 1;
  const width = (image?.width ?? 0) * base;
  const height = (image?.height ?? 0) * base;

  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startZoom = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  useEffect(() => {
    let active = true;
    prepare(photo.uri)
      .then((ready) => active && setImage(ready))
      .catch((e) => {
        console.warn("[crop] unreadable photo", e);
        if (active) setError(t("Photo illisible sur ce téléphone."));
      });
    return () => {
      active = false;
    };
  }, [photo.uri]);

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => {
      startX.set(x.get());
      startY.set(y.get());
    })
    .onUpdate((e) => {
      x.set(clampOffset(startX.get() + e.translationX, width * zoom.get(), frame));
      y.set(clampOffset(startY.get() + e.translationY, height * zoom.get(), frame));
    });
  const pinch = Gesture.Pinch()
    .onStart(() => {
      startZoom.set(zoom.get());
    })
    .onUpdate((e) => {
      const next = Math.min(MAX_ZOOM, Math.max(1, startZoom.get() * e.scale));
      zoom.set(next);
      x.set(clampOffset(x.get(), width * next, frame));
      y.set(clampOffset(y.get(), height * next, frame));
    });

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: zoom.get() }],
  }));

  const zoomBy = (factor: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, zoom.get() * factor));
    const ratio = next / zoom.get(); // garde le centre du cadre au même endroit
    x.set(withTiming(clampOffset(x.get() * ratio, width * next, frame)));
    y.set(withTiming(clampOffset(y.get() * ratio, height * next, frame)));
    zoom.set(withTiming(next));
  };

  const work = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      console.warn("[crop] failed", e);
      setError(t("Photo illisible sur ce téléphone."));
    } finally {
      setBusy(false);
    }
  };
  const rotate = () =>
    work(async () => {
      if (!image) return;
      const turned = await prepare(image.uri, 90);
      zoom.set(1);
      x.set(0);
      y.set(0);
      setImage(turned);
    });
  const confirm = () =>
    work(async () => {
      if (!image) return;
      const rect = cropRect(image, frame, { zoom: zoom.get(), x: x.get(), y: y.get() });
      const context = ImageManipulator.manipulate(image.uri).crop(rect);
      if (rect.width > OUTPUT_SIDE) context.resize({ width: OUTPUT_SIDE });
      const result = await context.renderAsync();
      const saved = await result.saveAsync({ compress: 0.9, format: SaveFormat.JPEG });
      onDone({ uri: saved.uri, width: result.width, height: result.height, fileName: "photo.jpg", mimeType: "image/jpeg" });
    });

  const ready = !!image && !busy;
  const tools = [
    { id: "zoom-out", icon: "zoom-out", label: t("Réduire"), onPress: () => zoomBy(1 / 1.3) },
    { id: "rotate", icon: "rotate-cw", label: t("Pivoter"), onPress: rotate },
    { id: "zoom-in", icon: "zoom-in", label: t("Agrandir"), onPress: () => zoomBy(1.3) },
  ] as const;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]} testID="crop-screen">
      <Text style={styles.title}>{t("Ajuster la photo")}</Text>
      <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
        <View style={styles.stage} testID="crop-stage">
          {image ? (
            <Animated.View style={[{ width, height }, moved]}>
              <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} contentFit="fill" draggable={false} testID="crop-image" />
            </Animated.View>
          ) : (
            !error && <ActivityIndicator color="#FFFFFF" />
          )}
          {/* Tout ce qui est hors du cadre est assombri par une bordure très large. */}
          <View style={styles.maskArea}>
            <View style={[styles.mask, { width: frame + MASK * 2, height: frame + MASK * 2, borderRadius: round ? frame / 2 + MASK : MASK }]} />
            <View style={[styles.frame, { width: frame, height: frame, borderRadius: round ? frame / 2 : 0 }]} testID="crop-frame" />
          </View>
        </View>
      </GestureDetector>
      <Text style={[styles.hint, error && { color: colors.brandSecondary }]} testID="crop-hint">
        {error ?? t("Glissez pour déplacer, pincez pour zoomer.")}
      </Text>
      <View style={styles.tools}>
        {tools.map((tool) => (
          <Pressable key={tool.id} testID={`crop-${tool.id}`} accessibilityLabel={tool.label} onPress={tool.onPress} disabled={!ready} style={[styles.tool, !ready && styles.dim]}>
            <Feather name={tool.icon} size={22} color="#FFFFFF" />
          </Pressable>
        ))}
      </View>
      <View style={styles.actions}>
        <Pressable testID="crop-cancel" onPress={onCancel} disabled={busy} style={styles.action}>
          <Text style={styles.actionText}>{t("Annuler")}</Text>
        </Pressable>
        <Pressable testID="crop-confirm" onPress={confirm} disabled={!ready} style={[styles.action, { backgroundColor: colors.brandPrimary }, !ready && styles.dim]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.actionText}>{t("Valider")}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const MASK = 1000;

// Noir et blanc dans les deux thèmes, comme l'appareil photo.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: "#FFFFFF", textAlign: "center" },
  stage: { flex: 1, marginVertical: spacing.lg, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  maskArea: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", pointerEvents: "none" },
  mask: { position: "absolute", borderWidth: MASK, borderColor: "rgba(0,0,0,0.6)" },
  frame: { borderWidth: 2, borderColor: "#FFFFFF" },
  hint: { fontFamily: fonts.body, fontSize: 14, color: "rgba(255,255,255,0.8)", textAlign: "center", paddingHorizontal: spacing.xl },
  tools: { flexDirection: "row", justifyContent: "center", gap: spacing.xl, marginVertical: spacing.lg },
  tool: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.4 },
  actions: { flexDirection: "row", gap: spacing.md, paddingHorizontal: spacing.xl },
  action: { flex: 1, height: 52, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
  actionText: { fontFamily: fonts.bold, fontSize: 16, color: "#FFFFFF" },
});
