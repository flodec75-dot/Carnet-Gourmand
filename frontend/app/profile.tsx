import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { DeleteAccount } from "@/src/components/delete-account";
import { FREE_AI_IMPORTS, SUBSCRIPTIONS_ENABLED } from "@/src/constants";
import { useSubscription } from "@/src/revenuecat";
import { makeStyles, useTheme } from "@/src/theme";

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles();
  const { data } = useQuery({ queryKey: ["recipes", "", "Tous"], queryFn: () => api<Recipe[]>("/recipes?") });
  const total = data?.length ?? 0;
  const favs = data?.filter((r) => r.favorite).length ?? 0;
  const router = useRouter();
  const sub = useSubscription();
  const { data: usage } = useQuery({ queryKey: ["usage"], queryFn: () => api<{ ai_imports: number }>("/usage") });

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl }}
      testID="profile-screen"
    >
      <Pressable testID="profile-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={styles.back} hitSlop={6}>
        <Feather name="arrow-left" size={22} color={colors.onSurface} />
      </Pressable>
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
          <Text style={styles.userId} selectable testID="profile-user-id">ID : {user?.user_id}</Text>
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

      {SUBSCRIPTIONS_ENABLED && (
        <Pressable testID="profile-subscription-card" onPress={() => router.push("/paywall")} style={styles.subCard}>
          <Feather name={sub.isSubscribed ? "award" : "zap"} size={20} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.subTitle} testID="profile-plan">{sub.statusLoading ? "Abonnement…" : sub.isSubscribed ? "Carnet Gourmand Pro" : "Formule gratuite"}</Text>
            <Text style={styles.email}>
              {sub.isSubscribed
                ? "Imports illimités"
                : `${Math.min(usage?.ai_imports ?? 0, FREE_AI_IMPORTS)} / ${FREE_AI_IMPORTS} imports gratuits utilisés`}
            </Text>
          </View>
          <Text style={styles.subLink}>{sub.isSubscribed ? "Gérer" : "Passer à Pro"}</Text>
        </Pressable>
      )}

      <Pressable testID="profile-logout-button" onPress={logout} style={({ pressed }) => [styles.logout, pressed && { opacity: 0.7 }]}>
        <Feather name="log-out" size={18} color={colors.error} />
        <Text style={styles.logoutText}>Se déconnecter</Text>
      </Pressable>

      <DeleteAccount onDeleted={logout} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: spacing.xl },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  email: { fontFamily: fonts.body, fontSize: 14, color: c.muted },
  userId: { fontFamily: fonts.body, fontSize: 12, color: c.muted, marginTop: 2 },
  stats: { flexDirection: "row", marginTop: spacing.xl, paddingVertical: spacing.xl, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.divider },
  stat: { flex: 1, alignItems: "flex-start" },
  statDivider: { width: 1, backgroundColor: c.divider, marginRight: spacing.xl },
  statValue: { fontFamily: fonts.displayBold, fontSize: 44, color: c.brandPrimary },
  statLabel: { fontFamily: fonts.medium, fontSize: 14, color: c.muted },
  logout: { marginTop: spacing.xl, height: 52, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  logoutText: { fontFamily: fonts.bold, fontSize: 15, color: c.error },
  subCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandTertiary },
  subTitle: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface },
  subLink: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
}));
