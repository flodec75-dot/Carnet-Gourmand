import { Text, View } from "react-native";

import type { Ingredient } from "@/src/api";
import { fonts, spacing } from "@/src/fonts";
import { makeStyles } from "@/src/theme";
import { formatQty } from "@/src/utils/format";

/** Ingrédients, avec des quantités multipliées par `factor` (portions choisies / portions de la recette). */
export function IngredientList({ ingredients, factor }: { ingredients: Ingredient[]; factor: number }) {
  const styles = useStyles();
  return (
    <View>
      {ingredients.map((ing, i) => (
        <View key={i} style={styles.ingRow} testID={`ingredient-${i}`}>
          <Text style={styles.ingQty}>{[formatQty(ing.quantity, factor), ing.unit].filter(Boolean).join(" ")}</Text>
          <Text style={styles.ingName}>{ing.name}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  ingRow: { flexDirection: "row", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider, gap: spacing.lg },
  ingQty: { width: 96, fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
  ingName: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.onSurface },
}));
