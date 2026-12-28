import { useQuery } from "@tanstack/react-query";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api } from "@/src/api";
import { formatQty } from "@/src/utils/format";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { cookSteps, recipeSections, sectionLabel } from "@/src/utils/sections";
import { t } from "@/src/i18n";

export default function CookMode() {
  const { id, servings } = useLocalSearchParams<{ id: string; servings?: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === "web") return;
    activateKeepAwakeAsync("cook").catch(() => {});
    return () => {
      deactivateKeepAwake("cook").catch(() => {});
    };
  }, []);

  const close = () => (router.canGoBack() ? router.back() : router.replace(`/recipe/${id}`));
  const { colors } = useTheme();
  const styles = useStyles();
  const [step, setStep] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);

  const { data: recipe } = useQuery({ queryKey: ["recipe", id], queryFn: () => api<Recipe>(`/recipes/${id}`) });

  if (!recipe) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }

  const sections = recipeSections(recipe);
  const steps = cookSteps(sections);
  const total = steps.length;
  const currentStep = steps[step];
  const factor = (Number(servings) || recipe.servings) / (recipe.servings || 1);
  const last = step >= total - 1;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.lg }]} testID="cook-mode-screen">
      <View style={styles.top}>
        <Pressable testID="cook-close-button" onPress={close} style={styles.iconBtn}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </Pressable>
        <Pressable testID="cook-ingredients-button" onPress={() => setShowIngredients(true)} style={styles.ingBtn}>
          <Feather name="list" size={16} color={colors.onSurface} />
          <Text style={styles.ingBtnText}>{t("Ingrédients")}</Text>
        </Pressable>
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((step + 1) / total) * 100}%` }]} />
      </View>

      {currentStep?.part && (
        <Text style={styles.partLabel} numberOfLines={1} testID="cook-part-name">
          {currentStep.part}
        </Text>
      )}
      <Text style={styles.stepLabel} testID="cook-step-indicator">
        {t("Étape {n} sur {total}", { n: currentStep?.number ?? 1, total: currentStep?.total ?? total })}
      </Text>
      <Text style={styles.recipeTitle} numberOfLines={1}>{recipe.title}</Text>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: spacing.xl }}>
        <Animated.Text key={step} entering={FadeIn.duration(250)} style={styles.instruction} testID="cook-step-text">
          {currentStep?.text}
        </Animated.Text>
      </ScrollView>

      <View style={styles.nav}>
        <Pressable
          testID="cook-prev-button"
          disabled={step === 0}
          onPress={() => setStep((s) => Math.max(0, s - 1))}
          style={[styles.navBtn, styles.navSecondary, step === 0 && { opacity: 0.35 }]}
        >
          <Feather name="chevron-left" size={22} color={colors.onSurface} />
          <Text style={styles.navSecondaryText}>{t("Précédent")}</Text>
        </Pressable>
        <Pressable
          testID="cook-next-button"
          onPress={() => (last ? close() : setStep((s) => s + 1))}
          style={[styles.navBtn, styles.navPrimary]}
        >
          <Text style={styles.navPrimaryText}>{last ? t("Terminé") : t("Suivant")}</Text>
          <Feather name={last ? "check" : "chevron-right"} size={22} color={colors.onBrandPrimary} />
        </Pressable>
      </View>

      <Modal visible={showIngredients} transparent animationType="slide" onRequestClose={() => setShowIngredients(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowIngredients(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="cook-ingredients-sheet">
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("Ingrédients")}</Text>
              <Pressable testID="cook-ingredients-close" onPress={() => setShowIngredients(false)} style={styles.iconBtn}>
                <Feather name="x" size={22} color={colors.onSurface} />
              </Pressable>
            </View>
            <ScrollView>
              {sections.map((s, n) => (
                <View key={n}>
                  {sections.length > 1 && s.ingredients.length > 0 && <Text style={styles.sheetPart}>{sectionLabel(s.name, n)}</Text>}
                  {s.ingredients.map((ing, i) => (
                    <View key={i} style={styles.ingRow}>
                      <Text style={styles.ingQty}>{[formatQty(ing.quantity, factor), ing.unit].filter(Boolean).join(" ")}</Text>
                      <Text style={styles.ingName}>{ing.name}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface, paddingHorizontal: spacing.xl },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  ingBtn: { height: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  ingBtnText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  progressTrack: { height: 4, backgroundColor: c.surfaceTertiary, borderRadius: 2, marginTop: spacing.lg, overflow: "hidden" },
  progressFill: { height: 4, backgroundColor: c.brandPrimary },
  partLabel: { fontFamily: fonts.bold, fontSize: 18, color: c.onSurface, marginTop: spacing.xl, marginBottom: -spacing.lg },
  stepLabel: { fontFamily: fonts.displayBold, fontSize: 36, color: c.brandPrimary, marginTop: spacing.xl },
  recipeTitle: { fontFamily: fonts.medium, fontSize: 14, color: c.muted },
  instruction: { fontFamily: fonts.medium, fontSize: 26, lineHeight: 38, color: c.onSurface },
  nav: { flexDirection: "row", gap: spacing.md },
  navBtn: { flex: 1, height: 64, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  navSecondary: { borderWidth: 1, borderColor: c.borderStrong },
  navSecondaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface },
  navPrimary: { backgroundColor: c.brandPrimary },
  navPrimaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { maxHeight: "75%", backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: 30, color: c.onSurface },
  sheetPart: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface, marginTop: spacing.lg },
  ingRow: { flexDirection: "row", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider, gap: spacing.lg },
  ingQty: { width: 96, fontFamily: fonts.bold, fontSize: 17, color: c.brandPrimary },
  ingName: { flex: 1, fontFamily: fonts.body, fontSize: 17, lineHeight: 24, color: c.onSurface },
}));
