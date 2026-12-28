import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { Feather } from "@react-native-vector-icons/feather";

import { photoSource } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useTheme } from "@/src/theme";

/** Photo de profil de la personne connectée, ou une silhouette. */
export function Avatar({ size }: { size: number }) {
  const { user } = useAuth();
  const { colors } = useTheme();
  return (
    <View style={[styles.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.brandTertiary }]}>
      {user?.picture ? (
        <Image source={photoSource(user.picture)} style={StyleSheet.absoluteFill} contentFit="cover" testID="avatar-photo" />
      ) : (
        <Feather name="user" size={size * 0.45} color={colors.onBrandTertiary} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ round: { overflow: "hidden", alignItems: "center", justifyContent: "center" } });
