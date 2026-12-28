import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, recipeImageSource } from "@/src/api";
import { fonts, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = {
  recipe: Recipe;
  onBack: () => void;
  onShare: () => void;
  onPhoto: () => void;
  onEdit: () => void;
  onToggleFavorite: () => void;
};

/** Haut de la fiche : photo, titre et boutons. */
export function RecipeHero({ recipe, onBack, onShare, onPhoto, onEdit, onToggleFavorite }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <Image source={recipeImageSource(recipe.image_url, recipe.category)} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} />
      <LinearGradient
        colors={["rgba(28,27,26,0.35)", "transparent", colors.overlay]}
        locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.heroBar, { top: insets.top + spacing.sm }]}>
        <Pressable testID="recipe-back-button" onPress={onBack} style={styles.roundBtn}>
          <Feather name="arrow-left" size={20} color={colors.onSurface} />
        </Pressable>
        <View style={styles.heroActions}>
          <Pressable testID="recipe-share-button" onPress={onShare} style={styles.roundBtn}>
            <Feather name="share-2" size={18} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="recipe-photo-button" onPress={onPhoto} style={styles.roundBtn}>
            <Feather name="camera" size={18} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="recipe-edit-button" onPress={onEdit} style={styles.roundBtn}>
            <Feather name="edit-2" size={18} color={colors.onSurface} />
          </Pressable>
          <Pressable
            testID="recipe-favorite-button"
            onPress={onToggleFavorite}
            style={[styles.roundBtn, recipe.favorite && { backgroundColor: colors.brandPrimary }]}
          >
            <Feather name="heart" size={20} color={recipe.favorite ? colors.onBrandPrimary : colors.onSurface} />
          </Pressable>
        </View>
      </View>
      <View style={styles.heroText}>
        <Text style={styles.heroCat}>{t(recipe.category).toUpperCase()}</Text>
        <Text style={styles.heroTitle} testID="recipe-title">
          {recipe.title}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  hero: { height: 380, backgroundColor: c.overlay, justifyContent: "flex-end" },
  heroBar: { position: "absolute", left: spacing.lg, right: spacing.lg, flexDirection: "row", justifyContent: "space-between" },
  heroActions: { flexDirection: "row", gap: spacing.sm },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: { padding: spacing.xl },
  heroCat: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.6, color: c.brandSecondary },
  heroTitle: { fontFamily: fonts.displayBold, fontSize: 38, lineHeight: 40, color: c.onOverlay, marginTop: spacing.xs },
}));
