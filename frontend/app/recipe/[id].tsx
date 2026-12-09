import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { CATEGORIES, Recipe, api, formatMinutes, formatQty, recipeImageSource, uploadRecipePhoto } from "@/src/api";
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
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const sub = useSubscription();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const { data: recipe, isLoading, isError, refetch } = useQuery({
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
      <KeyboardAwareScrollView bottomOffset={120} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 140 }}>
        <View style={styles.hero}>
          <Image source={recipeImageSource(recipe.image_url, recipe.category)} style={StyleFill} contentFit="cover" transition={300} />
          <LinearGradient colors={["rgba(28,27,26,0.35)", "transparent", colors.surfaceInverse]} locations={[0, 0.35, 1]} style={StyleFill} />
          <View style={[styles.heroBar, { top: insets.top + spacing.sm }]}>
            <Pressable testID="recipe-back-button" onPress={goBack} style={styles.roundBtn}>
              <Feather name="arrow-left" size={20} color={colors.onSurface} />
            </Pressable>
            <View style={styles.heroActions}>
              <Pressable testID="recipe-share-button" onPress={() => router.push({ pathname: "/share/[id]", params: { id: recipe.recipe_id } })} style={styles.roundBtn}>
                <Feather name="share-2" size={18} color={colors.onSurface} />
              </Pressable>
              <Pressable testID="recipe-photo-button" onPress={() => setPhotoOpen(true)} style={styles.roundBtn}>
                <Feather name="camera" size={18} color={colors.onSurface} />
              </Pressable>
              <Pressable
                testID="recipe-edit-button"
                onPress={() => router.push({ pathname: "/edit/[id]", params: { id: recipe.recipe_id } })}
                style={styles.roundBtn}
              >
                <Feather name="edit-2" size={18} color={colors.onSurface} />
              </Pressable>
              <Pressable
                testID="recipe-favorite-button"
                onPress={() => update.mutate({ favorite: !recipe.favorite })}
                style={[styles.roundBtn, recipe.favorite && { backgroundColor: colors.brandPrimary }]}
              >
                <Feather name="heart" size={20} color={recipe.favorite ? colors.onBrandPrimary : colors.onSurface} />
              </Pressable>
            </View>
          </View>
          <View style={styles.heroText}>
            <Text style={styles.heroCat}>{recipe.category.toUpperCase()}</Text>
            <Text style={styles.heroTitle} testID="recipe-title">
              {recipe.title}
            </Text>
          </View>
        </View>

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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
            {CATEGORIES.map((cat) => {
              const active = cat === recipe.category;
              return (
                <Pressable
                  key={cat}
                  testID={`recipe-category-${cat}`}
                  onPress={() => !active && update.mutate({ category: cat })}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Ingrédients</Text>
            <View style={styles.stepper}>
              <Pressable testID="servings-decrease" onPress={() => setServings(Math.max(1, current - 1))} style={styles.stepBtn} hitSlop={6}>
                <Feather name="minus" size={18} color={colors.onSurface} />
              </Pressable>
              <Text style={styles.servings} testID="servings-value">
                {current} pers.
              </Text>
              <Pressable testID="servings-increase" onPress={() => setServings(current + 1)} style={styles.stepBtn} hitSlop={6}>
                <Feather name="plus" size={18} color={colors.onSurface} />
              </Pressable>
            </View>
          </View>
          {recipe.ingredients.map((ing, i) => (
            <View key={i} style={styles.ingRow} testID={`ingredient-${i}`}>
              <Text style={styles.ingQty}>
                {[formatQty(ing.quantity, factor), ing.unit].filter(Boolean).join(" ")}
              </Text>
              <Text style={styles.ingName}>{ing.name}</Text>
            </View>
          ))}

          <Text style={[styles.sectionTitle, { marginTop: spacing.xxl }]}>Préparation</Text>
          {recipe.steps.map((s, i) => (
            <View key={i} style={styles.stepRow}>
              <Text style={styles.stepNum}>{String(i + 1).padStart(2, "0")}</Text>
              <Text style={styles.stepText}>{s}</Text>
            </View>
          ))}

          <Text style={[styles.sectionTitle, { marginTop: spacing.xxl }]}>Mes notes</Text>
          <TextInput
            testID="recipe-notes-input"
            value={notesDraft ?? recipe.notes ?? ""}
            onChangeText={setNotesDraft}
            multiline
            placeholder="Astuces, variantes, temps de four chez vous…"
            placeholderTextColor={colors.muted}
            style={styles.notes}
          />
          {notesDraft !== null && notesDraft !== (recipe.notes ?? "") && (
            <Pressable
              testID="recipe-notes-save"
              onPress={() => update.mutate({ notes: notesDraft }, { onSuccess: () => setNotesDraft(null) })}
              disabled={update.isPending}
              style={styles.notesSave}
            >
              {update.isPending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.smallBtnText}>Enregistrer la note</Text>}
            </Pressable>
          )}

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
          <Pressable testID="recipe-plan-button" onPress={() => { setNotice(null); setPlanOpen(true); }} style={styles.sideBtn}>
            <Feather name="calendar" size={20} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="recipe-shopping-button" onPress={onShopping} disabled={shopping.isPending} style={styles.sideBtn}>
            {shopping.isPending ? <ActivityIndicator color={colors.brandPrimary} /> : <Feather name="shopping-cart" size={20} color={colors.onSurface} />}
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

      <Modal visible={confirmDelete} transparent animationType="fade" onRequestClose={() => setConfirmDelete(false)}>
        <Pressable style={styles.backdrop} onPress={() => setConfirmDelete(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="delete-confirm-sheet">
            <Text style={styles.sheetTitle}>Supprimer cette recette ?</Text>
            <Text style={styles.body}>Elle sera retirée définitivement de votre carnet.</Text>
            <Pressable testID="delete-confirm-button" style={[styles.cookBtn, { backgroundColor: colors.error, marginTop: spacing.xl }]} onPress={() => remove.mutate()}>
              {remove.isPending ? <ActivityIndicator color={colors.onError} /> : <Text style={styles.cookText}>Supprimer</Text>}
            </Pressable>
            <Pressable testID="delete-cancel-button" style={styles.cancelBtn} onPress={() => setConfirmDelete(false)}>
              <Text style={styles.cancelText}>Annuler</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const StyleFill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  center: { alignItems: "center", justifyContent: "center", padding: spacing.xl },
  hero: { height: 380, backgroundColor: c.surfaceInverse, justifyContent: "flex-end" },
  heroBar: { position: "absolute", left: spacing.lg, right: spacing.lg, flexDirection: "row", justifyContent: "space-between" },
  heroActions: { flexDirection: "row", gap: spacing.sm },
  roundBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center" },
  heroText: { padding: spacing.xl },
  heroCat: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.6, color: c.brandSecondary },
  heroTitle: { fontFamily: fonts.displayBold, fontSize: 38, lineHeight: 40, color: c.onSurfaceInverse, marginTop: spacing.xs },
  content: { padding: spacing.xl },
  actionError: { fontFamily: fonts.medium, fontSize: 14, color: c.onError, backgroundColor: c.error, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.lg },
  description: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.onSurface },
  metaRow: { flexDirection: "row", gap: spacing.xl, marginTop: spacing.xl },
  metaItem: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  metaLabel: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
  metaValue: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  sectionLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, textTransform: "uppercase", marginTop: spacing.xl },
  chipRow: { height: 56, flexGrow: 0, marginHorizontal: -spacing.xl },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.xl, alignItems: "center" },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandTertiary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  chipTextActive: { color: c.onBrandTertiary },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.xl },
  sectionTitle: { fontFamily: fonts.displayBold, fontSize: 30, color: c.onSurface },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.border, borderRadius: radius.pill },
  stepBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  servings: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface, minWidth: 56, textAlign: "center" },
  ingRow: { flexDirection: "row", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider, gap: spacing.lg },
  ingQty: { width: 96, fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
  ingName: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurface },
  stepRow: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.lg },
  stepNum: { fontFamily: fonts.displayBold, fontSize: 28, color: c.brandPrimary, width: 36 },
  stepText: { flex: 1, fontFamily: fonts.body, fontSize: 16, lineHeight: 25, color: c.onSurface, paddingTop: 4 },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xxl, minHeight: 44 },
  sourceText: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: c.muted, textDecorationLine: "underline" },
  deleteBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, marginTop: spacing.sm },
  deleteText: { fontFamily: fonts.medium, fontSize: 14, color: c.error },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.divider },
  cookBtn: { height: 56, borderRadius: radius.lg, backgroundColor: c.brandPrimary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  cookText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  bottomRow: { flexDirection: "row", gap: spacing.sm },
  sideBtn: { width: 56, height: 56, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  notice: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface, marginBottom: spacing.sm },
  notes: { minHeight: 96, marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurface, textAlignVertical: "top" },
  notesSave: { marginTop: spacing.sm, height: 44, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted },
  smallBtn: { marginTop: spacing.lg, height: 44, paddingHorizontal: spacing.xl, borderRadius: radius.lg, backgroundColor: c.brandPrimary, justifyContent: "center" },
  smallBtnText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginBottom: spacing.sm },
  cancelBtn: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  cancelText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
