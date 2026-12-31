import { useQueryClient } from "@tanstack/react-query";
import type * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, uploadRecipeImages } from "@/src/api";
import { toSharedPayload } from "@/src/share-intent";
import { ModeTabs, type ImportMode } from "@/src/components/import/mode-tabs";
import { PhotoImport } from "@/src/components/import/photo-import";
import { QuotaBanner } from "@/src/components/import/quota-banner";
import { useImportQuota } from "@/src/hooks/use-import-quota";
import { prepareImage, type PreparedImage } from "@/src/utils/image";
import { useShareIntentContext } from "expo-share-intent";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";
import { MAX_IMPORT_TEXT } from "@/src/constants";
import { locale, t } from "@/src/i18n";

export default function ImportScreen() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const [mode, setMode] = useState<ImportMode>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharedNote, setSharedNote] = useState(false);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const quota = useImportQuota();

  // Content shared from Instagram, Facebook, a browser… prefills the right mode.
  useEffect(() => {
    if (!hasShareIntent) return;
    const p = toSharedPayload(shareIntent);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (p?.kind === "image") {
      setMode("photo");
      setPhotos([{ uri: p.uri, fileName: p.name, mimeType: p.mimeType, width: 0, height: 0 } as ImagePicker.ImagePickerAsset]);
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

  const extraChars = text.length - MAX_IMPORT_TEXT;
  const canSubmit =
    !loading &&
    ((mode === "url" && url.trim().length > 5) || (mode === "text" && text.trim().length > 20 && extraChars <= 0) || (mode === "photo" && photos.length > 0));

  const submit = async () => {
    if (loading) return;
    if (quota.statusLoading) {
      setError(t("Vérification de votre abonnement… réessayez dans un instant."));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (!(await quota.canImport())) {
        setLoading(false);
        router.push("/paywall");
        return;
      }
    } catch {
      setError(t("Connexion impossible. Vérifiez votre réseau et réessayez."));
      setLoading(false);
      return;
    }
    try {
      let recipe: Recipe;
      if (mode === "url") recipe = await api<Recipe>("/import/url", { method: "POST", body: { url: url.trim() } });
      else if (mode === "text") recipe = await api<Recipe>("/import/text", { method: "POST", body: { text } });
      else {
        // Une par une : préparer toutes les photos en même temps peut saturer la mémoire du téléphone.
        const pages: PreparedImage[] = [];
        for (const photo of photos) pages.push(await prepareImage(photo));
        recipe = await uploadRecipeImages(pages);
      }
      qc.invalidateQueries({ queryKey: ["recipes"] });
      qc.invalidateQueries({ queryKey: ["usage"] });
      setUrl("");
      setText("");
      setPhotos([]);
      setSharedNote(false);
      router.push(`/recipe/${recipe.recipe_id}`);
    } catch (e: any) {
      setError(e?.message || t("Impossible d'importer la recette. Vérifiez le lien ou le texte."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root} testID="import-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.title}>{t("Importer")}</Text>
        <Text style={styles.subtitle}>{t("L’IA récupère et met en forme la recette pour vous.")}</Text>
        <Pressable
          testID="import-manual-button"
          onPress={() => router.push({ pathname: "/edit/[id]", params: { id: "new" } })}
          style={({ pressed }) => [styles.manualBtn, pressed && { opacity: 0.8 }]}
        >
          <Feather name="edit-3" size={18} color={colors.brandPrimary} />
          <Text style={styles.manualText}>{t("Saisir ma propre recette")}</Text>
          <Feather name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
        {quota.remaining !== null && <QuotaBanner remaining={quota.remaining} onPress={() => router.push("/paywall")} />}
        <ModeTabs
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
        />
      </View>

      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { paddingBottom: bottomChrome + spacing.xl }]}
      >
        {sharedNote && (
          <View style={styles.sharedNote} testID="import-shared-note">
            <Feather name="share" size={16} color={colors.brandPrimary} />
            <Text style={styles.sharedText}>{t("Contenu partagé reçu : vérifiez puis importez.")}</Text>
          </View>
        )}
        {mode === "url" && (
          <View>
            <Text style={styles.label}>{t("Lien de la recette")}</Text>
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
              {t("Sites de cuisine, blogs, publications Instagram ou Facebook. Si une publication est privée ou illisible, copiez son texte dans l’onglet « Texte ».")}
            </Text>
          </View>
        )}

        {mode === "text" && (
          <View>
            <Text style={styles.label}>{t("Texte de la publication")}</Text>
            <TextInput
              testID="import-text-input"
              value={text}
              onChangeText={setText}
              placeholder={t("Collez ici la légende Instagram, le post Facebook ou la recette…")}
              placeholderTextColor={colors.muted}
              multiline
              textAlignVertical="top"
              style={[styles.input, styles.textarea]}
            />
            <Text style={[styles.counter, extraChars > 0 && styles.counterOver]} testID="import-text-counter">
              {t("{n} / {max} caractères", { n: text.length.toLocaleString(locale()), max: MAX_IMPORT_TEXT.toLocaleString(locale()) })}
            </Text>
            {extraChars > 0 && (
              <Text style={styles.tooLong} testID="import-text-too-long">
                {t("Texte trop long (en trop : {n}). Gardez seulement la partie avec la recette.", { n: extraChars.toLocaleString(locale()) })}
              </Text>
            )}
          </View>
        )}

        {mode === "photo" && <PhotoImport photos={photos} onChange={setPhotos} onError={setError} />}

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
              <Text style={styles.submitText}>{t("Extraction de la recette en cours…")}</Text>
            </View>
          ) : (
            <View style={styles.row}>
              <Feather name="download" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.submitText}>{error ? t("Réessayer") : t("Importer")}</Text>
            </View>
          )}
        </Pressable>
      </KeyboardAwareScrollView>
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
  sharedNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: c.brandTertiary,
    marginBottom: spacing.md,
  },
  sharedText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onBrandTertiary },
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
  counter: { fontFamily: fonts.body, fontSize: 13, color: c.muted, marginTop: spacing.sm, textAlign: "right" },
  counterOver: { fontFamily: fonts.bold, color: c.error },
  tooLong: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.error, marginTop: spacing.xs },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: spacing.sm },
  errorBox: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceTertiary,
  },
  errorText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.error },
  submit: {
    marginTop: spacing.xl,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
}));
