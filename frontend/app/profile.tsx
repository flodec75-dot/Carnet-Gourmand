import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { Recipe, User, api, uploadProfilePhoto } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { Avatar } from "@/src/components/avatar";
import type { PickedPhoto } from "@/src/components/crop-modal";
import { PhotoSheet } from "@/src/components/photo-sheet";
import { NameDialog } from "@/src/components/profile/name-dialog";
import { Settings } from "@/src/components/profile/settings";
import { DeleteAccount } from "@/src/components/delete-account";
import { FREE_AI_IMPORTS, SUBSCRIPTIONS_ENABLED } from "@/src/constants";
import { prepareImage } from "@/src/utils/image";
import { useSubscription } from "@/src/revenuecat";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, logout, updateUser } = useAuth();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const { colors } = useTheme();
  const styles = useStyles();
  const { data } = useQuery({ queryKey: ["recipes", "", "Tous"], queryFn: () => api<Recipe[]>("/recipes?") });
  const total = data?.length ?? 0;
  const favs = data?.filter((r) => r.favorite).length ?? 0;
  const router = useRouter();
  const sub = useSubscription();
  const { data: usage } = useQuery({ queryKey: ["usage"], queryFn: () => api<{ ai_imports: number }>("/usage") });

  // Une photo pour l'envoyer, null pour la retirer.
  const photo = useMutation({
    mutationFn: async (picked: PickedPhoto | null) =>
      picked ? uploadProfilePhoto(await prepareImage(picked)) : api<User>("/auth/me/photo", { method: "DELETE" }),
    onSuccess: async (u) => {
      await updateUser(u);
      setPhotoOpen(false);
    },
  });
  const openPhoto = () => {
    photo.reset();
    setPhotoOpen(true);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl }}
      testID="profile-screen"
    >
      <Pressable testID="profile-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={styles.back} hitSlop={6}>
        <Feather name="arrow-left" size={22} color={colors.onSurface} />
      </Pressable>
      <Text style={styles.title}>{t("Profil")}</Text>
      <View style={styles.userRow}>
        <Pressable testID="profile-photo-button" accessibilityLabel={t("Changer la photo de profil")} onPress={openPhoto}>
          <Avatar size={72} />
          <View style={styles.photoBadge}>
            <Feather name="camera" size={13} color={colors.onBrandPrimary} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} testID="profile-name">{user?.name || "Gourmand"}</Text>
          <Text style={styles.email} testID="profile-email">{user?.email}</Text>
          <Text style={styles.userId} selectable testID="profile-user-id">{t("ID : {id}", { id: user?.user_id ?? "" })}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statValue} testID="profile-recipe-count">{total}</Text>
          <Text style={styles.statLabel}>{t("recettes")}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statValue} testID="profile-favorite-count">{favs}</Text>
          <Text style={styles.statLabel}>{t("favoris")}</Text>
        </View>
      </View>

      {SUBSCRIPTIONS_ENABLED && (
        <Pressable testID="profile-subscription-card" onPress={() => router.push("/paywall")} style={styles.subCard}>
          <Feather name={sub.isSubscribed ? "award" : "zap"} size={20} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.subTitle} testID="profile-plan">{sub.statusLoading ? t("Abonnement…") : sub.isSubscribed ? "Carnet Gourmand Pro" : t("Formule gratuite")}</Text>
            <Text style={styles.email}>
              {sub.isSubscribed
                ? t("Imports illimités")
                : t("{n} / {total} imports gratuits utilisés", { n: Math.min(usage?.ai_imports ?? 0, FREE_AI_IMPORTS), total: FREE_AI_IMPORTS })}
            </Text>
          </View>
          <Text style={styles.subLink}>{sub.isSubscribed ? t("Gérer") : t("Passer à Pro")}</Text>
        </Pressable>
      )}

      <Settings name={user?.name ?? ""} onEditPhoto={openPhoto} onEditName={() => setNameOpen(true)} onOpenTrash={() => router.push("/trash")} />

      <Pressable testID="profile-logout-button" onPress={logout} style={({ pressed }) => [styles.logout, pressed && { opacity: 0.7 }]}>
        <Feather name="log-out" size={18} color={colors.error} />
        <Text style={styles.logoutText}>{t("Se déconnecter")}</Text>
      </Pressable>

      <DeleteAccount onDeleted={logout} />

      <PhotoSheet
        round
        title={t("Photo de profil")}
        visible={photoOpen}
        uploading={photo.isPending}
        error={photo.error?.message}
        onClose={() => setPhotoOpen(false)}
        onPicked={(p) => photo.mutate(p)}
        onRemove={user?.picture ? () => photo.mutate(null) : undefined}
      />
      {nameOpen && (
        <NameDialog
          name={user?.name ?? ""}
          onClose={() => setNameOpen(false)}
          onSaved={(u) => {
            void updateUser(u);
            setNameOpen(false);
          }}
        />
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: spacing.xl },
  photoBadge: { position: "absolute", right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.surface, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  email: { fontFamily: fonts.body, fontSize: 14, color: c.muted },
  userId: { fontFamily: fonts.body, fontSize: 12, color: c.muted, marginTop: 2 },
  stats: { flexDirection: "row", marginTop: spacing.xl, paddingVertical: spacing.xl, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.divider },
  stat: { flex: 1, alignItems: "flex-start" },
  statDivider: { width: 1, backgroundColor: c.divider, marginRight: spacing.xl },
  statValue: { fontFamily: fonts.displayBold, fontSize: 44, color: c.brandPrimary },
  statLabel: { fontFamily: fonts.medium, fontSize: 14, color: c.muted },
  logout: { marginTop: spacing.xxl, height: 52, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  logoutText: { fontFamily: fonts.bold, fontSize: 15, color: c.error },
  subCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandTertiary },
  subTitle: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface },
  subLink: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
}));
