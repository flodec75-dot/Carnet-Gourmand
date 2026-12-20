import { Text, View } from "react-native";

import { fonts, spacing } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

/** Étapes numérotées. */
export function StepList({ steps }: { steps: string[] }) {
  const styles = useStyles();
  return (
    <View>
      {steps.map((s, i) => (
        <View key={i} style={styles.stepRow}>
          <Text style={styles.stepNum}>{String(i + 1).padStart(2, "0")}</Text>
          <Text style={styles.stepText}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  stepRow: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.lg },
  stepNum: { fontFamily: fonts.displayBold, fontSize: 28, color: c.brandPrimary, width: 36 },
  stepText: { flex: 1, fontFamily: fonts.body, fontSize: 16, lineHeight: 25, color: c.onSurface, paddingTop: 4 },
}));
