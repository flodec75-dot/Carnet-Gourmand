import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { CATEGORIES, Recipe, api } from "@/src/api";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type IngDraft = { key: string; quantity: string; unit: string; name: string };
type StepDraft = { key: string; text: string };

let seq = 0;
const newKey = () => `k${++seq}`;
const qtyToText = (q: number | null) => (q === null || q === undefined ? "" : String(q).replace(".", ","));
const parseQty = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const mixed = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (mixed && Number(mixed[3]) > 0) return Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]);
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const parseInt0 = (s: string): number | null => {
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};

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
  const { data: recipe, isError, refetch } = useQuery({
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
            <Pressable testID="edit-load-back-button" style={styles.headerBtn} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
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
  const [ings, setIngs] = useState<IngDraft[]>(() =>
    recipe.ingredients.map((i) => ({ key: newKey(), quantity: qtyToText(i.quantity), unit: i.unit, name: i.name })),
  );
  const [steps, setSteps] = useState<StepDraft[]>(() => recipe.steps.map((s) => ({ key: newKey(), text: s })));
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
          ingredients: ings
            .filter((i) => i.name.trim())
            .map((i) => ({ quantity: parseQty(i.quantity), unit: i.unit.trim(), name: i.name.trim() })),
          steps: steps.map((s) => s.text.trim()).filter(Boolean),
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
    const bad = ings.find((i) => i.name.trim() && i.quantity.trim() && parseQty(i.quantity) === null);
    if (bad) return setError(`Quantité invalide pour « ${bad.name.trim()} » (ex. 2, 1,5 ou 1/2).`);
    save.mutate();
  };

  const setIng = (key: string, field: keyof Omit<IngDraft, "key">, value: string) =>
    setIngs((list) => list.map((i) => (i.key === key ? { ...i, [field]: value } : i)));
  const moveStep = (index: number, dir: -1 | 1) =>
    setSteps((list) => {
      const next = [...list];
      const j = index + dir;
      if (j < 0 || j >= next.length) return list;
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });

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
        <TextInput testID="edit-title-input" value={title} onChangeText={setTitle} style={styles.input} placeholder="Nom de la recette" placeholderTextColor={colors.muted} />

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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
          {CATEGORIES.map((cat) => {
            const active = cat === category;
            return (
              <Pressable key={cat} testID={`edit-category-${cat}`} onPress={() => setCategory(cat)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.row3}>
          {[
            { label: "Portions", value: servings, set: setServings, id: "edit-servings-input", hint: "" },
            { label: "Prépa", value: prep, set: setPrep, id: "edit-prep-input", hint: "min" },
            { label: "Cuisson", value: cook, set: setCook, id: "edit-cook-input", hint: "min" },
          ].map((f) => (
            <View key={f.id} style={styles.flex1}>
              <Text style={styles.label} numberOfLines={1}>{f.label}</Text>
              <TextInput testID={f.id} value={f.value} onChangeText={(t) => f.set(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" style={styles.input} placeholder={f.hint} placeholderTextColor={colors.muted} />
            </View>
          ))}
        </View>

        <Text style={styles.section}>Ingrédients</Text>
        {ings.map((ing, i) => (
          <View key={ing.key} style={styles.ingRow} testID={`edit-ingredient-${i}`}>
            <TextInput
              testID={`edit-ingredient-qty-${i}`}
              value={ing.quantity}
              onChangeText={(t) => setIng(ing.key, "quantity", t)}
              style={[styles.input, styles.qty]}
              keyboardType="decimal-pad"
              placeholder="Qté"
              placeholderTextColor={colors.muted}
            />
            <TextInput
              testID={`edit-ingredient-unit-${i}`}
              value={ing.unit}
              onChangeText={(t) => setIng(ing.key, "unit", t)}
              style={[styles.input, styles.unit]}
              placeholder="Unité"
              placeholderTextColor={colors.muted}
            />
            <TextInput
              testID={`edit-ingredient-name-${i}`}
              value={ing.name}
              onChangeText={(t) => setIng(ing.key, "name", t)}
              style={[styles.input, styles.flex1, styles.shrink]}
              placeholder="Ingrédient"
              placeholderTextColor={colors.muted}
            />
            <Pressable testID={`edit-ingredient-remove-${i}`} onPress={() => setIngs((l) => l.filter((x) => x.key !== ing.key))} style={styles.iconBtn} hitSlop={4}>
              <Feather name="trash-2" size={18} color={colors.error} />
            </Pressable>
          </View>
        ))}
        <Pressable
          testID="edit-add-ingredient-button"
          onPress={() => setIngs((l) => [...l, { key: newKey(), quantity: "", unit: "", name: "" }])}
          style={styles.addBtn}
        >
          <Feather name="plus" size={18} color={colors.brandPrimary} />
          <Text style={styles.addText}>Ajouter un ingrédient</Text>
        </Pressable>

        <Text style={styles.section}>Étapes</Text>
        {steps.map((step, i) => (
          <View key={step.key} style={styles.stepCard} testID={`edit-step-${i}`}>
            <View style={styles.stepHead}>
              <Text style={styles.stepNum}>{String(i + 1).padStart(2, "0")}</Text>
              <View style={styles.stepTools}>
                <Pressable testID={`edit-step-up-${i}`} onPress={() => moveStep(i, -1)} disabled={i === 0} style={[styles.iconBtn, i === 0 && styles.dim]}>
                  <Feather name="arrow-up" size={18} color={colors.onSurface} />
                </Pressable>
                <Pressable testID={`edit-step-down-${i}`} onPress={() => moveStep(i, 1)} disabled={i === steps.length - 1} style={[styles.iconBtn, i === steps.length - 1 && styles.dim]}>
                  <Feather name="arrow-down" size={18} color={colors.onSurface} />
                </Pressable>
                <Pressable testID={`edit-step-remove-${i}`} onPress={() => setSteps((l) => l.filter((x) => x.key !== step.key))} style={styles.iconBtn}>
                  <Feather name="trash-2" size={18} color={colors.error} />
                </Pressable>
              </View>
            </View>
            <TextInput
              testID={`edit-step-input-${i}`}
              value={step.text}
              onChangeText={(t) => setSteps((l) => l.map((x) => (x.key === step.key ? { ...x, text: t } : x)))}
              style={[styles.input, styles.multiline]}
              multiline
              placeholder="Décrivez l'étape"
              placeholderTextColor={colors.muted}
            />
          </View>
        ))}
        <Pressable testID="edit-add-step-button" onPress={() => setSteps((l) => [...l, { key: newKey(), text: "" }])} style={styles.addBtn}>
          <Feather name="plus" size={18} color={colors.brandPrimary} />
          <Text style={styles.addText}>Ajouter une étape</Text>
        </Pressable>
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
  saveBtn: { height: 44, minWidth: 110, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  saveText: { fontFamily: fonts.bold, fontSize: 14, color: c.onBrandPrimary },
  content: { padding: spacing.xl },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.onError, backgroundColor: c.error, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  label: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, textTransform: "uppercase", marginTop: spacing.lg, marginBottom: spacing.xs },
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
  chipRow: { height: 56, flexGrow: 0, marginHorizontal: -spacing.xl },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.xl, alignItems: "center" },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandTertiary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  chipTextActive: { color: c.onBrandTertiary },
  flex1: { flex: 1 },
  shrink: { minWidth: 0 },
  retryBtn: { marginTop: spacing.lg, height: 44, paddingHorizontal: spacing.xl, borderRadius: radius.lg, backgroundColor: c.brandPrimary, justifyContent: "center" },
  retryText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
  body: { fontFamily: fonts.body, fontSize: 15, color: c.muted },
  section: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginTop: spacing.xxl, marginBottom: spacing.sm },
  ingRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.sm },
  qty: { width: 60 },
  unit: { width: 72 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.3 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, marginTop: spacing.sm },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
  stepCard: { marginTop: spacing.md },
  stepHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stepNum: { fontFamily: fonts.displayBold, fontSize: 24, color: c.brandPrimary },
  stepTools: { flexDirection: "row" },
}));
