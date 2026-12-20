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
import { DeleteDialog } from "@/src/components/recipe/delete-dialog";
import { IngredientList } from "@/src/components/recipe/ingredient-list";
import { RecipeHero } from "@/src/components/recipe/recipe-hero";
import { RecipeNotes } from "@/src/components/recipe/recipe-notes";
import { ServingsStepper } from "@/src/components/recipe/servings-stepper";
import { StepList } from "@/src/components/recipe/step-list";
import { PhotoSheet } from "@/src/components/photo-sheet";
import { PlanSheet } from "@/src/components/plan-sheet";
import { useSubscription } from "@/src/revenuecat";
import { prepareImage } from "@/src/utils/image";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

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
    onError: (e: Error) => setActionError(e.message || "La modification a échoué."),
  });

  const photo = useMutation({
    mutationFn: async (a: { uri: string; fileName?: string | null; mimeType?: string | null; width?: number; height?: number }) =>
      uploadRecipePhoto(id, await prepareImage(a)),
    onMutate: () => setActionError(null),
    onSuccess: (r) => {
      qc.setQueryData(["recipe", id], r);
      qc.invalidateQueries({ queryKey: ["recipes"] });
      setPhotoOpen(false);
    },
    onError: (e: Error) => {
      setPhotoOpen(false);
      setActionError(e.message || "L'envoi de la photo a échoué.");
    },
  });

  const shopping = useMutation({
    mutationFn: (s: number) => api<{ added: number }>(`/shopping/from-recipe/${id}`, { method: "POST", body: { servings: s } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["shopping"] });
      setNotice(`${r.added} ingrédient${r.added > 1 ? "s" : ""} ajouté${r.added > 1 ? "s" : ""} à vos courses.`);
    },
    onError: (e: Error) => setActionError(e.message || "Impossible d'ajouter aux courses."),
  });

  const remove = useMutation({
    mutationFn: () => api(`/recipes/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["recipes"] });
      setConfirmDelete(false);
      goBack();
    },
    onError: (e: Error) => {
      setConfirmDelete(false);
      setActionError(e.message || "La suppression a échoué.");
    },
  });

  if (isLoading || !recipe) {
    return (
      <View style={[styles.root, styles.center]}>
        {isError ? (
          <View style={styles.center} testID="recipe-error">
            <Text style={styles.body}>Impossible de charger la recette.</Text>
            <Pressable testID="recipe-retry-button" style={styles.smallBtn} onPress={() => refetch()}>
              <Text style={styles.smallBtnText}>Réessayer</Text>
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
    if (sub.statusLoading) return setNotice("Vérification de votre abonnement… réessayez dans un instant.");
    if (!sub.isSubscribed) return router.push("/paywall");
    shopping.mutate(current);
  };
  const meta = [
    { icon: "clock" as const, label: "Préparation", value: formatMinutes(recipe.prep_time) },
    { icon: "thermometer" as const, label: "Cuisson", value: formatMinutes(recipe.cook_time) },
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

          <Text style={styles.sectionLabel}>Catégorie</Text>
          <CategoryChips value={recipe.category} onChange={(category) => update.mutate({ category })} testIDPrefix="recipe-category" />

          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Ingrédients</Text>
            <ServingsStepper value={current} onChange={setServings} />
          </View>
          <IngredientList ingredients={recipe.ingredients} factor={factor} />

          <Text style={[styles.sectionTitle, { marginTop: spacing.xxl }]}>Préparation</Text>
          <StepList steps={recipe.steps} />

          <Text style={[styles.sectionTitle, { marginTop: spacing.xxl }]}>Mes notes</Text>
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
            <Text style={styles.deleteText}>Supprimer la recette</Text>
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
            <Text style={styles.cookText}>Cuisiner</Text>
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

      <PhotoSheet visible={photoOpen} uploading={photo.isPending} onClose={() => setPhotoOpen(false)} onPicked={(a) => photo.mutate(a)} />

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
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.xl },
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
