import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api } from "@/src/api";
import { CategoryChips } from "@/src/components/category-chips";
import { findInvalidQuantity, fromIngDrafts, fromStepDrafts, newStep, parseInt0, toIngDraft } from "@/src/components/edit/draft";
import { IngredientsEditor } from "@/src/components/edit/ingredients-editor";
import { StepsEditor } from "@/src/components/edit/steps-editor";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const EMPTY_RECIPE: Recipe = {
  recipe_id: "",
  title: "",
  description: "",
  image_url: null,
  source_url: null,
  source_type: "manual",
  servings: 4,
  prep_time: null,
  cook_time: null,
  category: "Plat",
  ingredients: [{ quantity: null, unit: "", name: "" }],
  steps: [""],
  favorite: false,
  notes: "",
  created_at: "",
};

export default function EditRecipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const {
    data: recipe,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["recipe", id],
    queryFn: () => api<Recipe>(`/recipes/${id}`),
    enabled: !isNew,
  });
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  if (isNew) return <EditForm recipe={EMPTY_RECIPE} isNew />;
  if (!recipe) {
    return (
      <View style={[styles.root, styles.center]}>
        {isError ? (
          <View style={styles.center} testID="edit-load-error">
            <Text style={styles.body}>Impossible de charger la recette.</Text>
            <Pressable testID="edit-retry-button" style={styles.retryBtn} onPress={() => refetch()}>
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
            <Pressable
              testID="edit-load-back-button"
              style={styles.headerBtn}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            >
              <Text style={styles.addText}>Retour</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={colors.brandPrimary} testID="edit-loading" />
        )}
      </View>
    );
  }
  return <EditForm recipe={recipe} />;
}

function EditForm({ recipe, isNew = false }: { recipe: Recipe; isNew?: boolean }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const [title, setTitle] = useState(recipe.title);
  const [description, setDescription] = useState(recipe.description);
  const [servings, setServings] = useState(String(recipe.servings));
  const [prep, setPrep] = useState(recipe.prep_time != null ? String(recipe.prep_time) : "");
  const [cook, setCook] = useState(recipe.cook_time != null ? String(recipe.cook_time) : "");
  const [ings, setIngs] = useState(() => recipe.ingredients.map(toIngDraft));
  const [steps, setSteps] = useState(() => recipe.steps.map((s) => newStep(s)));
  const [category, setCategory] = useState(recipe.category);
  const [error, setError] = useState<string | null>(null);
  const goBack = () =>
    router.canGoBack()
      ? router.back()
      : isNew
        ? router.replace("/")
        : router.replace({ pathname: "/recipe/[id]", params: { id: recipe.recipe_id } });

  const save = useMutation({
    mutationFn: () =>
      api<Recipe>(isNew ? "/recipes" : `/recipes/${recipe.recipe_id}`, {
        method: isNew ? "POST" : "PATCH",
        body: {
          title: title.trim(),
          description: description.trim(),
          category,
          servings: Math.max(1, parseInt0(servings) ?? recipe.servings),
          prep_time: parseInt0(prep),
          cook_time: parseInt0(cook),
          ingredients: fromIngDrafts(ings),
          steps: fromStepDrafts(steps),
        },
      }),
    onMutate: () => setError(null),
    onSuccess: (r) => {
      qc.setQueryData(["recipe", r.recipe_id], r);
      qc.invalidateQueries({ queryKey: ["recipes"] });
      if (isNew) router.replace({ pathname: "/recipe/[id]", params: { id: r.recipe_id } });
      else goBack();
    },
    onError: (e: Error) => setError(e.message || "L'enregistrement a échoué."),
  });

  const onSave = () => {
    if (!title.trim()) return setError("Le titre est obligatoire.");
    const s = parseInt0(servings);
    if (s === null || s < 1 || s > 100) return setError("Le nombre de portions doit être entre 1 et 100.");
    const bad = findInvalidQuantity(ings);
    if (bad) return setError(`Quantité invalide pour « ${bad.name.trim()} » (ex. 2, 1,5 ou 1/2).`);
    save.mutate();
  };

  return (
    <View style={styles.root} testID="edit-recipe-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="edit-cancel-button" onPress={goBack} style={styles.headerBtn} hitSlop={6}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle} testID="edit-header-title">
          {isNew ? "Nouvelle recette" : "Modifier"}
        </Text>
        <Pressable testID="edit-save-button" onPress={onSave} disabled={save.isPending} style={styles.saveBtn}>
          {save.isPending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.saveText}>Enregistrer</Text>}
        </Pressable>
      </View>

      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      >
        {error && (
          <Text style={styles.error} testID="edit-error">
            {error}
          </Text>
        )}

        <Text style={styles.label}>Titre</Text>
        <TextInput
          testID="edit-title-input"
          value={title}
          onChangeText={setTitle}
          style={styles.input}
          placeholder="Nom de la recette"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          testID="edit-description-input"
          value={description}
          onChangeText={setDescription}
          style={[styles.input, styles.multiline]}
          multiline
          placeholder="Une phrase pour la présenter"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Catégorie</Text>
        <CategoryChips value={category} onChange={setCategory} testIDPrefix="edit-category" />

        <View style={styles.row3}>
          {[
            { label: "Portions", value: servings, set: setServings, id: "edit-servings-input", hint: "" },
            { label: "Prépa", value: prep, set: setPrep, id: "edit-prep-input", hint: "min" },
            { label: "Cuisson", value: cook, set: setCook, id: "edit-cook-input", hint: "min" },
          ].map((f) => (
            <View key={f.id} style={styles.flex1}>
              <Text style={styles.label} numberOfLines={1}>
                {f.label}
              </Text>
              <TextInput
                testID={f.id}
                value={f.value}
                onChangeText={(t) => f.set(t.replace(/[^0-9]/g, ""))}
                keyboardType="number-pad"
                style={styles.input}
                placeholder={f.hint}
                placeholderTextColor={colors.muted}
              />
            </View>
          ))}
        </View>

        <Text style={styles.section}>Ingrédients</Text>
        <IngredientsEditor items={ings} onChange={setIngs} />

        <Text style={styles.section}>Étapes</Text>
        <StepsEditor items={steps} onChange={setSteps} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
    backgroundColor: c.surface,
  },
  headerBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontFamily: fonts.displayBold, fontSize: 24, color: c.onSurface, marginHorizontal: spacing.sm },
  saveBtn: {
    height: 44,
    minWidth: 110,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { fontFamily: fonts.bold, fontSize: 14, color: c.onBrandPrimary },
  content: { padding: spacing.xl },
  error: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.onError,
    backgroundColor: c.error,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.2,
    color: c.muted,
    textTransform: "uppercase",
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    backgroundColor: c.surfaceSecondary,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: c.onSurface,
  },
  multiline: { minHeight: 88, paddingTop: spacing.md, textAlignVertical: "top" },
  row3: { flexDirection: "row", gap: spacing.sm },
  flex1: { flex: 1 },
  retryBtn: {
    marginTop: spacing.lg,
    height: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    justifyContent: "center",
  },
  retryText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
  body: { fontFamily: fonts.body, fontSize: 15, color: c.muted },
  section: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginTop: spacing.xxl, marginBottom: spacing.sm },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
}));
