import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, recipeImageSource } from "@/src/api";
import { formatMinutes, formatQty, recipeAsText } from "@/src/utils/format";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { recipeSections, sectionLabel } from "@/src/utils/sections";
import { t, tn } from "@/src/i18n";

const MAX_INGREDIENTS = 12;

export default function ShareRecipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const cardRef = useRef<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { data: recipe } = useQuery({ queryKey: ["recipe", id], queryFn: () => api<Recipe>(`/recipes/${id}`) });
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const canShareImage = Platform.OS !== "web";

  const shareImage = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const uri = await captureRef(cardRef, { format: "png", quality: 1 });
      if (!(await Sharing.isAvailableAsync())) throw new Error("unavailable");
      await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: recipe?.title, UTI: "public.png" });
    } catch {
      setMessage(t("Impossible de partager l’image. Essayez le partage en texte."));
    } finally {
      setBusy(false);
    }
  };

  const shareText = async () => {
    if (!recipe) return;
    setMessage(null);
    const text = recipeAsText(recipe);
    try {
      if (Platform.OS === "web" && typeof navigator !== "undefined" && !navigator.share) {
        await navigator.clipboard.writeText(text);
        setMessage(t("Recette copiée dans le presse-papiers."));
        return;
      }
      await Share.share({ message: text, title: recipe.title });
      if (Platform.OS === "web") setMessage(t("Recette partagée."));
    } catch {
      setMessage(t("Le partage a été annulé."));
    }
  };

  if (!recipe) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.brandPrimary} testID="share-loading" />
      </View>
    );
  }

  const time = formatMinutes((recipe.prep_time ?? 0) + (recipe.cook_time ?? 0) || null);
  const sections = recipeSections(recipe);
  const all = sections.flatMap((s, i) => s.ingredients.map((ing, n) => ({ ...ing, part: n === 0 ? sectionLabel(s.name, i) : null })));
  const shown = all.slice(0, MAX_INGREDIENTS);
  const more = all.length - shown.length;

  return (
    <View style={styles.root} testID="share-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="share-close-button" onPress={goBack} style={styles.headerBtn} hitSlop={6}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("Partager")}</Text>
        <View style={styles.headerBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View ref={cardRef} collapsable={false} style={styles.card} testID="share-card">
          <Image source={recipeImageSource(recipe.image_url, recipe.category)} style={styles.cardImage} contentFit="cover" />
          <View style={styles.cardBody}>
            <Text style={styles.cardCat}>{t(recipe.category).toUpperCase()}</Text>
            <Text style={styles.cardTitle}>{recipe.title}</Text>
            <View style={styles.metaRow}>
              <Feather name="users" size={14} color={colors.brandPrimary} />
              <Text style={styles.meta}>{recipe.servings} {t("pers.")}</Text>
              {time && (
                <>
                  <Feather name="clock" size={14} color={colors.brandPrimary} />
                  <Text style={styles.meta}>{time}</Text>
                </>
              )}
              <Feather name="list" size={14} color={colors.brandPrimary} />
              <Text style={styles.meta}>{tn(recipe.steps.length, "{n} étape", "{n} étapes")}</Text>
            </View>
            <View style={styles.divider} />
            <Text style={styles.cardSection}>{t("Ingrédients")}</Text>
            {shown.map((ing, i) => (
              <View key={i}>
                {sections.length > 1 && ing.part && <Text style={styles.part}>{ing.part}</Text>}
                <View style={styles.ingRow}>
                  <Text style={styles.ingQty}>{[formatQty(ing.quantity, 1), ing.unit].filter(Boolean).join(" ")}</Text>
                  <Text style={styles.ingName}>{ing.name}</Text>
                </View>
              </View>
            ))}
            {more > 0 && <Text style={styles.more}>{tn(more, "+ {n} autre ingrédient", "+ {n} autres ingrédients")}</Text>}
            <View style={styles.brand}>
              <Feather name="book-open" size={14} color={colors.muted} />
              <Text style={styles.brandText}>Carnet Gourmand</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.md }]}>
        {message && (
          <Text style={styles.message} testID="share-message">
            {message}
          </Text>
        )}
        {canShareImage && (
          <Pressable testID="share-image-button" onPress={shareImage} disabled={busy} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}>
            {busy ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <Feather name="image" size={18} color={colors.onBrandPrimary} />
                <Text style={styles.primaryText}>{t("Partager la fiche")}</Text>
              </>
            )}
          </Pressable>
        )}
        <Pressable testID="share-text-button" onPress={shareText} style={canShareImage ? styles.secondary : styles.primary}>
          <Feather name="type" size={18} color={canShareImage ? colors.onSurface : colors.onBrandPrimary} />
          <Text style={canShareImage ? styles.secondaryText : styles.primaryText}>{t("Partager en texte")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surfaceTertiary },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  headerBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontFamily: fonts.displayBold, fontSize: 24, color: c.onSurface },
  scroll: { padding: spacing.xl },
  card: { backgroundColor: c.surface, borderRadius: radius.lg, overflow: "hidden" },
  cardImage: { width: "100%", aspectRatio: 4 / 3, backgroundColor: c.overlay },
  cardBody: { padding: spacing.xl },
  cardCat: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, color: c.brandPrimary },
  cardTitle: { fontFamily: fonts.displayBold, fontSize: 32, lineHeight: 34, color: c.onSurface, marginTop: spacing.xs },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.md, flexWrap: "wrap" },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: c.onSurface, marginRight: spacing.sm },
  divider: { height: 1, backgroundColor: c.divider, marginVertical: spacing.lg },
  cardSection: { fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface, marginBottom: spacing.xs },
  part: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface, marginTop: spacing.sm },
  ingRow: { flexDirection: "row", gap: spacing.md, paddingVertical: 4 },
  ingQty: { width: 80, fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
  ingName: { flex: 1, fontFamily: fonts.body, fontSize: 14, color: c.onSurface },
  more: { fontFamily: fonts.medium, fontSize: 13, color: c.muted, marginTop: spacing.xs },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.xl },
  brandText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, color: c.muted },
  actions: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.divider },
  message: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface, textAlign: "center" },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: c.brandPrimary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  secondary: { height: 52, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  secondaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface },
}));
