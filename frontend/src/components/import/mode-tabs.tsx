import { Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

export type ImportMode = "url" | "text" | "photo";
const MODES: { key: ImportMode; label: string; icon: "link" | "file-text" | "camera" }[] = [
  { key: "url", label: "Lien", icon: "link" },
  { key: "text", label: "Texte", icon: "file-text" },
  { key: "photo", label: "Photo", icon: "camera" },
];

/** Choix de la source : lien, texte ou photo. */
export function ModeTabs({ value, onChange }: { value: ImportMode; onChange: (mode: ImportMode) => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.segment}>
      {MODES.map((m) => {
        const active = m.key === value;
        return (
          <Pressable
            key={m.key}
            testID={`import-mode-${m.key}`}
            onPress={() => onChange(m.key)}
            style={[styles.segItem, active && styles.segItemActive]}
          >
            <Feather name={m.icon} size={16} color={active ? colors.onSurfaceInverse : colors.onSurfaceTertiary} />
            <Text style={[styles.segText, active && styles.segTextActive]}>{t(m.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  segment: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.lg, padding: 4, marginTop: spacing.lg },
  segItem: { flex: 1, height: 40, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  segItemActive: { backgroundColor: c.surfaceInverse },
  segText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurfaceTertiary },
  segTextActive: { color: c.onSurfaceInverse },
}));
