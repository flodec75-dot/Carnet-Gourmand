import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const HERO =
  "https://images.unsplash.com/photo-1663530761401-15eefb544889?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200";

export default function Login() {
  const insets = useSafeAreaInsets();
  const { login, signingIn, error, awaitingCode, submitCode, cancelCode } = useAuth();
  const [code, setCode] = useState("");
  const codeReady = code.length === 6 && !signingIn;
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <View style={styles.root} testID="login-screen">
      <Image source={{ uri: HERO }} style={styles.hero} contentFit="cover" transition={400} />
      <LinearGradient
        colors={["transparent", "rgba(28,27,26,0.55)", colors.surfaceInverse]}
        locations={[0, 0.45, 1]}
        style={styles.scrim}
      />
      <KeyboardAvoidingView behavior="padding" style={[styles.content, { paddingTop: insets.top + spacing.xxxl, paddingBottom: insets.bottom + spacing.xl }]}>
        <View style={styles.brandBlock}>
          <Text style={styles.kicker}>VOS RECETTES, ENFIN RANGÉES</Text>
          <Text style={styles.title} testID="login-title">Carnet{"\n"}Gourmand</Text>
          <Text style={styles.subtitle}>
            Importez une recette depuis un site, une publication Facebook ou Instagram, ou une simple capture d’écran.
          </Text>
        </View>
        <View>
          {error && (
            <Text style={styles.error} testID="login-error">
              {error}
            </Text>
          )}
          {awaitingCode ? (
            <View testID="login-code-form">
              <Text style={styles.codeLabel}>Saisissez le code à 6 chiffres affiché sur la page après la connexion Google.</Text>
              <TextInput
                testID="login-code-input"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="000000"
                placeholderTextColor={colors.muted}
                style={styles.codeInput}
              />
              <Pressable
                testID="login-code-submit"
                onPress={() => submitCode(code)}
                disabled={!codeReady}
                style={[styles.button, !codeReady && { opacity: 0.5 }]}
              >
                {signingIn ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.buttonText}>Valider le code</Text>}
              </Pressable>
              <Pressable testID="login-code-cancel" onPress={() => { setCode(""); cancelCode(); }} style={styles.codeCancel}>
                <Text style={styles.altText}>Annuler</Text>
              </Pressable>
            </View>
          ) : (
          <>
          <Pressable
            testID="login-google-button"
            onPress={() => { setCode(""); login(); }}
            disabled={signingIn}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}
          >
            {signingIn ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <Feather name="log-in" size={20} color={colors.onBrandPrimary} />
                <Text style={styles.buttonText}>Continuer avec Google</Text>
              </>
            )}
          </Pressable>
          <View style={styles.altRow}>
            <Pressable testID="login-email-button" onPress={() => router.push("/login-email")} style={({ pressed }) => [styles.alt, pressed && { opacity: 0.85 }]}>
              <Feather name="mail" size={18} color={colors.onSurfaceInverse} />
              <Text style={styles.altText}>E-mail</Text>
            </Pressable>
            {Platform.OS !== "web" && (
              <Pressable testID="login-phone-button" onPress={() => router.push("/login-phone")} style={({ pressed }) => [styles.alt, pressed && { opacity: 0.85 }]}>
                <Feather name="smartphone" size={18} color={colors.onSurfaceInverse} />
                <Text style={styles.altText}>Téléphone</Text>
              </Pressable>
            )}
          </View>
          </>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surfaceInverse },
  hero: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "75%" },
  content: { flex: 1, justifyContent: "space-between", paddingHorizontal: spacing.xl },
  brandBlock: { marginTop: "35%" },
  kicker: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 2, color: c.onSurfaceInverse, opacity: 0.85 },
  title: { fontFamily: fonts.displayBold, fontSize: 60, lineHeight: 62, color: c.onSurfaceInverse, marginTop: spacing.md },
  subtitle: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.onSurfaceInverse, opacity: 0.9, marginTop: spacing.lg, maxWidth: 320 },
  button: {
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: c.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  buttonText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  codeLabel: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: c.onSurfaceInverse, marginBottom: spacing.md },
  codeInput: { height: 56, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.bold, fontSize: 24, letterSpacing: 8, textAlign: "center", marginBottom: spacing.md },
  codeCancel: { height: 48, alignItems: "center", justifyContent: "center" },
  altRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  alt: { flex: 1, height: 52, borderRadius: radius.lg, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  altText: { fontFamily: fonts.bold, fontSize: 15, color: c.onSurfaceInverse },
  error: { fontFamily: fonts.medium, color: c.onError, backgroundColor: c.error, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
}));
