import { useAuth as useClerkAuth, useSignIn, useSignUp } from "@clerk/expo";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@react-native-vector-icons/feather";

import { BASE_URL } from "@/src/api";
import { useAuth } from "@/src/auth";
import ClerkAuthProvider from "@/src/components/clerk-provider";
import { fonts, radius, spacing } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

const RESEND_SECONDS = 30; // Clerk sends one code per number per 30 s; every code is a billed SMS

/** French numbers typed as 06… become +336…; anything starting with + is kept. */
const toE164 = (raw: string) => {
  const s = raw.replace(/[\s.\-()]/g, "");
  if (s.startsWith("+")) return s;
  if (s.startsWith("00")) return `+${s.slice(2)}`;
  if (s.startsWith("0")) return `+33${s.slice(1)}`;
  return `+33${s}`;
};

export default function LoginPhoneScreen() {
  return (
    <ClerkAuthProvider>
      <PhoneFlow />
    </ClerkAuthProvider>
  );
}

function PhoneFlow() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles();
  const { signInWithSession } = useAuth();
  const { getToken, signOut, isSignedIn } = useClerkAuth();
  const { signIn, errors: signInErrors, fetchStatus } = useSignIn();
  const { signUp, errors: signUpErrors } = useSignUp();
  const [input, setInput] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"enter-phone" | "sign-in-code" | "sign-up-code">("enter-phone");
  const [message, setMessage] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [linking, setLinking] = useState(false);
  const busy = fetchStatus === "fetching" || linking;
  const phoneNumber = toE164(input);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // Once Clerk has verified the number, trade its session for the app's own session.
  const linkSession = async () => {
    setLinking(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/api/auth/clerk`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      await signOut().catch(() => {});
      await signInWithSession(data.session_token, data.user);
    } catch (e) {
      console.log("[phone] link error", String(e));
      setMessage("Connexion impossible. Réessayez.");
      setLinking(false);
    }
  };

  // A Clerk session left from an earlier attempt: finish the sign-in directly.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isSignedIn && !linking) linkSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  const sendCode = async () => {
    setMessage("");
    const { error } = await signIn.create({ identifier: phoneNumber });
    if (!error) {
      await signIn.phoneCode.sendCode({ phoneNumber });
      setResendIn(RESEND_SECONDS);
      return setMode("sign-in-code");
    }
    if (error.errors?.[0]?.code === "form_identifier_not_found") {
      const up = await signUp.create({ phoneNumber });
      if (up.error) return setMessage(up.error.errors?.[0]?.longMessage ?? "Impossible de créer le compte.");
      await signUp.verifications.sendPhoneCode();
      setResendIn(RESEND_SECONDS);
      return setMode("sign-up-code");
    }
    setMessage(error.errors?.[0]?.longMessage ?? "Impossible d'envoyer un code à ce numéro.");
  };

  const resendCode = async () => {
    if (resendIn > 0 || busy) return;
    setMessage("");
    const { error } =
      mode === "sign-in-code" ? await signIn.phoneCode.sendCode({ phoneNumber }) : await signUp.verifications.sendPhoneCode();
    if (error) return setMessage(error.errors?.[0]?.longMessage ?? "Impossible d'envoyer un nouveau code pour l'instant.");
    setResendIn(RESEND_SECONDS);
  };

  const verifyCode = async () => {
    setMessage("");
    if (mode === "sign-in-code") {
      const { error } = await signIn.phoneCode.verifyCode({ code });
      if (error) return setMessage("Ce code n'est pas bon. Réessayez.");
      if (signIn.status === "complete") await signIn.finalize({ navigate: () => {} });
      return;
    }
    const { error } = await signUp.verifications.verifyPhoneCode({ code });
    if (error) return setMessage("Ce code n'est pas bon. Réessayez.");
    if (signUp.status === "complete") await signUp.finalize({ navigate: () => {} });
  };

  const startOver = async () => {
    await signIn.reset();
    setCode("");
    setResendIn(0);
    setMode("enter-phone");
  };

  const err =
    message ||
    (mode === "enter-phone"
      ? signInErrors?.fields?.identifier?.message
      : (signInErrors?.fields?.code?.message ?? signUpErrors?.fields?.code?.message));

  return (
    <View style={styles.root} testID="login-phone-screen">
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl }}
      >
        <Pressable testID="phone-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))} style={styles.back}>
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </Pressable>
        {mode === "enter-phone" ? (
          <>
            <Text style={styles.title} testID="phone-title">Votre numéro</Text>
            <Text style={styles.sub}>Nous vous envoyons un code par SMS pour vous connecter.</Text>
            <TextInput
              testID="phone-input"
              value={input}
              onChangeText={setInput}
              placeholder="06 12 34 56 78"
              placeholderTextColor={colors.muted}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              style={styles.input}
            />
            <Text style={styles.hint}>Numéro français, ou au format international (+32…, +41…).</Text>
            <Pressable testID="send-code-button" disabled={input.replace(/\D/g, "").length < 9 || busy} onPress={sendCode} style={[styles.primary, (input.replace(/\D/g, "").length < 9 || busy) && { opacity: 0.5 }]}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>Recevoir un code</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>Code reçu</Text>
            <Text style={styles.sub} testID="code-sent-to">Entrez le code envoyé au {phoneNumber}.</Text>
            <TextInput
              testID="code-input"
              value={code}
              onChangeText={setCode}
              placeholder="123456"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              maxLength={6}
              style={[styles.input, { letterSpacing: 6 }]}
            />
            <Pressable testID="verify-code-button" disabled={code.length < 6 || busy} onPress={verifyCode} style={[styles.primary, (code.length < 6 || busy) && { opacity: 0.5 }]}>
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>Valider</Text>}
            </Pressable>
            <Pressable testID="resend-code-button" disabled={busy || resendIn > 0} onPress={resendCode} style={[styles.link, (busy || resendIn > 0) && { opacity: 0.5 }]}>
              <Text style={styles.linkText}>{resendIn > 0 ? `Nouveau code dans ${resendIn} s` : "Renvoyer un code"}</Text>
            </Pressable>
            <Pressable testID="start-over-button" onPress={startOver} style={styles.link}>
              <Text style={styles.linkText}>Changer de numéro</Text>
            </Pressable>
          </>
        )}
        {!!err && <Text style={styles.error} testID="phone-error">{err}</Text>}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  back: { width: 44, height: 44, justifyContent: "center", marginLeft: -spacing.xs },
  title: { fontFamily: fonts.displayBold, fontSize: 40, color: c.onSurface, marginTop: spacing.lg },
  sub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.muted, marginTop: spacing.sm },
  input: { height: 56, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, paddingHorizontal: spacing.lg, fontFamily: fonts.medium, fontSize: 18, color: c.onSurface, marginTop: spacing.xl },
  hint: { fontFamily: fonts.body, fontSize: 13, color: c.muted, marginTop: spacing.sm },
  primary: { height: 56, borderRadius: radius.lg, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  primaryText: { fontFamily: fonts.bold, fontSize: 16, color: c.onBrandPrimary },
  link: { height: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  linkText: { fontFamily: fonts.bold, fontSize: 14, color: c.onSurface },
  error: { fontFamily: fonts.medium, fontSize: 14, color: c.error, marginTop: spacing.lg },
}));
