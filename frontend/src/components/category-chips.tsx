import { Pressable, ScrollView, Text } from "react-native";

import { CATEGORIES } from "@/src/constants";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = { value: string; onChange: (category: string) => void; testIDPrefix: string };

/** Choix de la catégorie, sur une ligne qui défile. */
export function CategoryChips({ value, onChange, testIDPrefix }: Props) {
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
      {CATEGORIES.map((cat) => {
        const active = cat === value;
        return (
          <Pressable
            key={cat}
            testID={`${testIDPrefix}-${cat}`}
            onPress={() => !active && onChange(cat)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(cat)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  chipRow: { height: 56, flexGrow: 0, marginHorizontal: -spacing.xl },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.xl, alignItems: "center" },
  chip: {
    height: 36,
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: c.brandTertiary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  chipTextActive: { color: c.onBrandTertiary },
}));
