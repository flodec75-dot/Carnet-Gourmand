import * as Linking from "expo-linking";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { AuthError, BASE_URL, User, api, setAuthToken, setUnauthorizedHandler } from "@/src/api";
import { askGoogleAccount, canUseGoogleWindow, forgetGoogleAccount } from "@/src/google-window";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";
import { t } from "@/src/i18n";

const TOKEN_KEY = "auth_token";
const USER_KEY = "auth_user";

/** Code que la page de retour de Google transmet à l'app installée. */
const extractHandoffCode = (url?: string | null) => url?.match(/[?#&]handoff_code=(\d{6})(?!\d)/)?.[1] ?? null;

type AuthState = {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  error: string | null;
  /** True while the app waits for the 6-digit code shown on the Google return page. */
  awaitingCode: boolean;
  submitCode: (code: string) => Promise<void>;
  cancelCode: () => void;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  signInWithSession: (sessionToken: string, user: User) => Promise<void>;
  /** Après un changement de nom ou de photo. */
  updateUser: (user: User) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captured = useRef<string | null>(null);
  const handoffNonce = useRef<string | null>(null);
  const [awaitingCode, setAwaitingCode] = useState(false);

  // Screens may mount behind the splash before the token is restored; refetch once signed in.
  const userId = user?.user_id;
  useEffect(() => {
    if (userId) queryClient.invalidateQueries();
  }, [userId]);

  const clearSession = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    await storage.removeItem(USER_KEY);
    setAuthToken(null);
    queryClient.clear();
    setUser(null);
  }, []);

  const signInWithSession = useCallback(async (sessionToken: string, u: User) => {
    await storage.secureSet(TOKEN_KEY, sessionToken);
    await storage.setItem(USER_KEY, JSON.stringify(u));
    setAuthToken(sessionToken);
    queryClient.clear();
    setUser(u);
  }, []);

  const updateUser = useCallback(async (u: User) => {
    setUser(u);
    await storage.setItem(USER_KEY, JSON.stringify(u));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    const sub = Linking.addEventListener("url", ({ url }) => {
      console.log("[auth] url event", url.replace(/handoff_code=[^&#]+/g, "handoff_code=***"));
      captured.current = url;
    });
    (async () => {
      const stored = await storage.secureGet(TOKEN_KEY, null);
      if (typeof stored === "string" && stored) {
        setAuthToken(stored);
        try {
          const me = await api<User>("/auth/me");
          await storage.setItem(USER_KEY, JSON.stringify(me));
          setUser(me);
        } catch (e) {
          if (e instanceof AuthError) {
            await clearSession();
          } else {
            // Offline or server hiccup: keep the saved session.
            const cached = await storage.getItem(USER_KEY, null);
            if (typeof cached === "string") setUser(JSON.parse(cached));
          }
        }
      }
      setLoading(false);
    })();
    return () => sub.remove();
  }, [clearSession]);

  const cancelCode = useCallback(() => {
    handoffNonce.current = null;
    setAwaitingCode(false);
    setError(null);
  }, []);

  // Trade the Google sign-in waiting on the server for a session. The code proves that the person using this app is the
  // one who signed in on the page, so a sign-in link sent by someone else is useless to them.
  const submitCode = useCallback(async (code: string) => {
    const nonce = handoffNonce.current;
    if (!nonce) return;
    setSigningIn(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_URL}/api/auth/google/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nonce, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        handoffNonce.current = null;
        setAwaitingCode(false);
        await signInWithSession(data.session_token, data.user);
        return;
      }
      // 400 = wrong code and 5xx = service down: the same code screen can be used again.
      if (res.status !== 400 && res.status < 500) {
        handoffNonce.current = null;
        setAwaitingCode(false);
      }
      setError(typeof data.detail === "string" ? t(data.detail) : t("Erreur de connexion. Veuillez réessayer."));
    } catch (e) {
      console.log("[auth] claim error", String(e));
      setError(t("Connexion impossible. Vérifiez votre réseau et réessayez."));
    } finally {
      setSigningIn(false);
    }
  }, [signInWithSession]);

  const loginWithBrowser = useCallback(async () => {
    setError(null);
    const rawHost = Constants.expoConfig?.hostUri;
    const hostUri = rawHost?.split("?")[0];
    // Link that brings the user back into this app (Expo Go dev server, published update, or build).
    const appLink = rawHost?.includes("u.expo.dev") ? Linking.createURL("") : hostUri ? `exp://${hostUri}/--/` : Linking.createURL("");
    // Google returns to a page of our server, which shows a 6-digit code. The app claims the session with
    // its one-time nonce and that code (passed automatically to the installed app, typed otherwise).
    const nonce = Crypto.getRandomBytes(24).reduce((s, b) => s + b.toString(16).padStart(2, "0"), "");
    console.log("[auth] env", Constants.executionEnvironment, rawHost, appLink);
    const authUrl = `${BASE_URL}/api/auth/google/start?nonce=${nonce}&app=${encodeURIComponent(appLink)}`;
    captured.current = null;
    handoffNonce.current = nonce;
    try {
      if (Platform.OS === "web") setAwaitingCode(true);
      const result = await WebBrowser.openAuthSessionAsync(authUrl, appLink);
      console.log("[auth] result", result.type);
      if (handoffNonce.current !== nonce) return; // cancelled or already signed in
      setAwaitingCode(true);
      // On Android the link can arrive just after the browser closes.
      let code = extractHandoffCode(result.type === "success" ? result.url : null);
      for (let i = 0; i < 5 && !code; i++) {
        code = extractHandoffCode(captured.current);
        if (!code) await new Promise((r) => setTimeout(r, 300));
      }
      if (code && handoffNonce.current === nonce) await submitCode(code);
    } catch (e) {
      console.log("[auth] login error", String(e));
      setSigningIn(false);
      setAwaitingCode(false);
      setError(t("Erreur de connexion. Veuillez réessayer."));
    }
  }, [submitCode]);

  const login = useCallback(async () => {
    if (!canUseGoogleWindow) return loginWithBrowser();
    setError(null);
    setSigningIn(true);
    const post = (path: string, body: object) =>
      fetch(`${BASE_URL}/api/auth/google/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let idToken: string | null;
    try {
      const res = await post("app/nonce", {});
      if (!res.ok) throw new Error(`nonce ${res.status}`);
      const { nonce, client_id } = await res.json();
      idToken = await askGoogleAccount(client_id, nonce);
    } catch (e) {
      // Services Google absents ou fenêtre indisponible : la connexion par le navigateur reste possible.
      console.log("[auth] google window error", String(e));
      setSigningIn(false);
      return loginWithBrowser();
    }
    try {
      if (!idToken) return; // annulé
      const res = await post("app", { id_token: idToken });
      const data = await res.json().catch(() => ({}));
      if (res.ok) await signInWithSession(data.session_token, data.user);
      else setError(typeof data.detail === "string" ? t(data.detail) : t("Erreur de connexion. Veuillez réessayer."));
    } catch (e) {
      console.log("[auth] google app error", String(e));
      setError(t("Connexion impossible. Vérifiez votre réseau et réessayez."));
    } finally {
      setSigningIn(false);
    }
  }, [loginWithBrowser, signInWithSession]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    await forgetGoogleAccount().catch(() => {});
    await clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, loading, signingIn, error, awaitingCode, submitCode, cancelCode, login, logout, signInWithSession, updateUser }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}
