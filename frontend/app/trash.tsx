import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, recipeImageSource } from "@/src/api";
import { DeleteDialog } from "@/src/components/recipe/delete-dialog";
import { TRASH_DAYS } from "@/src/constants";
import { fonts, radius, spacing } from "@/src/fonts";
import { t, tn } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";
import { daysLeft } from "@/src/utils/dates";

/** Corbeille : récupérer une recette supprimée, ou l'effacer pour de bon. */
export default function Trash() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  /** Recettes à effacer, en attente de confirmation. */
  const [toErase, setToErase] = useState<string[]>([]);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["trash"], queryFn: () => api<Recipe[]>("/recipes/trash") });
  const recipes = data ?? [];

  const act = useMutation({
    mutationFn: ({ action, ids }: { action: "restore" | "purge"; ids: string[] }) =>
      api<{ count: number }>("/recipes/batch", { method: "POST", body: { recipe_ids: ids, action } }),
    onSettled: () => {
      setToErase([]);
      for (const key of ["trash", "recipes", "recipe", "plan"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });

  return (
    <View style={styles.root} testID="trash-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="trash-back-button" accessibilityLabel={t("Retour")} onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} style={styles.back} hitSlop={6}>
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t("Corbeille")}</Text>
          {recipes.length > 0 && (
            <Pressable testID="trash-empty-button" onPress={() => setToErase(recipes.map((r) => r.recipe_id))} disabled={act.isPending} style={styles.emptyBtn} hitSlop={6}>
              <Text style={styles.emptyText}>{t("Tout vider")}</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.muted}>{t("Les recettes supprimées restent ici {n} jours, puis sont effacées définitivement.", { n: TRASH_DAYS })}</Text>
        {act.isError && <Text style={styles.error} testID="trash-error">{act.error.message || t("L'action a échoué. Réessayez.")}</Text>}
      </View>

      {isLoading ? (
        <ActivityIndicator color={colors.brandPrimary} style={styles.center} />
      ) : isError ? (
        <View style={styles.center} testID="trash-load-error">
          <Text style={styles.muted}>{t("Impossible de charger vos recettes.")}</Text>
          <Pressable testID="trash-retry-button" onPress={() => refetch()} style={styles.emptyBtn}>
            <Text style={styles.restoreText}>{t("Réessayer")}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={recipes}
          keyExtractor={(r) => r.recipe_id}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.xl }}
          ListEmptyComponent={
            <View style={styles.center} testID="trash-is-empty">
              <Feather name="trash-2" size={32} color={colors.muted} />
              <Text style={styles.muted}>{t("La corbeille est vide.")}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.row} testID={`trash-item-${item.recipe_id}`}>
              <Image source={recipeImageSource(item.image_url, item.category)} style={styles.thumb} contentFit="cover" />
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.days}>{tn(daysLeft(item.deleted_at, TRASH_DAYS), "Encore {n} jour", "Encore {n} jours")}</Text>
                <Pressable testID={`trash-restore-${item.recipe_id}`} onPress={() => act.mutate({ action: "restore", ids: [item.recipe_id] })} disabled={act.isPending} style={[styles.restore, act.isPending && styles.dim]}>
                  <Feather name="rotate-ccw" size={16} color={colors.brandPrimary} />
                  <Text style={styles.restoreText}>{t("Récupérer")}</Text>
                </Pressable>
              </View>
              <Pressable testID={`trash-erase-${item.recipe_id}`} accessibilityLabel={t("Supprimer définitivement")} onPress={() => setToErase([item.recipe_id])} disabled={act.isPending} style={[styles.erase, act.isPending && styles.dim]}>
                <Feather name="x" size={20} color={colors.error} />
              </Pressable>
            </View>
          )}
        />
      )}

      <DeleteDialog
        forever
        visible={toErase.length > 0}
        pending={act.isPending}
        count={toErase.length}
        onConfirm={() => act.mutate({ action: "purge", ids: toErase })}
        onCancel={() => setToErase([])}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  emptyBtn: { minHeight: 44, justifyContent: "center" },
  emptyText: { fontFamily: fonts.bold, fontSize: 14, color: c.error },
  muted: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.sm },
  center: { alignItems: "center", gap: spacing.md, marginTop: spacing.xxxl },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  thumb: { width: 88, height: 88, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  info: { flex: 1 },
  name: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, color: c.onSurface },
  days: { fontFamily: fonts.body, fontSize: 13, color: c.muted, marginTop: 2 },
  restore: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44, alignSelf: "flex-start" },
  restoreText: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
  erase: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.4 },
}));
