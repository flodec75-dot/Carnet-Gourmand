import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { MAX_SECTIONS, SectionDraft, isEmptySection, newSection } from "@/src/components/edit/draft";
import { IngredientsEditor } from "@/src/components/edit/ingredients-editor";
import { StepsEditor } from "@/src/components/edit/steps-editor";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { move } from "@/src/utils/list";
import { sectionLabel } from "@/src/utils/sections";
import { t } from "@/src/i18n";

type Props = { items: SectionDraft[]; onChange: (items: SectionDraft[]) => void };

/** Parties de la recette. Le nom et les boutons n'apparaissent qu'à partir de deux parties. */
export function SectionsEditor({ items, onChange }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const several = items.length > 1;

  const set = (key: string, changes: Partial<SectionDraft>) => onChange(items.map((s) => (s.key === key ? { ...s, ...changes } : s)));
  const remove = (key: string) => {
    setConfirmKey(null);
    onChange(items.filter((s) => s.key !== key));
  };

  return (
    <View>
      {items.map((section, i) => {
        const prefix = i === 0 ? "edit" : `edit-part-${i}`;
        return (
          <View key={section.key} style={several && styles.part} testID={`edit-section-${i}`}>
            {several && (
              <>
                <View style={styles.head}>
                  <Text style={styles.label}>{t("Partie {n}", { n: i + 1 })}</Text>
                  <Pressable
                    testID={`edit-section-up-${i}`}
                    accessibilityLabel={t("Monter la partie")}
                    disabled={i === 0}
                    onPress={() => onChange(move(items, i, -1))}
                    style={[styles.iconBtn, i === 0 && styles.dim]}
                  >
                    <Feather name="arrow-up" size={18} color={colors.onSurface} />
                  </Pressable>
                  <Pressable
                    testID={`edit-section-down-${i}`}
                    accessibilityLabel={t("Descendre la partie")}
                    disabled={i === items.length - 1}
                    onPress={() => onChange(move(items, i, 1))}
                    style={[styles.iconBtn, i === items.length - 1 && styles.dim]}
                  >
                    <Feather name="arrow-down" size={18} color={colors.onSurface} />
                  </Pressable>
                  <Pressable
                    testID={`edit-section-remove-${i}`}
                    accessibilityLabel={t("Supprimer la partie")}
                    onPress={() => (isEmptySection(section) ? remove(section.key) : setConfirmKey(section.key))}
                    style={styles.iconBtn}
                  >
                    <Feather name="trash-2" size={18} color={colors.error} />
                  </Pressable>
                </View>
                {confirmKey === section.key && (
                  <View style={styles.confirm} testID="edit-section-confirm">
                    <Text style={styles.confirmText}>{t("Supprimer « {name} », ses ingrédients et ses étapes ?", { name: sectionLabel(section.name, i) })}</Text>
                    <View style={styles.confirmBtns}>
                      <Pressable testID="edit-section-confirm-yes" onPress={() => remove(section.key)} style={styles.confirmBtn}>
                        <Text style={[styles.addText, { color: colors.error }]}>{t("Supprimer")}</Text>
                      </Pressable>
                      <Pressable testID="edit-section-confirm-no" onPress={() => setConfirmKey(null)} style={styles.confirmBtn}>
                        <Text style={styles.addText}>{t("Garder")}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
                <TextInput
                  testID={`edit-section-name-${i}`}
                  value={section.name}
                  onChangeText={(name) => set(section.key, { name })}
                  maxLength={100}
                  style={styles.input}
                  placeholder={t("Nom : Pâte, Crème, Glaçage…")}
                  placeholderTextColor={colors.muted}
                />
              </>
            )}

            <Text style={styles.title}>{t("Ingrédients")}</Text>
            <IngredientsEditor
              items={section.ingredients}
              onChange={(ingredients) => set(section.key, { ingredients })}
              testIDPrefix={prefix}
            />
            <Text style={styles.title}>{t("Étapes")}</Text>
            <StepsEditor items={section.steps} onChange={(steps) => set(section.key, { steps })} testIDPrefix={prefix} />
          </View>
        );
      })}

      {items.length < MAX_SECTIONS && (
        <View style={styles.addPart}>
          {!several && <Text style={styles.hint}>{t("Un gâteau avec une pâte et une crème ? Séparez-les pour avoir une page chacune.")}</Text>}
          <Pressable testID="edit-add-section-button" onPress={() => onChange([...items, newSection()])} style={styles.addBtn}>
            <Feather name="layers" size={18} color={colors.brandPrimary} />
            <Text style={styles.addText}>{t("Ajouter une partie")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  part: { marginTop: spacing.xxl, paddingTop: spacing.md, borderTopWidth: 2, borderTopColor: c.brandPrimary },
  head: { flexDirection: "row", alignItems: "center" },
  label: { flex: 1, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, textTransform: "uppercase" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.3 },
  confirm: { padding: spacing.md, marginBottom: spacing.sm, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  confirmText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.onSurface },
  confirmBtns: { flexDirection: "row", gap: spacing.xl },
  confirmBtn: { height: 44, justifyContent: "center" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    backgroundColor: c.surfaceSecondary,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.onSurface,
  },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginTop: spacing.xxl, marginBottom: spacing.sm },
  addPart: { marginTop: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: c.divider },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c.muted },
  addBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48 },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: c.brandPrimary },
}));
