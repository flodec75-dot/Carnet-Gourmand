import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, SectionList, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { ShoppingItem, api } from "@/src/api";
import { formatQty } from "@/src/utils/format";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

/** Titres ajoutés par l'app ; les autres sont des noms de recettes, jamais traduits. */
const SPECIAL_SECTIONS = ["Divers", "Dans le panier"];

export default function ShoppingScreen() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const sub = useSubscription();

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
      <Text style={styles.title}>{t("Courses")}</Text>
    </View>
  );

  if (sub.statusLoading) {
    return (
      <View style={styles.root}>
        {header}
        <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} testID="shopping-status-loading" />
      </View>
    );
  }

  if (!sub.isSubscribed) {
    return (
      <View style={styles.root} testID="shopping-locked">
        {header}
        <View style={[styles.locked, { paddingBottom: bottomChrome + spacing.xl }]}>
          <View style={styles.lockIcon}>
            <Feather name="shopping-cart" size={28} color={colors.brandPrimary} />
          </View>
          <Text style={styles.lockTitle}>{t("Votre liste de courses")}</Text>
          <Text style={styles.muted}>
            {t("Ajoutez les ingrédients d’une recette ou de toute votre semaine en un geste, cochez-les au supermarché. Réservé aux abonnés Pro.")}
          </Text>
          <Pressable testID="shopping-upgrade-button" onPress={() => router.push("/paywall")} style={styles.primary}>
            <Text style={styles.primaryText}>{t("Découvrir Pro")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return <ShoppingList header={header} bottomChrome={bottomChrome} />;
}

function ShoppingList({ header, bottomChrome }: { header: React.ReactNode; bottomChrome: number }) {
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data, isLoading, isError, refetch, isRefetching } = useQuery({ queryKey: ["shopping"], queryFn: () => api<ShoppingItem[]>("/shopping") });
  const onErr = (e: Error) => setError(e.message || t("Action impossible."));
  const refresh = () => qc.invalidateQueries({ queryKey: ["shopping"] });

  const add = useMutation({
    mutationFn: (n: string) => api<ShoppingItem>("/shopping", { method: "POST", body: { name: n } }),
    onSuccess: () => {
      setName("");
      refresh();
    },
    onError: onErr,
  });
  const toggle = useMutation({
    mutationFn: (i: ShoppingItem) => api<ShoppingItem>(`/shopping/${i.item_id}`, { method: "PATCH", body: { checked: !i.checked } }),
    onMutate: (i) => {
      qc.setQueryData<ShoppingItem[]>(["shopping"], (old) => old?.map((x) => (x.item_id === i.item_id ? { ...x, checked: !x.checked } : x)));
    },
    onSettled: refresh,
    onError: onErr,
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/shopping/${id}`, { method: "DELETE" }), onSuccess: refresh, onError: onErr });
  const clear = useMutation({ mutationFn: () => api("/shopping/clear-checked", { method: "POST" }), onSuccess: refresh, onError: onErr });

  const items = data ?? [];
  const checkedCount = items.filter((i) => i.checked).length;
  const groups = new Map<string, ShoppingItem[]>();
  for (const i of items.filter((x) => !x.checked)) {
    const key = i.recipe_title || "Divers";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const sections = [...groups.entries()].map(([title, d]) => ({ title, data: d }));
  if (checkedCount) sections.push({ title: "Dans le panier", data: items.filter((i) => i.checked) });

  const submit = () => {
    setError(null);
    if (name.trim()) add.mutate(name.trim());
  };

  return (
    <View style={styles.root} testID="shopping-screen">
      {header}
      <View style={styles.addRow}>
        <TextInput
          testID="shopping-add-input"
          value={name}
          onChangeText={setName}
          onSubmitEditing={submit}
          placeholder={t("Ajouter un article")}
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          style={styles.input}
        />
        <Pressable testID="shopping-add-button" onPress={submit} disabled={!name.trim() || add.isPending} style={[styles.addBtn, !name.trim() && { opacity: 0.5 }]}>
          <Feather name="plus" size={20} color={colors.onBrandPrimary} />
        </Pressable>
      </View>
      {error && <Text style={styles.error} testID="shopping-error">{error}</Text>}

      {isLoading ? (
        <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xl }} testID="shopping-loading" />
      ) : isError ? (
        <View style={styles.locked} testID="shopping-load-error">
          <Text style={styles.muted}>{t("Impossible de charger la liste.")}</Text>
          <Pressable testID="shopping-retry-button" onPress={() => refetch()} style={styles.primary}>
            <Text style={styles.primaryText}>{t("Réessayer")}</Text>
          </Pressable>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(i) => i.item_id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: bottomChrome + spacing.xl }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.brandPrimary} />}
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={
            <View style={styles.empty} testID="shopping-empty">
              <Feather name="shopping-bag" size={32} color={colors.muted} />
              <Text style={styles.muted}>{t("Votre liste est vide. Ajoutez les ingrédients depuis une recette ou depuis le Planning.")}</Text>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle} numberOfLines={1}>{SPECIAL_SECTIONS.includes(section.title) ? t(section.title) : section.title}</Text>
              {section.title === "Dans le panier" && (
                <Pressable testID="shopping-clear-checked" onPress={() => clear.mutate()} style={styles.clearBtn}>
                  <Text style={styles.clearText}>{t("Vider")}</Text>
                </Pressable>
              )}
            </View>
          )}
          renderItem={({ item }) => (
            <View style={styles.row} testID={`shopping-item-${item.item_id}`}>
              <Pressable testID={`shopping-toggle-${item.item_id}`} onPress={() => toggle.mutate(item)} style={styles.rowMain}>
                <View style={[styles.box, item.checked && styles.boxOn]}>
                  {item.checked && <Feather name="check" size={14} color={colors.onBrandPrimary} />}
                </View>
                <Text style={[styles.itemText, item.checked && styles.itemDone]}>
                  {item.quantity !== null || item.unit ? (
                    <Text style={styles.qty}>{[formatQty(item.quantity, 1), item.unit].filter(Boolean).join(" ")} </Text>
                  ) : null}
                  {item.name}
                </Text>
              </Pressable>
              <Pressable testID={`shopping-remove-${item.item_id}`} onPress={() => remove.mutate(item.item_id)} style={styles.iconBtn}>
                <Feather name="x" size={18} color={colors.muted} />
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  locked: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, gap: spacing.md },
  lockIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  lockTitle: { fontFamily: fonts.displayBold, fontSize: 30, color: c.onSurface },
  muted: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  addRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  input: { flex: 1, height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, paddingHorizontal: spacing.md, fontFamily: fonts.body, fontSize: 15, color: c.onSurface },
  addBtn: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
  empty: { alignItems: "center", gap: spacing.md, paddingTop: spacing.xxl, paddingHorizontal: spacing.lg },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg, minHeight: 32 },
  sectionTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, textTransform: "uppercase" },
  clearBtn: { height: 32, paddingHorizontal: spacing.md, justifyContent: "center" },
  clearText: { fontFamily: fonts.bold, fontSize: 14, color: c.error },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: c.divider },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  itemText: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: c.onSurface },
  itemDone: { color: c.muted, textDecorationLine: "line-through" },
  qty: { fontFamily: fonts.bold, color: c.brandPrimary },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
