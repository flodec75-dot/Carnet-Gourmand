import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api } from "@/src/api";
import { CATEGORIES } from "@/src/constants";
import { DeleteDialog } from "@/src/components/recipe/delete-dialog";
import { fonts, radius, spacing } from "@/src/fonts";
import { t, tn } from "@/src/i18n";
import { useSubscription } from "@/src/revenuecat";
import { makeStyles, useTheme } from "@/src/theme";

type TopProps = { count: number; total: number; onClose: () => void; onToggleAll: () => void };

/** Remplace le titre de la liste pendant une sélection. */
export function SelectionTopBar({ count, total, onClose, onToggleAll }: TopProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.top} testID="selection-top-bar">
      <Pressable testID="selection-close" accessibilityLabel={t("Annuler la sélection")} onPress={onClose} style={styles.close} hitSlop={6}>
        <Feather name="x" size={24} color={colors.onSurface} />
      </Pressable>
      <Text style={styles.count} testID="selection-count" numberOfLines={1}>{tn(count, "{n} sélectionnée", "{n} sélectionnées")}</Text>
      <Pressable testID="selection-all" onPress={onToggleAll} hitSlop={8} style={styles.all}>
        <Text style={styles.allText}>{count === total ? t("Tout désélectionner") : t("Tout sélectionner")}</Text>
      </Pressable>
    </View>
  );
}

type Batch = { action: "delete" | "favorite" | "unfavorite" | "category"; category?: string };
type ActionsProps = { recipes: Recipe[]; bottomInset: number; onDone: (message: string) => void; onError: (message: string) => void };

/** Actions sur les recettes sélectionnées. */
export function SelectionActions({ recipes, bottomInset, onDone, onError }: ActionsProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const qc = useQueryClient();
  const sub = useSubscription();
  const [confirm, setConfirm] = useState(false);
  const [categories, setCategories] = useState(false);
  const ids = recipes.map((r) => r.recipe_id);
  const allFavorite = recipes.length > 0 && recipes.every((r) => r.favorite);

  const batch = useMutation({
    mutationFn: (body: Batch) => api<{ count: number }>("/recipes/batch", { method: "POST", body: { recipe_ids: ids, ...body } }),
    onSuccess: (r, { action }) =>
      onDone(action === "delete" ? tn(r.count, "{n} recette mise à la corbeille.", "{n} recettes mises à la corbeille.") : tn(r.count, "{n} recette modifiée.", "{n} recettes modifiées.")),
    onError: (e: Error) => onError(e.message || t("L'action a échoué. Réessayez.")),
    onSettled: () => {
      setConfirm(false);
      setCategories(false);
      void qc.invalidateQueries({ queryKey: ["recipes"] });
      void qc.invalidateQueries({ queryKey: ["recipe"] });
      void qc.invalidateQueries({ queryKey: ["trash"] });
      void qc.invalidateQueries({ queryKey: ["plan"] });
    },
  });
  const shopping = useMutation({
    mutationFn: async () => {
      let added = 0;
      for (const id of ids) added += (await api<{ added: number }>(`/shopping/from-recipe/${id}`, { method: "POST", body: {} })).added;
      return added;
    },
    onSuccess: (n) => onDone(tn(n, "{n} ingrédient ajouté à vos courses.", "{n} ingrédients ajoutés à vos courses.")),
    onError: (e: Error) => onError(e.message || t("Impossible d'ajouter aux courses.")),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["shopping"] }),
  });

  const busy = batch.isPending || shopping.isPending;
  const disabled = busy || !ids.length;
  const actions = [
    { id: "favorite", icon: "heart", label: allFavorite ? t("Retirer") : t("Favori"), color: colors.onSurface, onPress: () => batch.mutate({ action: allFavorite ? "unfavorite" : "favorite" }) },
    { id: "category", icon: "tag", label: t("Catégorie"), color: colors.onSurface, onPress: () => setCategories(true) },
    ...(sub.isSubscribed ? [{ id: "shopping", icon: "shopping-cart", label: t("Courses"), color: colors.onSurface, onPress: () => shopping.mutate() } as const] : []),
    { id: "delete", icon: "trash-2", label: t("Supprimer"), color: colors.error, onPress: () => setConfirm(true) },
  ] as const;

  return (
    <View style={[styles.bottom, { paddingBottom: bottomInset + spacing.sm }]} testID="selection-actions">
      {busy && !confirm && !categories ? (
        <ActivityIndicator color={colors.brandPrimary} style={styles.action} />
      ) : (
        actions.map((a) => (
          <Pressable key={a.id} testID={`selection-${a.id}`} onPress={a.onPress} disabled={disabled} style={[styles.action, disabled && { opacity: 0.4 }]}>
            <Feather name={a.icon} size={20} color={a.color} />
            <Text style={[styles.actionText, { color: a.color }]} numberOfLines={1}>{a.label}</Text>
          </Pressable>
        ))
      )}

      <DeleteDialog visible={confirm} pending={batch.isPending} count={ids.length} onConfirm={() => batch.mutate({ action: "delete" })} onCancel={() => setConfirm(false)} />

      <Modal visible={categories} transparent animationType="fade" onRequestClose={() => setCategories(false)}>
        <Pressable style={styles.backdrop} onPress={() => setCategories(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="selection-category-sheet">
            <Text style={styles.sheetTitle}>{t("Changer la catégorie")}</Text>
            <View style={styles.chips}>
              {CATEGORIES.map((category) => (
                <Pressable key={category} testID={`selection-category-${category}`} disabled={busy} onPress={() => batch.mutate({ action: "category", category })} style={[styles.chip, busy && { opacity: 0.4 }]}>
                  <Text style={styles.chipText}>{t(category)}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 53 },
  close: { width: 44, height: 44, justifyContent: "center" },
  count: { flex: 1, fontFamily: fonts.bold, fontSize: 17, color: c.onSurface },
  all: { minHeight: 44, justifyContent: "center" },
  allText: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
  bottom: { flexDirection: "row", paddingTop: spacing.sm, paddingHorizontal: spacing.sm, backgroundColor: c.surfaceSecondary, borderTopWidth: 1, borderTopColor: c.border },
  action: { flex: 1, height: 52, alignItems: "center", justifyContent: "center", gap: 4 },
  actionText: { fontFamily: fonts.medium, fontSize: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginBottom: spacing.lg },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { height: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center" },
  chipText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
