import { Pressable, Text } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

/** Rappel du nombre d'imports gratuits restants, avec un lien vers l'abonnement. */
export function QuotaBanner({ remaining, onPress }: { remaining: number; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const s = remaining > 1 ? "s" : "";
  return (
    <Pressable testID="import-quota-banner" onPress={onPress} style={styles.quota}>
      <Feather name="zap" size={16} color={colors.brandPrimary} />
      <Text style={styles.quotaText} testID="import-quota-text">
        {remaining > 0 ? `${remaining} import${s} gratuit${s} restant${s}` : "Imports gratuits épuisés"}
      </Text>
      <Text style={styles.quotaLink}>Passer à Pro</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  quota: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, marginTop: spacing.sm },
  quotaText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  quotaLink: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
}));
