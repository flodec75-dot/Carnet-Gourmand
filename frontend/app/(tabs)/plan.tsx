import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { PlanEntry, api, recipeImageSource } from "@/src/api";
import { addDays, dayLabel, isoDate, startOfWeek } from "@/src/utils/dates";
import { RecipePicker } from "@/src/components/plan/recipe-picker";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { useSubscription } from "@/src/revenuecat";
import { makeStyles, useTheme } from "@/src/theme";
import { locale, t, tn } from "@/src/i18n";

const MEALS = [
  { key: "midi", label: "Midi" },
  { key: "soir", label: "Soir" },
] as const;

export default function PlanScreen() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const router = useRouter();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const styles = useStyles();
  const sub = useSubscription();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [slot, setSlot] = useState<{ date: string; meal: "midi" | "soir" } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const start = isoDate(weekStart);
  const today = isoDate(new Date());

  const {
    data: entries,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["plan", start],
    queryFn: () => api<PlanEntry[]>(`/plan?start=${start}&days=7`),
  });

  const add = useMutation({
    mutationFn: (body: { date: string; meal: string; recipe_id: string }) => api<PlanEntry>("/plan", { method: "POST", body }),
    onSuccess: () => {
      setSlot(null);
      qc.invalidateQueries({ queryKey: ["plan"] });
    },
    onError: (e: Error) => setNotice(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/plan/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plan"] }),
    onError: (e: Error) => setNotice(e.message),
  });
  const toShopping = useMutation({
    mutationFn: () => api<{ added: number; recipes: number }>("/shopping/from-plan", { method: "POST", body: { start, days: 7 } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["shopping"] });
      setNotice(r.recipes ? tn(r.added, "{n} ingrédient ajouté à vos courses.", "{n} ingrédients ajoutés à vos courses.") : t("Aucun repas planifié cette semaine."));
    },
    onError: (e: Error) => setNotice(e.message),
  });

  const onWeekToShopping = () => {
    setNotice(null);
    if (sub.statusLoading) return setNotice(t("Vérification de votre abonnement… réessayez dans un instant."));
    if (!sub.isSubscribed) return router.push("/paywall");
    toShopping.mutate();
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekLabel = `${weekStart.toLocaleDateString(locale(), { day: "numeric", month: "short" })} – ${addDays(weekStart, 6).toLocaleDateString(locale(), { day: "numeric", month: "short" })}`;

  return (
    <View style={styles.root} testID="plan-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.title}>{t("Planning")}</Text>
        <View style={styles.weekRow}>
          <Pressable testID="plan-prev-week" onPress={() => setWeekStart(addDays(weekStart, -7))} style={styles.weekBtn}>
            <Feather name="chevron-left" size={20} color={colors.onSurface} />
          </Pressable>
          <Pressable testID="plan-this-week" onPress={() => setWeekStart(startOfWeek(new Date()))}>
            <Text style={styles.weekLabel} testID="plan-week-label">
              {weekLabel}
            </Text>
          </Pressable>
          <Pressable testID="plan-next-week" onPress={() => setWeekStart(addDays(weekStart, 7))} style={styles.weekBtn}>
            <Feather name="chevron-right" size={20} color={colors.onSurface} />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: bottomChrome + spacing.xl }]}>
        <Pressable testID="plan-to-shopping-button" onPress={onWeekToShopping} disabled={toShopping.isPending} style={styles.shopBtn}>
          {toShopping.isPending ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : (
            <>
              <Feather name="shopping-cart" size={18} color={colors.brandPrimary} />
              <Text style={styles.shopText}>{t("Ajouter la semaine aux courses")}</Text>
              {!sub.isSubscribed && <Text style={styles.proBadge}>PRO</Text>}
            </>
          )}
        </Pressable>
        {notice && (
          <Text style={styles.notice} testID="plan-notice">
            {notice}
          </Text>
        )}

        {isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xl }} testID="plan-loading" />
        ) : isError ? (
          <View style={styles.center} testID="plan-error">
            <Text style={styles.muted}>{t("Impossible de charger le planning.")}</Text>
            <Pressable testID="plan-retry-button" onPress={() => refetch()} style={styles.retry}>
              <Text style={styles.retryText}>{t("Réessayer")}</Text>
            </Pressable>
          </View>
        ) : (
          days.map((d) => {
            const date = isoDate(d);
            return (
              <View key={date} style={styles.day} testID={`plan-day-${date}`}>
                <Text style={[styles.dayLabel, date === today && styles.today]}>{dayLabel(d)}</Text>
                {MEALS.map((m) => {
                  const list = (entries ?? []).filter((e) => e.date === date && e.meal === m.key);
                  return (
                    <View key={m.key} style={styles.mealRow}>
                      <Text style={styles.mealLabel}>{t(m.label)}</Text>
                      <View style={{ flex: 1, gap: spacing.xs }}>
                        {list.map((e) => (
                          <View key={e.entry_id} style={styles.entry} testID={`plan-entry-${e.entry_id}`}>
                            <Pressable style={styles.entryMain} onPress={() => router.push(`/recipe/${e.recipe_id}`)}>
                              <Image source={recipeImageSource(e.image_url, e.category)} style={styles.thumb} contentFit="cover" />
                              <Text style={styles.entryTitle} numberOfLines={2}>
                                {e.recipe_title}
                              </Text>
                            </Pressable>
                            <Pressable
                              testID={`plan-entry-remove-${e.entry_id}`}
                              onPress={() => remove.mutate(e.entry_id)}
                              style={styles.iconBtn}
                            >
                              <Feather name="x" size={18} color={colors.muted} />
                            </Pressable>
                          </View>
                        ))}
                        <Pressable
                          testID={`plan-add-${date}-${m.key}`}
                          onPress={() => {
                            setNotice(null);
                            setSlot({ date, meal: m.key });
                          }}
                          style={styles.addSlot}
                        >
                          <Feather name="plus" size={16} color={colors.muted} />
                          <Text style={styles.addSlotText}>{t("Ajouter")}</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })
        )}
      </ScrollView>

      <RecipePicker
        visible={!!slot}
        busy={add.isPending}
        onClose={() => setSlot(null)}
        onPick={(r) => slot && add.mutate({ ...slot, recipe_id: r.recipe_id })}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  weekRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.xs },
  weekBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  weekLabel: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  body: { padding: spacing.xl },
  shopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: c.brandTertiary,
  },
  shopText: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: c.onBrandTertiary },
  proBadge: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1,
    color: c.onBrandPrimary,
    backgroundColor: c.brandPrimary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  notice: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface, marginTop: spacing.sm },
  center: { alignItems: "center", marginTop: spacing.xl },
  muted: { fontFamily: fonts.body, fontSize: 15, color: c.muted },
  retry: {
    marginTop: spacing.md,
    height: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    justifyContent: "center",
  },
  retryText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
  day: { marginTop: spacing.xl },
  dayLabel: { fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface, textTransform: "capitalize", marginBottom: spacing.xs },
  today: { color: c.brandPrimary },
  mealRow: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.xs, borderTopWidth: 1, borderTopColor: c.divider },
  mealLabel: {
    width: 60,
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1,
    color: c.muted,
    textTransform: "uppercase",
    paddingTop: spacing.md,
  },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
  },
  entryMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.sm },
  thumb: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  entryTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  addSlot: { flexDirection: "row", alignItems: "center", gap: spacing.xs, height: 44 },
  addSlotText: { fontFamily: fonts.medium, fontSize: 14, color: c.muted },
}));
