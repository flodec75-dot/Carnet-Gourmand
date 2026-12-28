import { Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

/** Nombre de portions, avec les boutons moins et plus. */
export function ServingsStepper({ value, onChange }: { value: number; onChange: (servings: number) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.stepper}>
      <Pressable testID="servings-decrease" onPress={() => onChange(Math.max(1, value - 1))} style={styles.stepBtn} hitSlop={6}>
        <Feather name="minus" size={18} color={colors.onSurface} />
      </Pressable>
      <Text style={styles.servings} testID="servings-value">
        {value} {t("pers.")}
      </Text>
      <Pressable testID="servings-increase" onPress={() => onChange(value + 1)} style={styles.stepBtn} hitSlop={6}>
        <Feather name="plus" size={18} color={colors.onSurface} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.border, borderRadius: radius.pill },
  stepBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  servings: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface, minWidth: 56, textAlign: "center" },
}));
