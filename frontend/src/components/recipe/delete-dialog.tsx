import { ActivityIndicator, Modal, Pressable, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { TRASH_DAYS } from "@/src/constants";
import { t, tn } from "@/src/i18n";

type Props = {
  visible: boolean;
  pending: boolean;
  /** Nombre de recettes à supprimer. */
  count?: number;
  /** Efface pour de bon, depuis la corbeille. */
  forever?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Demande de confirmation avant de supprimer une ou plusieurs recettes. */
export function DeleteDialog({ visible, pending, count = 1, forever = false, onConfirm, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]} testID="delete-confirm-sheet">
          <Text style={styles.sheetTitle}>{count > 1 ? tn(count, "Supprimer {n} recette ?", "Supprimer {n} recettes ?") : t("Supprimer cette recette ?")}</Text>
          <Text style={styles.body}>{forever
              ? t("Cette action est définitive : vous ne pourrez plus récupérer ce qui est supprimé.")
              : tn(count, "Vous pourrez la récupérer", "Vous pourrez les récupérer") + " " + t("pendant {n} jours dans la corbeille, depuis votre profil.", { n: TRASH_DAYS })}</Text>
          <Pressable
            testID="delete-confirm-button"
            style={[styles.cookBtn, { backgroundColor: colors.error, marginTop: spacing.xl }]}
            onPress={onConfirm}
            disabled={pending}
          >
            {pending ? <ActivityIndicator color={colors.onError} /> : <Text style={styles.cookText}>{forever ? t("Supprimer définitivement") : t("Mettre à la corbeille")}</Text>}
          </Pressable>
          <Pressable testID="delete-cancel-button" style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelText}>{t("Annuler")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  cookBtn: {
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  cookText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginBottom: spacing.sm },
  cancelBtn: { height: 48, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  cancelText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
