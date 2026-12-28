import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";

import { api } from "@/src/api";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

/** Lien « Supprimer mon compte » et sa confirmation. */
export function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/auth/account", { method: "DELETE" });
      setOpen(false);
      onDeleted();
    } catch (e: any) {
      setError(e?.message || t("La suppression a échoué. Réessayez."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable
        testID="profile-delete-account-button"
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
        style={styles.link}
      >
        <Text style={styles.linkText}>{t("Supprimer mon compte")}</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog} testID="delete-account-dialog">
            <Text style={styles.title}>{t("Supprimer votre compte ?")}</Text>
            <Text style={styles.body}>
              {t("Vos recettes, photos, notes, planning et liste de courses seront définitivement effacés. Cette action est irréversible.")}
            </Text>
            {error && (
              <Text style={styles.error} testID="delete-account-error">
                {error}
              </Text>
            )}
            <Pressable testID="delete-account-confirm" onPress={remove} disabled={busy} style={styles.danger}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.dangerText}>{t("Supprimer définitivement")}</Text>}
            </Pressable>
            <Pressable testID="delete-account-cancel" onPress={() => setOpen(false)} disabled={busy} style={styles.cancel}>
              <Text style={styles.cancelText}>{t("Annuler")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  link: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.md },
  linkText: { fontFamily: fonts.medium, fontSize: 14, color: c.muted, textDecorationLine: "underline" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: spacing.xl },
  dialog: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginVertical: spacing.md },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginBottom: spacing.sm },
  danger: { height: 52, borderRadius: radius.lg, backgroundColor: c.error, alignItems: "center", justifyContent: "center" },
  dangerText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  cancel: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  cancelText: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurface },
}));
