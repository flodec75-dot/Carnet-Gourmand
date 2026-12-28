import { Pressable, Text, TextInput, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { StepDraft, newStep } from "@/src/components/edit/draft";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { move } from "@/src/utils/list";
import { t } from "@/src/i18n";

type Props = { items: StepDraft[]; onChange: (items: StepDraft[]) => void; testIDPrefix?: string };

/** Étapes modifiables, à réordonner avec les flèches. */
export function StepsEditor({ items, onChange, testIDPrefix = "edit" }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View>
      {items.map((step, i) => (
        <View key={step.key} style={styles.stepCard} testID={`${testIDPrefix}-step-${i}`}>
          <View style={styles.stepHead}>
            <Text style={styles.stepNum}>{String(i + 1).padStart(2, "0")}</Text>
            <View style={styles.stepTools}>
              <Pressable
                testID={`${testIDPrefix}-step-up-${i}`}
                onPress={() => onChange(move(items, i, -1))}
                disabled={i === 0}
                style={[styles.iconBtn, i === 0 && styles.dim]}
              >
                <Feather name="arrow-up" size={18} color={colors.onSurface} />
              </Pressable>
              <Pressable
                testID={`${testIDPrefix}-step-down-${i}`}
                onPress={() => onChange(move(items, i, 1))}
                disabled={i === items.length - 1}
                style={[styles.iconBtn, i === items.length - 1 && styles.dim]}
              >
                <Feather name="arrow-down" size={18} color={colors.onSurface} />
              </Pressable>
              <Pressable
                testID={`${testIDPrefix}-step-remove-${i}`}
                onPress={() => onChange(items.filter((x) => x.key !== step.key))}
                style={styles.iconBtn}
              >
                <Feather name="trash-2" size={18} color={colors.error} />
              </Pressable>
            </View>
          </View>
          <TextInput
            testID={`${testIDPrefix}-step-input-${i}`}
            value={step.text}
            onChangeText={(t) => onChange(items.map((x) => (x.key === step.key ? { ...x, text: t } : x)))}
            style={[styles.input, styles.multiline]}
            multiline
            placeholder={t("Décrivez l'étape")}
            placeholderTextColor={colors.muted}
          />
        </View>
      ))}
      <Pressable testID={`${testIDPrefix}-add-step-button`} onPress={() => onChange([...items, newStep()])} style={styles.addBtn}>
        <Feather name="plus" size={18} color={colors.brandPrimary} />
        <Text style={styles.addText}>{t("Ajouter une étape")}</Text>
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
  multiline: { minHeight: 88, paddingTop: spacing.md, textAlignVertical: "top" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.3 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, marginTop: spacing.sm },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
  stepCard: { marginTop: spacing.md },
  stepHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stepNum: { fontFamily: fonts.displayBold, fontSize: 24, color: c.brandPrimary },
  stepTools: { flexDirection: "row" },
}));
