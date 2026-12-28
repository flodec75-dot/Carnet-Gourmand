import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = { notes: string; saving: boolean; onSave: (notes: string, onSaved: () => void) => void };

/** Notes personnelles ; le bouton d'enregistrement n'apparaît que si le texte a changé. */
export function RecipeNotes({ notes, saving, onSave }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <View>
      <TextInput
        testID="recipe-notes-input"
        value={draft ?? notes}
        onChangeText={setDraft}
        multiline
        placeholder={t("Astuces, variantes, temps de four chez vous…")}
        placeholderTextColor={colors.muted}
        style={styles.notes}
      />
      {draft !== null && draft !== notes && (
        <Pressable
          testID="recipe-notes-save"
          onPress={() => onSave(draft, () => setDraft(null))}
          disabled={saving}
          style={styles.notesSave}
        >
          {saving ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.smallBtnText}>{t("Enregistrer la note")}</Text>}
        </Pressable>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  notes: {
    minHeight: 96,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: c.onSurface,
    textAlignVertical: "top",
  },
  notesSave: {
    marginTop: spacing.sm,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  smallBtnText: { fontFamily: fonts.bold, color: c.onBrandPrimary },
}));
