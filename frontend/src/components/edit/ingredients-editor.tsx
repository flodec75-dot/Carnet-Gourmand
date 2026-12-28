import { Pressable, Text, TextInput, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { IngDraft, newIngredient } from "@/src/components/edit/draft";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = { items: IngDraft[]; onChange: (items: IngDraft[]) => void; testIDPrefix?: string };

/** Lignes d'ingrédients modifiables : quantité, unité et nom. */
export function IngredientsEditor({ items, onChange, testIDPrefix = "edit" }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const set = (key: string, field: keyof Omit<IngDraft, "key">, value: string) =>
    onChange(items.map((i) => (i.key === key ? { ...i, [field]: value } : i)));
  return (
    <View>
      {items.map((ing, i) => (
        <View key={ing.key} style={styles.ingRow} testID={`${testIDPrefix}-ingredient-${i}`}>
          <TextInput
            testID={`${testIDPrefix}-ingredient-qty-${i}`}
            value={ing.quantity}
            onChangeText={(t) => set(ing.key, "quantity", t)}
            style={[styles.input, styles.qty]}
            keyboardType="decimal-pad"
            placeholder={t("Qté")}
            placeholderTextColor={colors.muted}
          />
          <TextInput
            testID={`${testIDPrefix}-ingredient-unit-${i}`}
            value={ing.unit}
            onChangeText={(t) => set(ing.key, "unit", t)}
            style={[styles.input, styles.unit]}
            placeholder={t("Unité")}
            placeholderTextColor={colors.muted}
          />
          <TextInput
            testID={`${testIDPrefix}-ingredient-name-${i}`}
            value={ing.name}
            onChangeText={(t) => set(ing.key, "name", t)}
            style={[styles.input, styles.flex1, styles.shrink]}
            placeholder={t("Ingrédient")}
            placeholderTextColor={colors.muted}
          />
          <Pressable
            testID={`${testIDPrefix}-ingredient-remove-${i}`}
            onPress={() => onChange(items.filter((x) => x.key !== ing.key))}
            style={styles.iconBtn}
            hitSlop={4}
          >
            <Feather name="trash-2" size={18} color={colors.error} />
          </Pressable>
        </View>
      ))}
      <Pressable
        testID={`${testIDPrefix}-add-ingredient-button`}
        onPress={() => onChange([...items, newIngredient()])}
        style={styles.addBtn}
      >
        <Feather name="plus" size={18} color={colors.brandPrimary} />
        <Text style={styles.addText}>{t("Ajouter un ingrédient")}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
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
  flex1: { flex: 1 },
  shrink: { minWidth: 0 },
  ingRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.sm },
  qty: { width: 60 },
  unit: { width: 72 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  addBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, marginTop: spacing.sm },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
}));
