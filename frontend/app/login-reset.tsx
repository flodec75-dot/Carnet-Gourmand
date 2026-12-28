import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { BASE_URL } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";
import { t } from "@/src/i18n";

async function post(path: string, body: object) {
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data?.detail;
    throw new Error(typeof d === "string" ? t(d) : t("Vérifiez les champs (mot de passe : 8 caractères minimum)."));
  }
  return data;
}

export default function LoginResetScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const { signInWithSession } = useAuth();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message === "Network request failed" ? t("Pas de connexion internet.") : e?.message || t("Une erreur est survenue."));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      await post("/auth/forgot", { email: email.trim() });
      setInfo(t("Si un compte existe pour {email}, un code vient d’y être envoyé. Pensez à regarder dans les spams.", { email: email.trim() }));
      setStep("code");
    });

  const reset = () =>
    run(async () => {
      const data = await post("/auth/reset", { email: email.trim(), code: code.trim(), password });
      await signInWithSession(data.session_token, data.user);
    });

  return (
    <View style={styles.root} testID="login-reset-screen">
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl }}
      >
        <Pressable testID="reset-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/login-email"))} style={styles.back}>
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>{t("Mot de passe oublié")}</Text>
        {step === "email" ? (
          <>
            <Text style={styles.sub}>{t("Indiquez l’e-mail de votre compte : nous vous envoyons un code à 6 chiffres.")}</Text>
            <TextInput
              testID="reset-email-input"
              value={email}
              onChangeText={setEmail}
              placeholder={t("Adresse e-mail")}
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              style={styles.input}
            />
            <Pressable testID="reset-send-button" onPress={sendCode} disabled={!email.includes("@") || busy} style={[styles.primary, (!email.includes("@") || busy) && { opacity: 0.5 }]}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{t("Recevoir un code")}</Text>}
            </Pressable>
          </>
        ) : (
          <>
            {info && <Text style={styles.sub} testID="reset-info">{info}</Text>}
            <TextInput
              testID="reset-code-input"
              value={code}
              onChangeText={setCode}
              placeholder={t("Code à 6 chiffres")}
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="one-time-code"
              style={[styles.input, { letterSpacing: 4 }]}
            />
            <TextInput
              testID="reset-password-input"
              value={password}
              onChangeText={setPassword}
              placeholder={t("Nouveau mot de passe (8 caractères min.)")}
              placeholderTextColor={colors.muted}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              style={styles.input}
            />
            <Pressable testID="reset-submit-button" onPress={reset} disabled={code.length < 6 || password.length < 8 || busy} style={[styles.primary, (code.length < 6 || password.length < 8 || busy) && { opacity: 0.5 }]}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{t("Changer mon mot de passe")}</Text>}
            </Pressable>
            <Pressable testID="reset-resend-button" onPress={sendCode} disabled={busy} style={styles.link}>
              <Text style={styles.linkText}>{t("Renvoyer un code")}</Text>
            </Pressable>
            <Pressable testID="reset-change-email-button" onPress={() => { setStep("email"); setCode(""); setError(null); }} style={styles.link}>
              <Text style={styles.linkText}>{t("Changer d’e-mail")}</Text>
            </Pressable>
          </>
        )}
        {error && <Text style={styles.error} testID="reset-error">{error}</Text>}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface, marginTop: spacing.lg },
  sub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginTop: spacing.sm },
  input: { height: 56, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: spacing.lg, fontFamily: fonts.body, fontSize: 16, color: c.onSurface, marginTop: spacing.md },
  primary: { height: 56, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  link: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  linkText: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.md },
}));
