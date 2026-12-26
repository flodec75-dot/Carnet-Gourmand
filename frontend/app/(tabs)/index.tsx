import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, recipeImageSource } from "@/src/api";
import { CATEGORIES } from "@/src/constants";
import { formatMinutes } from "@/src/utils/format";
import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

const FILTERS = ["Tous", "Favoris", ...CATEGORIES];
const EMPTY_IMG =
  "https://images.unsplash.com/photo-1495546968767-f0573cca821e?crop=entropy&cs=srgb&fm=jpg&q=70&w=900";

export default function Library() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("Tous");

  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (filter === "Favoris") params.set("favorite", "true");
  else if (filter !== "Tous") params.set("category", filter);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["recipes", q.trim(), filter],
    queryFn: () => api<Recipe[]>(`/recipes?${params.toString()}`),
  });

  const renderItem = ({ item, index }: { item: Recipe; index: number }) => {
    const time = formatMinutes((item.prep_time ?? 0) + (item.cook_time ?? 0) || null);
    return (
      <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 60)} style={styles.cardWrap}>
        <Pressable
          testID={`recipe-card-${item.recipe_id}`}
          onPress={() => router.push(`/recipe/${item.recipe_id}`)}
          style={({ pressed }) => [pressed && { opacity: 0.8 }]}
        >
          <View>
            <Image source={recipeImageSource(item.image_url, item.category)} style={styles.cardImage} contentFit="cover" transition={300} />
            {item.favorite && (
              <View style={styles.favBadge}>
                <Feather name="heart" size={14} color={colors.onBrandPrimary} />
              </View>
            )}
          </View>
          <Text style={styles.cardCat}>{item.category.toUpperCase()}</Text>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          {time && <Text style={styles.cardMeta}>{time}</Text>}
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View style={styles.root} testID="library-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Mes Recettes</Text>
          <Pressable testID="library-profile-button" onPress={() => router.push("/profile")} style={styles.avatarBtn} hitSlop={6}>
            {user?.picture ? (
              <Image source={{ uri: user.picture }} style={styles.avatar} />
            ) : (
              <Feather name="user" size={20} color={colors.onBrandTertiary} />
            )}
          </Pressable>
        </View>
        <View style={styles.search}>
          <Feather name="search" size={18} color={colors.muted} />
          <TextInput
            testID="library-search-input"
            value={q}
            onChangeText={setQ}
            placeholder="Rechercher une recette"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {!!q && (
            <Pressable testID="library-search-clear" onPress={() => setQ("")} hitSlop={12}>
              <Feather name="x" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipRow}
          contentContainerStyle={styles.chipRowContent}
        >
          {FILTERS.map((f) => {
            const active = f === filter;
            return (
              <Pressable
                key={f}
                testID={`filter-chip-${f}`}
                onPress={() => setFilter(f)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{f}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brandPrimary} testID="library-loading" />
        </View>
      ) : isError ? (
        <View style={styles.center} testID="library-error">
          <Text style={styles.emptyText}>Impossible de charger vos recettes.</Text>
          <Pressable testID="library-retry-button" style={styles.cta} onPress={() => refetch()}>
            <Text style={styles.ctaText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(r) => r.recipe_id}
          numColumns={2}
          renderItem={renderItem}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.list, { paddingBottom: bottomChrome + spacing.xl }]}
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={
            <View style={styles.empty} testID="library-empty">
              <Image source={{ uri: EMPTY_IMG }} style={styles.emptyImg} contentFit="cover" />
              <Text style={styles.emptyTitle}>
                {filter === "Tous" && !q ? "Votre carnet est vide." : "Aucun résultat."}
              </Text>
              <Text style={styles.emptyText}>
                {filter === "Tous" && !q
                  ? "Importez votre première recette depuis un lien, un texte ou une photo."
                  : "Aucune recette ne correspond à cette recherche ou ce filtre."}
              </Text>
              <Pressable testID="library-empty-import-button" style={styles.cta} onPress={() => router.push("/import")}>
                <Feather name="plus" size={18} color={colors.onBrandPrimary} />
                <Text style={styles.ctaText}>Importer une recette</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { backgroundColor: c.surface, paddingHorizontal: spacing.xl, borderBottomWidth: 1, borderBottomColor: c.divider },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatarBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatar: { width: 44, height: 44 },
  search: {
    marginTop: spacing.md,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceTertiary,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: c.onSurfaceTertiary, height: 44 },
  chipRow: { height: 56, flexGrow: 0, marginHorizontal: -spacing.xl },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.xl, alignItems: "center" },
  chip: {
    height: 36,
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: c.surfaceInverse, borderColor: c.surfaceInverse },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  chipTextActive: { color: c.onSurfaceInverse },
  list: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, flexGrow: 1 },
  column: { gap: spacing.lg },
  cardWrap: { flex: 1, marginBottom: spacing.xl, maxWidth: "50%" },
  cardImage: { width: "100%", aspectRatio: 0.85, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary },
  favBadge: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  cardCat: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: c.brandPrimary, marginTop: spacing.sm },
  cardTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, color: c.onSurface, marginTop: 2 },
  cardMeta: { fontFamily: fonts.body, fontSize: 12, color: c.muted, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  empty: { alignItems: "flex-start" },
  emptyImg: { width: "100%", height: 200, borderRadius: radius.lg },
  emptyTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginTop: spacing.xl },
  emptyText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginTop: spacing.sm },
  cta: {
    marginTop: spacing.xl,
    height: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  ctaText: { fontFamily: fonts.bold, fontSize: 15, color: c.onBrandPrimary },
}));
