import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api, recipeImageSource } from "@/src/api";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = { visible: boolean; busy: boolean; onClose: () => void; onPick: (recipe: Recipe) => void };

/** Choix d'une recette du carnet pour un créneau du planning. */
export function RecipePicker({ visible, busy, onClose, onPick }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["recipes", "", "Tous"], queryFn: () => api<Recipe[]>("/recipes?"), enabled: visible });
  const list = (data ?? []).filter((r) => r.title.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]} testID="plan-picker">
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{t("Choisir une recette")}</Text>
            <Pressable testID="plan-picker-close" onPress={onClose} style={styles.iconBtn}>
              <Feather name="x" size={22} color={colors.onSurface} />
            </Pressable>
          </View>
          <TextInput
            testID="plan-picker-search"
            value={q}
            onChangeText={setQ}
            placeholder={t("Rechercher")}
            placeholderTextColor={colors.muted}
            style={styles.search}
          />
          {isLoading || busy ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ marginVertical: spacing.xl }} />
          ) : (
            <FlatList
              data={list}
              keyExtractor={(r) => r.recipe_id}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 420 }}
              ListEmptyComponent={<Text style={[styles.muted, { padding: spacing.lg }]}>{t("Aucune recette.")}</Text>}
              renderItem={({ item }) => (
                <Pressable testID={`plan-picker-item-${item.recipe_id}`} onPress={() => onPick(item)} style={styles.pickRow}>
                  <Image source={recipeImageSource(item.image_url, item.category)} style={styles.thumb} contentFit="cover" />
                  <Text style={styles.entryTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  muted: { fontFamily: fonts.body, fontSize: 15, color: c.muted },
  thumb: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  entryTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surfaceSecondary, padding: spacing.xl, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
  search: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: c.surfaceTertiary,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: c.onSurface,
    marginVertical: spacing.md,
  },
  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
}));
