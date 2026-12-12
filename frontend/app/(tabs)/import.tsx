import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, uploadRecipeImage } from "@/src/api";
import { toSharedPayload } from "@/src/share-intent";
import { CameraModal } from "@/src/components/camera-modal";
import { prepareImage } from "@/src/utils/image";
import { FREE_AI_IMPORTS } from "@/src/revenuecat";
import { usePro } from "@/src/pro";
import { useShareIntentContext } from "expo-share-intent";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

type Mode = "url" | "text" | "photo";
type CamState = "idle" | "explain" | "blocked";
const MODES: { key: Mode; label: string; icon: "link" | "file-text" | "camera" }[] = [
  { key: "url", label: "Lien", icon: "link" },
  { key: "text", label: "Texte", icon: "file-text" },
  { key: "photo", label: "Photo", icon: "camera" },
];

export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const [mode, setMode] = useState<Mode>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [camState, setCamState] = useState<CamState>("idle");
  const [sharedNote, setSharedNote] = useState(false);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const sub = usePro();
  const { data: usage } = useQuery({ queryKey: ["usage"], queryFn: () => api<{ ai_imports: number }>("/usage") });
  const remaining = Math.max(0, FREE_AI_IMPORTS - (usage?.ai_imports ?? 0));

  // Content shared from Instagram, Facebook, a browser… prefills the right mode.
  useEffect(() => {
    if (!hasShareIntent) return;
    const p = toSharedPayload(shareIntent);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (p?.kind === "image") {
      setMode("photo");
      setPhoto({ uri: p.uri, fileName: p.name, mimeType: p.mimeType, width: 0, height: 0 } as ImagePicker.ImagePickerAsset);
    } else if (p?.kind === "url") {
      setMode("url");
      setUrl(p.url);
    } else if (p?.kind === "text") {
      setMode("text");
      setText(p.text);
    }
    setError(null);
    setSharedNote(!!p);
    /* eslint-enable react-hooks/set-state-in-effect */
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent]);

  const canSubmit =
    !loading && ((mode === "url" && url.trim().length > 5) || (mode === "text" && text.trim().length > 20) || (mode === "photo" && !!photo));

  const [showCamera, setShowCamera] = useState(false);
  const launchCamera = async () => {
    setError(null);
    setShowCamera(true);
  };

  const takePhoto = async () => {
    setError(null);
    if (Platform.OS === "web") return pickPhoto();
    const perm = await ImagePicker.getCameraPermissionsAsync();
    if (perm.granted) return launchCamera();
    setCamState(perm.canAskAgain ? "explain" : "blocked");
  };

  const requestCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.granted) {
      setCamState("idle");
      return launchCamera();
    }
    setCamState(perm.canAskAgain ? "explain" : "blocked");
  };

  const pickPhoto = async () => {
    setError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ["images"] });
      if (!res.canceled) setPhoto(res.assets[0]);
    } catch (e: any) {
      console.warn("[import] gallery failed", e);
      setError("Impossible d'ouvrir la galerie. " + (e?.message ?? ""));
    }
  };

  const submit = async () => {
    if (loading) return;
    if (sub.statusLoading) {
      setError("Vérification de votre abonnement… réessayez dans un instant.");
      return;
    }
    setLoading(true);
    setError(null);
    if (!sub.isSubscribed) {
      let used = usage?.ai_imports;
      if (used === undefined) {
        try {
          used = (await qc.fetchQuery({ queryKey: ["usage"], queryFn: () => api<{ ai_imports: number }>("/usage") })).ai_imports;
        } catch {
          setError("Connexion impossible. Vérifiez votre réseau et réessayez.");
          setLoading(false);
          return;
        }
      }
      if (used >= FREE_AI_IMPORTS) {
        setLoading(false);
        router.push("/paywall");
        return;
      }
    }
    setLoading(true);
    setError(null);
    try {
      let recipe: Recipe;
      if (mode === "url") recipe = await api<Recipe>("/import/url", { method: "POST", body: { url: url.trim() } });
      else if (mode === "text") recipe = await api<Recipe>("/import/text", { method: "POST", body: { text } });
      else recipe = await uploadRecipeImage(await prepareImage(photo!));
      qc.invalidateQueries({ queryKey: ["recipes"] });
      qc.invalidateQueries({ queryKey: ["usage"] });
      setUrl("");
      setText("");
      setPhoto(null);
      setSharedNote(false);
      router.push(`/recipe/${recipe.recipe_id}`);
    } catch (e: any) {
      setError(e?.message || "Impossible d'importer la recette. Vérifiez le lien ou le texte.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root} testID="import-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.title}>Importer</Text>
        <Text style={styles.subtitle}>L’IA récupère et met en forme la recette pour vous.</Text>
        <Pressable
          testID="import-manual-button"
          onPress={() => router.push({ pathname: "/edit/[id]", params: { id: "new" } })}
          style={({ pressed }) => [styles.manualBtn, pressed && { opacity: 0.8 }]}
        >
          <Feather name="edit-3" size={18} color={colors.brandPrimary} />
          <Text style={styles.manualText}>Saisir ma propre recette</Text>
          <Feather name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
        {!sub.isSubscribed && !sub.statusLoading && usage && (
          <Pressable testID="import-quota-banner" onPress={() => router.push("/paywall")} style={styles.quota}>
            <Feather name="zap" size={16} color={colors.brandPrimary} />
            <Text style={styles.quotaText} testID="import-quota-text">
              {remaining > 0
                ? `${remaining} import${remaining > 1 ? "s" : ""} gratuit${remaining > 1 ? "s" : ""} restant${remaining > 1 ? "s" : ""}`
                : "Imports gratuits épuisés"}
            </Text>
            <Text style={styles.quotaLink}>Passer à Pro</Text>
          </Pressable>
        )}
        <View style={styles.segment}>
          {MODES.map((m) => {
            const active = m.key === mode;
            return (
              <Pressable
                key={m.key}
                testID={`import-mode-${m.key}`}
                onPress={() => {
                  setMode(m.key);
                  setError(null);
                }}
                style={[styles.segItem, active && styles.segItemActive]}
              >
                <Feather name={m.icon} size={16} color={active ? colors.onSurfaceInverse : colors.onSurfaceTertiary} />
                <Text style={[styles.segText, active && styles.segTextActive]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { paddingBottom: bottomChrome + spacing.xl }]}
      >
        {sharedNote && (
          <View style={styles.sharedNote} testID="import-shared-note">
            <Feather name="share" size={16} color={colors.brandPrimary} />
            <Text style={styles.sharedText}>Contenu partagé reçu : vérifiez puis importez.</Text>
          </View>
        )}
        {mode === "url" && (
          <View>
            <Text style={styles.label}>Lien de la recette</Text>
            <TextInput
              testID="import-url-input"
              value={url}
              onChangeText={setUrl}
              placeholder="https://www.marmiton.org/…"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
            />
            <Text style={styles.hint}>
              Sites de cuisine, blogs, publications Instagram ou Facebook. Si une publication est privée ou illisible,
              copiez son texte dans l’onglet « Texte ».
            </Text>
          </View>
        )}

        {mode === "text" && (
          <View>
            <Text style={styles.label}>Texte de la publication</Text>
            <TextInput
              testID="import-text-input"
              value={text}
              onChangeText={setText}
              placeholder="Collez ici la légende Instagram, le post Facebook ou la recette…"
              placeholderTextColor={colors.muted}
              multiline
              textAlignVertical="top"
              style={[styles.input, styles.textarea]}
            />
          </View>
        )}

        {mode === "photo" && (
          <View>
            {photo ? (
              <View testID="import-photo-preview">
                <Image source={{ uri: photo.uri }} style={styles.preview} contentFit="contain" />
                <Pressable testID="import-photo-remove" style={styles.linkBtn} onPress={() => setPhoto(null)}>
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

            {camState === "explain" && (
              <View style={styles.permCard} testID="camera-permission-explain">
                <Text style={styles.permTitle}>Accès à l’appareil photo</Text>
                <Text style={styles.hint}>Il permet de photographier une recette pour l’importer automatiquement.</Text>
                <View style={styles.photoBtns}>
                  <Pressable testID="camera-permission-allow" style={styles.smallCta} onPress={requestCamera}>
                    <Text style={styles.smallCtaText}>Autoriser</Text>
                  </Pressable>
                  <Pressable testID="camera-permission-later" style={styles.outlineBtn} onPress={() => setCamState("idle")}>
                    <Text style={styles.outlineText}>Plus tard</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {camState === "blocked" && (
              <View style={styles.permCard} testID="camera-permission-blocked">
                <Text style={styles.permTitle}>Appareil photo désactivé</Text>
                <Text style={styles.hint}>Activez-le dans les réglages, ou choisissez une image existante.</Text>
                <Pressable testID="camera-open-settings" style={[styles.smallCta, { marginTop: spacing.md }]} onPress={() => Linking.openSettings()}>
                  <Text style={styles.smallCtaText}>Ouvrir les réglages</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {error && (
          <View style={styles.errorBox} testID="import-error">
            <Feather name="alert-circle" size={18} color={colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Pressable
          testID="import-submit-button"
          disabled={!canSubmit}
          onPress={submit}
          style={({ pressed }) => [styles.submit, !canSubmit && styles.submitDisabled, pressed && { opacity: 0.85 }]}
        >
          {loading ? (
            <View style={styles.row}>
              <ActivityIndicator color={colors.onBrandPrimary} />
              <Text style={styles.submitText}>Extraction de la recette en cours…</Text>
            </View>
          ) : (
            <View style={styles.row}>
              <Feather name="download" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.submitText}>{error ? "Réessayer" : "Importer"}</Text>
            </View>
          )}
        </Pressable>
      </KeyboardAwareScrollView>
      <CameraModal
        visible={showCamera}
        onClose={() => setShowCamera(false)}
        onCapture={(p) => {
          setShowCamera(false);
          setPhoto(p as ImagePicker.ImagePickerAsset);
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, borderBottomWidth: 1, borderBottomColor: c.divider },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  subtitle: { fontFamily: fonts.body, fontSize: 15, color: c.muted, marginTop: 2 },
  manualBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
  },
  manualText: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  quota: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, marginTop: spacing.sm },
  quotaText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  quotaLink: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
  sharedNote: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.brandTertiary, marginBottom: spacing.md },
  sharedText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onBrandTertiary },
  segment: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.lg, padding: 4, marginTop: spacing.lg },
  segItem: { flex: 1, height: 40, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  segItemActive: { backgroundColor: c.surfaceInverse },
  segText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurfaceTertiary },
  segTextActive: { color: c.onSurfaceInverse },
  body: { padding: spacing.xl, flexGrow: 1 },
  label: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, textTransform: "uppercase", marginBottom: spacing.sm },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceSecondary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.body,
    fontSize: 16,
    color: c.onSurface,
  },
  textarea: { minHeight: 260 },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: spacing.sm },
  photoBox: { borderWidth: 1, borderStyle: "dashed", borderColor: c.borderStrong, borderRadius: radius.lg, padding: spacing.xl, alignItems: "flex-start" },
  photoTitle: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, marginTop: spacing.md },
  photoBtns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  outlineBtn: { height: 44, paddingHorizontal: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.borderStrong, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  outlineText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  preview: { width: "100%", height: 340, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44 },
  linkText: { fontFamily: fonts.medium, fontSize: 14 },
  permCard: { marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandTertiary },
  permTitle: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  smallCta: { height: 44, paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandPrimary, justifyContent: "center", alignSelf: "flex-start" },
  smallCtaText: { fontFamily: fonts.bold, fontSize: 14, color: c.onBrandPrimary },
  errorBox: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary },
  errorText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.error },
  submit: { marginTop: spacing.xl, height: 56, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  submitDisabled: { opacity: 0.4 },
  submitText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
}));
