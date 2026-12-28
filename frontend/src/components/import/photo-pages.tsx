import { Image } from "expo-image";
import type { ImagePickerAsset } from "expo-image-picker";
import { Pressable, Text, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { move } from "@/src/utils/list";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

type Props = { photos: ImagePickerAsset[]; onChange: (photos: ImagePickerAsset[]) => void };

/** Photos choisies, dans l'ordre des pages : on peut les déplacer ou les retirer. */
export function PhotoPages({ photos, onChange }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.grid} testID="import-photo-preview">
      {photos.map((photo, i) => (
        <View key={`${photo.uri}-${i}`} style={styles.card} testID={`import-photo-${i}`}>
          <Image source={{ uri: photo.uri }} style={styles.image} contentFit="cover" />
          <Text style={styles.number}>{t("Page {n}", { n: i + 1 })}</Text>
          <View style={styles.tools}>
            <Pressable
              testID={`import-photo-left-${i}`}
              accessibilityLabel={t("Avancer la page {n}", { n: i + 1 })}
              disabled={i === 0}
              onPress={() => onChange(move(photos, i, -1))}
              style={[styles.tool, i === 0 && styles.dim]}
            >
              <Feather name="arrow-left" size={18} color={colors.onSurface} />
            </Pressable>
            <Pressable
              testID={`import-photo-right-${i}`}
              accessibilityLabel={t("Reculer la page {n}", { n: i + 1 })}
              disabled={i === photos.length - 1}
              onPress={() => onChange(move(photos, i, 1))}
              style={[styles.tool, i === photos.length - 1 && styles.dim]}
            >
              <Feather name="arrow-right" size={18} color={colors.onSurface} />
            </Pressable>
            <Pressable
              testID={`import-photo-remove-${i}`}
              accessibilityLabel={t("Retirer la page {n}", { n: i + 1 })}
              onPress={() => onChange(photos.filter((_, n) => n !== i))}
              style={styles.tool}
            >
              <Feather name="trash-2" size={18} color={colors.error} />
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: spacing.md },
  card: {
    width: "48%",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    overflow: "hidden",
  },
  image: { width: "100%", aspectRatio: 3 / 4, backgroundColor: c.surfaceTertiary },
  number: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface, textAlign: "center", marginTop: spacing.sm },
  tools: { flexDirection: "row", justifyContent: "space-between" },
  tool: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.3 },
}));
