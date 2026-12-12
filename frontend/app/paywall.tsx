import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { api } from "@/src/api";
import { fonts, radius, spacing } from "@/src/fonts";
import { FREE_AI_IMPORTS, isTestStore } from "@/src/revenuecat";
import { usePro } from "@/src/pro";
import { makeStyles, useTheme } from "@/src/theme";

const PERKS = [
  { icon: "zap", text: "Imports illimités par lien, texte ou photo" },
  { icon: "shopping-cart", text: "Liste de courses depuis vos recettes et votre semaine" },
  { icon: "share-2", text: "Recettes Instagram, Facebook et sites web" },
] as const;

/** Free trial on iOS (introPrice at 0) or Android (free phase in the default offer). */
const hasTrial = (pkg: PurchasesPackage) =>
  pkg.product.introPrice?.price === 0 || !!(pkg.product as any).defaultOption?.freePhase;

export default function Paywall() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const sub = usePro();
  const { data: usage } = useQuery({ queryKey: ["usage"], queryFn: () => api<{ ai_imports: number }>("/usage") });
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PurchasesPackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const packages = [...(sub.offerings?.current?.availablePackages ?? [])].sort(
    (a, b) => Number(b.packageType === "ANNUAL") - Number(a.packageType === "ANNUAL"),
  );
  const chosen = packages.find((p) => p.identifier === selected) ?? packages.find((p) => p.packageType === "ANNUAL") ?? packages[0];

  const buy = async (pkg: PurchasesPackage) => {
    setConfirm(null);
    setError(null);
    try {
      const info = await sub.purchase(pkg);
      if (info.entitlements.active.pro) goBack();
    } catch (e: any) {
      if (e?.userCancelled) return;
      setError(e?.message === "identity_not_ready" ? "Compte en cours de connexion, réessayez dans un instant." : e?.message || "L’achat a échoué.");
    }
  };
  const onBuy = () => {
    if (!chosen) return;
    if (isTestStore) setConfirm(chosen);
    else buy(chosen);
  };
  const onRestore = async () => {
    setError(null);
    setNotice(null);
    try {
      const info = await sub.restore();
      if (info.entitlements.active.pro) goBack();
      else setNotice("Aucun abonnement à restaurer sur ce compte.");
    } catch (e: any) {
      setError(e?.message || "La restauration a échoué.");
    }
  };

  const unavailable = !sub.isLoading && packages.length === 0;
  const used = Math.min(usage?.ai_imports ?? 0, FREE_AI_IMPORTS);

  return (
    <View style={styles.root} testID="paywall-screen">
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + spacing.md }]}>
        <Pressable testID="paywall-close-button" onPress={goBack} style={styles.close} hitSlop={6}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.kicker}>CARNET GOURMAND PRO</Text>
        <Text style={styles.title}>Toutes vos recettes, sans limite</Text>
        {sub.isSubscribed ? (
          <Text style={styles.subtitle} testID="paywall-active">
            {sub.isBeta ? "Vous avez l’accès bêta : toutes les fonctions Pro sont débloquées. Merci de tester !" : "Vous êtes abonné à Pro. Merci !"}
          </Text>
        ) : (
          <Text style={styles.subtitle} testID="paywall-usage">
            Imports gratuits utilisés : {used} sur {FREE_AI_IMPORTS}. La saisie manuelle reste gratuite.
          </Text>
        )}

        <View style={styles.perks}>
          {PERKS.map((p) => (
            <View key={p.text} style={styles.perk}>
              <View style={styles.perkIcon}>
                <Feather name={p.icon} size={16} color={colors.brandPrimary} />
              </View>
              <Text style={styles.perkText}>{p.text}</Text>
            </View>
          ))}
        </View>

        {(error || sub.identityError) && (
          <Text style={[styles.error, { marginBottom: spacing.md }]} testID="paywall-error">
            {error || "Impossible de relier l’abonnement à votre compte. Fermez puis rouvrez l’app."}
          </Text>
        )}
        {notice && <Text style={[styles.notice, { marginBottom: spacing.md }]} testID="paywall-notice">{notice}</Text>}

        {sub.isSubscribed ? null : sub.isLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xl }} testID="paywall-loading" />
        ) : unavailable ? (
          <Text style={styles.error} testID="paywall-unavailable">
            Les abonnements ne sont pas disponibles pour le moment. Réessayez plus tard.
          </Text>
        ) : (
          packages.map((pkg) => {
            const active = pkg.identifier === chosen?.identifier;
            const annual = pkg.packageType === "ANNUAL";
            return (
              <Pressable
                key={pkg.identifier}
                testID={`paywall-package-${annual ? "annual" : pkg.packageType === "MONTHLY" ? "monthly" : pkg.identifier}`}
                onPress={() => setSelected(pkg.identifier)}
                style={[styles.pkg, active && styles.pkgActive]}
              >
                <View style={[styles.radio, active && styles.radioActive]}>{active && <View style={styles.radioDot} />}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pkgTitle}>{annual ? "Annuel" : pkg.packageType === "MONTHLY" ? "Mensuel" : pkg.product.title}</Text>
                  <Text style={styles.pkgSub}>{hasTrial(pkg) ? "7 jours gratuits, puis " : ""}{annual ? "le meilleur prix" : "sans engagement"}</Text>
                </View>
                <Text style={styles.pkgPrice}>
                  {pkg.product.priceString}
                  <Text style={styles.pkgPer}>{annual ? " /an" : pkg.packageType === "MONTHLY" ? " /mois" : ""}</Text>
                </Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        {!sub.isSubscribed && !sub.statusLoading && !unavailable && (
          <Pressable
            testID="paywall-subscribe-button"
            onPress={onBuy}
            disabled={!chosen || !sub.identityReady || sub.isPurchasing}
            style={[styles.primary, (!chosen || !sub.identityReady) && { opacity: 0.5 }]}
          >
            {sub.isPurchasing ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{chosen && hasTrial(chosen) ? "Essayer gratuitement 7 jours" : "S’abonner"}</Text>}
          </Pressable>
        )}
        <Pressable testID="paywall-restore-button" onPress={onRestore} disabled={sub.isRestoring || !sub.identityReady} style={[styles.restore, !sub.identityReady && { opacity: 0.5 }]}>
          {sub.isRestoring ? <ActivityIndicator color={colors.onSurface} /> : <Text style={styles.restoreText}>Restaurer mes achats</Text>}
        </Pressable>
        <Text style={styles.legal}>Renouvellement automatique, résiliable à tout moment depuis votre store.</Text>
        {isTestStore && <Text style={styles.legal} testID="paywall-simulated-note">Aperçu : les achats sont simulés.</Text>}
      </View>

      <Modal visible={!!confirm} transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog} testID="paywall-confirm-dialog">
            <Text style={styles.dialogTitle}>Achat simulé</Text>
            <Text style={styles.dialogBody}>
              Dans l’aperçu, aucun paiement réel n’est effectué. Confirmer l’abonnement {confirm?.product.priceString} ?
            </Text>
            <Pressable testID="paywall-confirm-button" style={styles.primary} onPress={() => confirm && buy(confirm)}>
              <Text style={styles.primaryText}>Confirmer</Text>
            </Pressable>
            <Pressable testID="paywall-confirm-cancel" style={styles.restore} onPress={() => setConfirm(null)}>
              <Text style={styles.restoreText}>Annuler</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -spacing.sm },
  kicker: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.6, color: c.brandPrimary, marginTop: spacing.md },
  title: { fontFamily: fonts.displayBold, fontSize: 40, lineHeight: 42, color: c.onSurface, marginTop: spacing.xs },
  subtitle: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginTop: spacing.md },
  perks: { marginTop: spacing.xl, gap: spacing.md, marginBottom: spacing.xl },
  perk: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  perkIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  perkText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: c.onSurface },
  pkg: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, marginBottom: spacing.sm },
  pkgActive: { borderColor: c.brandPrimary, borderWidth: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: c.brandPrimary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.brandPrimary },
  pkgTitle: { fontFamily: fonts.bold, fontSize: 16, color: c.onSurface },
  pkgSub: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  pkgPrice: { fontFamily: fonts.bold, fontSize: 17, color: c.onSurface },
  pkgPer: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.md },
  notice: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  primary: { height: 52, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  restore: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.xs },
  restoreText: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface },
  legal: { fontFamily: fonts.body, fontSize: 12, color: c.muted, textAlign: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: spacing.xl },
  dialog: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl },
  dialogTitle: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
  dialogBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginVertical: spacing.md },
}));
