import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { Feather } from "@react-native-vector-icons/feather";

import type { Section } from "@/src/api";
import { IngredientList } from "@/src/components/recipe/ingredient-list";
import { SectionTabs } from "@/src/components/recipe/section-tabs";
import { ServingsStepper } from "@/src/components/recipe/servings-stepper";
import { StepList } from "@/src/components/recipe/step-list";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { sectionLabel } from "@/src/utils/sections";
import { t } from "@/src/i18n";

type Props = { sections: Section[]; factor: number; servings: number; onServings: (servings: number) => void };

/** Distance à parcourir avec le doigt pour changer de page. */
const SWIPE_DISTANCE = 50;

/** Ingrédients et étapes : une page par partie, à parcourir avec les onglets ou en balayant l'écran. */
export function RecipePages({ sections, factor, servings, onServings }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [page, setPage] = useState(0);
  const index = Math.min(page, sections.length - 1); // une partie a pu être supprimée entre-temps
  const section = sections[index];
  const next = sections[index + 1];
  const several = sections.length > 1;

  const goTo = (i: number) => setPage(Math.max(0, Math.min(i, sections.length - 1)));
  const swipe = usePanGesture({
    enabled: several,
    runOnJS: true,
    // Un geste vertical reste un défilement de la fiche.
    activeOffsetX: [-20, 20],
    failOffsetY: [-15, 15],
    onDeactivate: (e) => {
      if (Math.abs(e.translationX) >= SWIPE_DISTANCE) goTo(index + (e.translationX < 0 ? 1 : -1));
    },
  });

  return (
    <View>
      {several && <SectionTabs labels={sections.map((s, i) => sectionLabel(s.name, i))} index={index} onChange={goTo} />}
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View testID={`recipe-section-${index}`} collapsable={false}>
          <View style={styles.head}>
            <Text style={styles.title}>{t("Ingrédients")}</Text>
            <ServingsStepper value={servings} onChange={onServings} />
          </View>
          {several && !section.ingredients.length && <Text style={styles.empty}>{t("Aucun ingrédient dans cette partie.")}</Text>}
          <IngredientList ingredients={section.ingredients} factor={factor} />

          <Text style={[styles.title, styles.steps]}>{t("Préparation")}</Text>
          {several && !section.steps.length && <Text style={styles.empty}>{t("Aucune étape dans cette partie.")}</Text>}
          <StepList steps={section.steps} />

          {next && (
            <Pressable testID="recipe-next-section" onPress={() => goTo(index + 1)} style={styles.next}>
              <Text style={styles.nextText} numberOfLines={1}>
                {t("Partie suivante : {name}", { name: sectionLabel(next.name, index + 1) })}
              </Text>
              <Feather name="arrow-right" size={18} color={colors.brandPrimary} />
            </Pressable>
          )}
        </View>
      </GestureDetector>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.xl },
  title: { fontFamily: fonts.displayBold, fontSize: 30, color: c.onSurface },
  steps: { marginTop: spacing.xxl },
  empty: { fontFamily: fonts.body, fontSize: 15, color: c.muted, marginTop: spacing.sm },
  next: {
    minHeight: 48,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  nextText: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
}));
