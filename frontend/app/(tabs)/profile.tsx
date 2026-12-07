import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";

export default function Profile() {
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const { data } = useQuery({ queryKey: ["recipes", "", "Tous"], queryFn: () => api<Recipe[]>("/recipes?") });
  const total = data?.length ?? 0;
  const favs = data?.filter((r) => r.favorite).length ?? 0;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: bottomChrome + spacing.xl, paddingHorizontal: spacing.xl }}
      testID="profile-screen"
    >
      <Text style={styles.title}>Profil</Text>
      <View style={styles.userRow}>
        {user?.picture ? (
          <Image source={{ uri: user.picture }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Feather name="user" size={28} color={colors.onBrandTertiary} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.name} testID="profile-name">{user?.name || "Gourmand"}</Text>
          <Text style={styles.email} testID="profile-email">{user?.email}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statValue} testID="profile-recipe-count">{total}</Text>
          <Text style={styles.statLabel}>recettes</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statValue} testID="profile-favorite-count">{favs}</Text>
          <Text style={styles.statLabel}>favoris</Text>
        </View>
      </View>

      <Pressable testID="profile-logout-button" onPress={logout} style={({ pressed }) => [styles.logout, pressed && { opacity: 0.7 }]}>
        <Feather name="log-out" size={18} color={colors.error} />
        <Text style={styles.logoutText}>Se déconnecter</Text>
      </Pressable>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: spacing.xl },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  email: { fontFamily: fonts.body, fontSize: 14, color: c.muted },
  stats: { flexDirection: "row", marginTop: spacing.xl, paddingVertical: spacing.xl, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.divider },
  stat: { flex: 1, alignItems: "flex-start" },
  statDivider: { width: 1, backgroundColor: c.divider, marginRight: spacing.xl },
  statValue: { fontFamily: fonts.displayBold, fontSize: 44, color: c.brandPrimary },
  statLabel: { fontFamily: fonts.medium, fontSize: 14, color: c.muted },
  logout: { marginTop: spacing.xxl, height: 52, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  logoutText: { fontFamily: fonts.bold, fontSize: 15, color: c.error },
}));
