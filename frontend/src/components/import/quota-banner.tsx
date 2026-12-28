import { Pressable, Text } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t, tn } from "@/src/i18n";

/** Rappel du nombre d'imports gratuits restants, avec un lien vers l'abonnement. */
export function QuotaBanner({ remaining, onPress }: { remaining: number; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable testID="import-quota-banner" onPress={onPress} style={styles.quota}>
      <Feather name="zap" size={16} color={colors.brandPrimary} />
      <Text style={styles.quotaText} testID="import-quota-text">
        {remaining > 0 ? tn(remaining, "{n} import gratuit restant", "{n} imports gratuits restants") : t("Imports gratuits épuisés")}
      </Text>
      <Text style={styles.quotaLink}>{t("Passer à Pro")}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  quota: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, marginTop: spacing.sm },
  quotaText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  quotaLink: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
}));
