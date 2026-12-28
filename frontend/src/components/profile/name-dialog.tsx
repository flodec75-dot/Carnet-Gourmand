import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { User, api } from "@/src/api";
import { fonts, radius, spacing } from "@/src/fonts";
import { t } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";

type Props = { name: string; onClose: () => void; onSaved: (user: User) => void };

/** Changement du nom affiché. À monter seulement quand il est ouvert. */
export function NameDialog({ name, onClose, onSaved }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [value, setValue] = useState(name);
  const save = useMutation({
    mutationFn: () => api<User>("/auth/me", { method: "PATCH", body: { name: value.trim() } }),
    onSuccess: onSaved,
  });
  const ready = !!value.trim() && !save.isPending;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.card} testID="name-dialog">
            <Text style={styles.title}>{t("Votre nom")}</Text>
            <TextInput
              testID="name-input"
              value={value}
              onChangeText={setValue}
              onSubmitEditing={() => ready && save.mutate()}
              maxLength={100}
              autoFocus
              returnKeyType="done"
              placeholder={t("Votre nom")}
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            {save.isError && <Text style={styles.error} testID="name-error">{save.error.message}</Text>}
            <View style={styles.actions}>
              <Pressable testID="name-cancel" onPress={onClose} style={styles.button}>
                <Text style={styles.cancelText}>{t("Annuler")}</Text>
              </Pressable>
              <Pressable testID="name-save" onPress={() => save.mutate()} disabled={!ready} style={[styles.button, styles.primary, !ready && { opacity: 0.5 }]}>
                {save.isPending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{t("Enregistrer")}</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: spacing.xl },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl },
  title: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface, marginBottom: spacing.md },
  input: { height: 52, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary, color: c.onSurfaceTertiary, fontFamily: fonts.body, fontSize: 16, paddingHorizontal: spacing.lg },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl },
  button: { flex: 1, height: 48, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: c.brandPrimary },
  primaryText: { fontFamily: fonts.bold, fontSize: 15, color: c.onBrandPrimary },
  cancelText: { fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
}));
