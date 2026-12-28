import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, uploadRecipePhoto } from "@/src/api";
import { formatMinutes } from "@/src/utils/format";
import { CategoryChips } from "@/src/components/category-chips";
import type { PickedPhoto } from "@/src/components/crop-modal";
import { DeleteDialog } from "@/src/components/recipe/delete-dialog";
import { RecipeHero } from "@/src/components/recipe/recipe-hero";
import { RecipeNotes } from "@/src/components/recipe/recipe-notes";
import { RecipePages } from "@/src/components/recipe/recipe-pages";
import { PhotoSheet } from "@/src/components/photo-sheet";
import { PlanSheet } from "@/src/components/plan-sheet";
import { useSubscription } from "@/src/revenuecat";
import { prepareImage } from "@/src/utils/image";
import { recipeSections } from "@/src/utils/sections";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t, tn } from "@/src/i18n";

export default function RecipeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const [servings, setServings] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sub = useSubscription();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const {
    data: recipe,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["recipe", id],
    queryFn: () => api<Recipe>(`/recipes/${id}`),
  });

  const update = useMutation({
    mutationFn: (body: Partial<Recipe>) => api<Recipe>(`/recipes/${id}`, { method: "PATCH", body }),
    onMutate: () => setActionError(null),
    onSuccess: (r) => {
      qc.setQueryData(["recipe", id], r);
      qc.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: (e: Error) => setActionError(e.message || t("La modification a échoué.")),
  });

  const photo = useMutation({
    mutationFn: async (a: PickedPhoto) =>
      uploadRecipePhoto(id, await prepareImage(a)),
    onMutate: () => setActionError(null),
    onSuccess: (r) => {
      qc.setQueryData(["recipe", id], r);
      qc.invalidateQueries({ queryKey: ["recipes"] });
      setPhotoOpen(false);
    },
    onError: (e: Error) => {
      setPhotoOpen(false);
      setActionError(e.message || t("L'envoi de la photo a échoué."));
    },
  });

  const shopping = useMutation({
    mutationFn: (s: number) => api<{ added: number }>(`/shopping/from-recipe/${id}`, { method: "POST", body: { servings: s } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["shopping"] });
      setNotice(tn(r.added, "{n} ingrédient ajouté à vos courses.", "{n} ingrédients ajoutés à vos courses."));
    },
    onError: (e: Error) => setActionError(e.message || t("Impossible d'ajouter aux courses.")),
  });

  const remove = useMutation({
    mutationFn: () => api(`/recipes/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["recipes"] });
      qc.invalidateQueries({ queryKey: ["trash"] });
      qc.invalidateQueries({ queryKey: ["plan"] });
      setConfirmDelete(false);
      goBack();
    },
    onError: (e: Error) => {
      setConfirmDelete(false);
      setActionError(e.message || t("La suppression a échoué."));
    },
  });

  if (isLoading || !recipe) {
    return (
      <View style={[styles.root, styles.center]}>
        {isError ? (
          <View style={styles.center} testID="recipe-error">
            <Text style={styles.body}>{t("Impossible de charger la recette.")}</Text>
            <Pressable testID="recipe-retry-button" style={styles.smallBtn} onPress={() => refetch()}>
              <Text style={styles.smallBtnText}>{t("Réessayer")}</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={colors.brandPrimary} testID="recipe-loading" />
        )}
      </View>
    );
  }

  const current = servings ?? recipe.servings;
  const factor = current / (recipe.servings || 1);
  const onShopping = () => {
    setNotice(null);
    if (sub.statusLoading) return setNotice(t("Vérification de votre abonnement… réessayez dans un instant."));
    if (!sub.isSubscribed) return router.push("/paywall");
    shopping.mutate(current);
  };
  const meta = [
    { icon: "clock" as const, label: t("Préparation"), value: formatMinutes(recipe.prep_time) },
    { icon: "thermometer" as const, label: t("Cuisson"), value: formatMinutes(recipe.cook_time) },
  ].filter((m) => m.value);

  return (
    <View style={styles.root} testID="recipe-detail-screen">
      <KeyboardAwareScrollView
        bottomOffset={120}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}
      >
        <RecipeHero
          recipe={recipe}
          onBack={goBack}
          onShare={() => router.push({ pathname: "/share/[id]", params: { id: recipe.recipe_id } })}
          onPhoto={() => setPhotoOpen(true)}
          onEdit={() => router.push({ pathname: "/edit/[id]", params: { id: recipe.recipe_id } })}
          onToggleFavorite={() => update.mutate({ favorite: !recipe.favorite })}
        />

        <View style={styles.content}>
          {actionError && (
            <Text style={styles.actionError} testID="recipe-action-error">
              {actionError}
            </Text>
          )}
          {!!recipe.description && <Text style={styles.description}>{recipe.description}</Text>}

          {meta.length > 0 && (
            <View style={styles.metaRow}>
              {meta.map((m) => (
                <View key={m.label} style={styles.metaItem}>
                  <Feather name={m.icon} size={16} color={colors.brandPrimary} />
                  <View>
                    <Text style={styles.metaLabel}>{m.label}</Text>
                    <Text style={styles.metaValue}>{m.value}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.sectionLabel}>{t("Catégorie")}</Text>
          <CategoryChips value={recipe.category} onChange={(category) => update.mutate({ category })} testIDPrefix="recipe-category" />

          <RecipePages sections={recipeSections(recipe)} factor={factor} servings={current} onServings={setServings} />

          <Text style={[styles.sectionTitle, { marginTop: spacing.xxl }]}>{t("Mes notes")}</Text>
          <RecipeNotes
            notes={recipe.notes ?? ""}
            saving={update.isPending}
            onSave={(notes, onSaved) => update.mutate({ notes }, { onSuccess: onSaved })}
          />

          {recipe.source_url && (
            <Pressable testID="recipe-source-link" style={styles.sourceRow} onPress={() => Linking.openURL(recipe.source_url!)}>
              <Feather name="external-link" size={16} color={colors.muted} />
              <Text style={styles.sourceText} numberOfLines={1}>
                {recipe.source_url}
              </Text>
            </Pressable>
          )}

          <Pressable testID="recipe-delete-button" style={styles.deleteBtn} onPress={() => setConfirmDelete(true)}>
            <Feather name="trash-2" size={16} color={colors.error} />
            <Text style={styles.deleteText}>{t("Supprimer la recette")}</Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.md }]}>
        {notice && (
          <Text style={styles.notice} testID="recipe-notice" numberOfLines={2}>
            {notice}
          </Text>
        )}
        <View style={styles.bottomRow}>
          <Pressable
            testID="recipe-plan-button"
            onPress={() => {
              setNotice(null);
              setPlanOpen(true);
            }}
            style={styles.sideBtn}
          >
            <Feather name="calendar" size={20} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="recipe-shopping-button" onPress={onShopping} disabled={shopping.isPending} style={styles.sideBtn}>
            {shopping.isPending ? (
              <ActivityIndicator color={colors.brandPrimary} />
            ) : (
              <Feather name="shopping-cart" size={20} color={colors.onSurface} />
            )}
          </Pressable>
          <Pressable
            testID="recipe-cook-button"
            disabled={!recipe.steps.length}
            onPress={() => router.push({ pathname: "/cook/[id]", params: { id: recipe.recipe_id, servings: String(current) } })}
            style={({ pressed }) => [styles.cookBtn, { flex: 1 }, pressed && { opacity: 0.85 }]}
          >
            <Feather name="play" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.cookText}>{t("Cuisiner")}</Text>
          </Pressable>
        </View>
      </View>

      <PlanSheet
        visible={planOpen}
        recipeId={recipe.recipe_id}
        onClose={() => setPlanOpen(false)}
        onDone={(msg) => {
          setPlanOpen(false);
          setNotice(msg);
        }}
      />

      <PhotoSheet title={t("Photo de la recette")} visible={photoOpen} uploading={photo.isPending} onClose={() => setPhotoOpen(false)} onPicked={(a) => photo.mutate(a)} />

      <DeleteDialog
        visible={confirmDelete}
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { alignItems: "center", justifyContent: "center", padding: spacing.xl },
  content: { padding: spacing.xl },
  actionError: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.onError,
    backgroundColor: c.error,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.lg,
  },
  description: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.onSurface },
  metaRow: { flexDirection: "row", gap: spacing.xl, marginTop: spacing.xl },
  metaItem: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  metaLabel: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  metaValue: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.2,
    color: c.muted,
    textTransform: "uppercase",
    marginTop: spacing.xl,
  },
  sectionTitle: { fontFamily: fonts.displayBold, fontSize: 30, color: c.onSurface },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xxl, minHeight: 44 },
  sourceText: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: c.muted, textDecorationLine: "underline" },
  deleteBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, marginTop: spacing.sm },
  deleteText: { fontFamily: fonts.medium, fontSize: 14, color: c.error },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.divider,
  },
  cookBtn: {
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  cookText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  bottomRow: { flexDirection: "row", gap: spacing.sm },
  sideBtn: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceSecondary,
  },
  notice: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface, marginBottom: spacing.sm },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted },
  smallBtn: {
    marginTop: spacing.lg,
    height: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    justifyContent: "center",
  },
  smallBtnText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
}));
