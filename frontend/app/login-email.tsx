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

export default function LoginEmailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const { signInWithSession } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = email.includes("@") && password.length >= (mode === "register" ? 8 : 1) && (mode === "login" || name.trim().length > 0);

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_URL}/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "register" ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const d = data?.detail;
        throw new Error(typeof d === "string" ? t(d) : Array.isArray(d) ? t("Vérifiez les champs (mot de passe : 8 caractères minimum).") : t("Connexion impossible."));
      }
      await signInWithSession(data.session_token, data.user);
    } catch (e: any) {
      setError(e?.message === "Network request failed" ? t("Pas de connexion internet.") : e?.message || t("Connexion impossible."));
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="login-email-screen">
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl }}
      >
        <Pressable testID="email-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))} style={styles.back}>
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title} testID="email-title">{mode === "login" ? t("Connexion") : t("Créer un compte")}</Text>

        <View style={styles.segment}>
          {(["login", "register"] as const).map((m) => (
            <Pressable key={m} testID={`email-mode-${m}`} onPress={() => { setMode(m); setError(null); }} style={[styles.segBtn, mode === m && styles.segActive]}>
              <Text style={[styles.segText, mode === m && styles.segTextActive]}>{m === "login" ? t("J’ai un compte") : t("Nouveau compte")}</Text>
            </Pressable>
          ))}
        </View>

        {mode === "register" && (
          <TextInput testID="email-name-input" value={name} onChangeText={setName} placeholder={t("Votre prénom")} placeholderTextColor={colors.muted} autoComplete="name" style={styles.input} />
        )}
        <TextInput
          testID="email-input"
          value={email}
          onChangeText={setEmail}
          placeholder={t("Adresse e-mail")}
          placeholderTextColor={colors.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          style={styles.input}
        />
        <View style={styles.pwRow}>
          <TextInput
            testID="password-input"
            value={password}
            onChangeText={setPassword}
            placeholder={mode === "register" ? t("Mot de passe (8 caractères min.)") : t("Mot de passe")}
            placeholderTextColor={colors.muted}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            textContentType={mode === "register" ? "newPassword" : "password"}
            onSubmitEditing={submit}
            style={[styles.input, { flex: 1, marginTop: 0 }]}
          />
          <Pressable testID="password-toggle" onPress={() => setShowPw((s) => !s)} style={styles.eye}>
            <Feather name={showPw ? "eye-off" : "eye"} size={20} color={colors.muted} />
          </Pressable>
        </View>

        {error && <Text style={styles.error} testID="email-error">{error}</Text>}

        {mode === "login" && (
          <Pressable testID="email-forgot-button" onPress={() => router.push("/login-reset")} style={styles.forgot}>
            <Text style={styles.forgotText}>{t("Mot de passe oublié ?")}</Text>
          </Pressable>
        )}

        <Pressable testID="email-submit-button" onPress={submit} disabled={!valid || busy} style={[styles.primary, (!valid || busy) && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>{mode === "login" ? t("Se connecter") : t("Créer mon compte")}</Text>}
        </Pressable>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface, marginTop: spacing.lg },
  segment: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  segBtn: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  segActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  segText: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface },
  segTextActive: { color: c.onBrandPrimary },
  input: { height: 56, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: spacing.lg, fontFamily: fonts.body, fontSize: 16, color: c.onSurface, marginTop: spacing.md },
  pwRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  eye: { width: 48, height: 56, alignItems: "center", justifyContent: "center" },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.md },
  forgot: { height: 44, justifyContent: "center", alignSelf: "flex-end" },
  forgotText: { fontFamily: fonts.bold, fontSize: 14, color: c.brandPrimary },
  primary: { height: 56, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
}));
