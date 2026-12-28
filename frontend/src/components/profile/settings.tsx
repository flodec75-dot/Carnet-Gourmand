import { Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { fonts, radius, spacing } from "@/src/fonts";
import { LANGUAGES, t } from "@/src/i18n";
import { setPreferences, usePreferences, type ThemeChoice } from "@/src/preferences";
import { makeStyles, useTheme } from "@/src/theme";

const THEMES: { key: ThemeChoice; label: string }[] = [
  { key: "light", label: "Clair" },
  { key: "dark", label: "Sombre" },
  { key: "auto", label: "Automatique" },
];

type Props = { name: string; onEditPhoto: () => void; onEditName: () => void; onOpenTrash: () => void };

/** Réglages du profil : photo, nom, corbeille, langue et thème. */
export function Settings({ name, onEditPhoto, onEditName, onOpenTrash }: Props) {
  const styles = useStyles();
  const { language, theme } = usePreferences();
  return (
    <View testID="profile-settings">
      <Text style={styles.title}>{t("Paramètres")}</Text>
      <Row id="photo" icon="camera" label={t("Photo de profil")} onPress={onEditPhoto} />
      <Row id="name" icon="user" label={t("Nom")} value={name} onPress={onEditName} />
      <Row id="trash" icon="trash-2" label={t("Corbeille")} onPress={onOpenTrash} />
      <Text style={styles.label}>{t("Langue")}</Text>
      <Choices id="language" options={LANGUAGES} value={language} onChange={(key) => setPreferences({ language: key })} />
      <Text style={styles.hint}>{t("Les recettes gardent la langue dans laquelle elles ont été enregistrées.")}</Text>
      <Text style={styles.label}>{t("Thème")}</Text>
      <Choices id="theme" options={THEMES.map((o) => ({ ...o, label: t(o.label) }))} value={theme} onChange={(key) => setPreferences({ theme: key })} />
      <Text style={styles.hint}>{t("Automatique suit le réglage de votre téléphone.")}</Text>
    </View>
  );
}

type RowProps = { id: string; icon: "camera" | "user" | "trash-2"; label: string; value?: string; onPress: () => void };

function Row({ id, icon, label, value, onPress }: RowProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable testID={`settings-${id}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Feather name={icon} size={18} color={colors.brandPrimary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
      <Feather name="chevron-right" size={18} color={colors.muted} />
    </Pressable>
  );
}

type ChoicesProps<K extends string> = { id: string; options: { key: K; label: string }[]; value: K; onChange: (key: K) => void };

function Choices<K extends string>({ id, options, value, onChange }: ChoicesProps<K>) {
  const styles = useStyles();
  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            testID={`settings-${id}-${o.key}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.key)}
            style={[styles.choice, active && styles.choiceActive]}
          >
            <Text style={[styles.choiceText, active && styles.choiceTextActive]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginTop: spacing.xxl, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.divider },
  rowLabel: { fontFamily: fonts.medium, fontSize: 16, color: c.onSurface },
  rowValue: { flex: 1, textAlign: "right", fontFamily: fonts.body, fontSize: 15, color: c.muted },
  label: { fontFamily: fonts.medium, fontSize: 16, color: c.onSurface, marginTop: spacing.xl, marginBottom: spacing.sm },
  choices: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.lg, padding: 4 },
  choice: { flex: 1, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xs },
  choiceActive: { backgroundColor: c.surfaceInverse },
  choiceText: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurfaceTertiary },
  choiceTextActive: { color: c.onSurfaceInverse },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: c.muted, marginTop: spacing.sm },
}));
