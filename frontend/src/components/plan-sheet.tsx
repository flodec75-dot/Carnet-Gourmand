import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { addDays, isoDate } from "@/src/utils/dates";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles } from "@/src/theme";
import { locale, t } from "@/src/i18n";

type Props = { visible: boolean; recipeId: string; onClose: () => void; onDone: (msg: string) => void };

/** Bottom sheet to put a recipe on a day of the next two weeks, for lunch or dinner. */
export function PlanSheet({ visible, recipeId, onClose, onDone }: Props) {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const qc = useQueryClient();
  const days = Array.from({ length: 14 }, (_, i) => addDays(new Date(), i));
  const [date, setDate] = useState(isoDate(days[0]));
  const [meal, setMeal] = useState<"midi" | "soir">("soir");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => api("/plan", { method: "POST", body: { date, meal, recipe_id: recipeId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plan"] });
      const d = days.find((x) => isoDate(x) === date)!;
      onDone(t("Ajoutée au planning : {day}, {meal}.", { day: d.toLocaleDateString(locale(), { weekday: "long", day: "numeric" }), meal: t(meal) }));
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="plan-sheet">
          <Text style={styles.title}>{t("Planifier")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
            {days.map((d, i) => {
              const iso = isoDate(d);
              const active = iso === date;
              return (
                <Pressable key={iso} testID={`plan-sheet-day-${iso}`} onPress={() => setDate(iso)} style={[styles.dayChip, active && styles.chipActive]}>
                  <Text style={[styles.dayTop, active && styles.textActive]}>
                    {i === 0 ? t("Auj.") : d.toLocaleDateString(locale(), { weekday: "short" })}
                  </Text>
                  <Text style={[styles.dayNum, active && styles.textActive]}>{d.getDate()}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.meals}>
            {(["midi", "soir"] as const).map((m) => (
              <Pressable key={m} testID={`plan-sheet-meal-${m}`} onPress={() => setMeal(m)} style={[styles.meal, meal === m && styles.chipActive]}>
                <Text style={[styles.mealText, meal === m && styles.textActive]}>{m === "midi" ? t("Midi") : t("Soir")}</Text>
              </Pressable>
            ))}
          </View>
          {error && <Text style={styles.error}>{error}</Text>}
          <Pressable testID="plan-sheet-confirm" style={styles.primary} onPress={() => add.mutate()} disabled={add.isPending}>
            {add.isPending ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t("Ajouter au planning")}</Text>}
          </Pressable>
          <Pressable testID="plan-sheet-cancel" style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>{t("Annuler")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
  chipRow: { flexGrow: 0, marginHorizontal: -spacing.xl, marginTop: spacing.md },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.xl },
  dayChip: { width: 56, height: 64, flexShrink: 0, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  dayTop: { fontFamily: fonts.medium, fontSize: 12, color: c.muted, textTransform: "capitalize" },
  dayNum: { fontFamily: fonts.bold, fontSize: 18, color: c.onSurface },
  textActive: { color: c.onBrandPrimary },
  meals: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  meal: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
  mealText: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.md },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  cancel: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  cancelText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
