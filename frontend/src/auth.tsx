import * as Linking from "expo-linking";
import { router } from "expo-router";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { AuthError, BASE_URL, User, api, setAuthToken, setUnauthorizedHandler } from "@/src/api";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "auth_token";
const USER_KEY = "auth_user";
const LAST_SID_KEY = "auth_last_session_id";
const sentSessionIds = new Set<string>();

const extractSessionId = (url?: string | null) => {
  const m = url?.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  error: string | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  signInWithSession: (sessionToken: string, user: User) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captured = useRef<string | null>(null);

  // Screens may mount behind the splash before the token is restored; refetch once signed in.
  useEffect(() => {
    if (user) queryClient.invalidateQueries();
  }, [user]);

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

  const exchange = useCallback(async (sessionId: string, silent = false): Promise<boolean> => {
    if (sentSessionIds.has(sessionId)) return false;
    sentSessionIds.add(sessionId);
    await storage.setItem(LAST_SID_KEY, sessionId);
    setSigningIn(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_URL}/api/auth/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      if (!res.ok) throw new Error(`exchange failed ${res.status}`);
      const data = await res.json();
      await signInWithSession(data.session_token, data.user);
      console.log("[auth] signed in", data.user?.email);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.history.replaceState(window.history.state, "", `${window.location.pathname}`);
        router.replace("/");
      }
      return true;
    } catch (e) {
      console.log("[auth] exchange error", String(e));
      if (!silent) setError("Erreur de connexion. Veuillez réessayer.");
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [signInWithSession]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    const sub = Linking.addEventListener("url", ({ url }) => {
      console.log("[auth] url event", url.replace(/session_id=[^&#]+/, "session_id=***"));
      captured.current = url;
      const sid = extractSessionId(url);
      if (sid) exchange(sid);
    });
    (async () => {
      let sid: string | null = null;
      if (Platform.OS === "web" && typeof window !== "undefined") {
        sid = extractSessionId(window.location.hash) || extractSessionId(window.location.search);
      } else {
        sid = extractSessionId(await Linking.getInitialURL());
      }
      const lastSid = await storage.getItem(LAST_SID_KEY, null);
      const stored = await storage.secureGet(TOKEN_KEY, null);
      const hasStored = typeof stored === "string" && !!stored;
      // A launch link keeps its session_id; never resend one already used.
      if (sid && sid !== lastSid && (await exchange(sid, hasStored))) {
        setLoading(false);
        return;
      }
      if (sid && Platform.OS === "web") {
        window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      if (hasStored) {
        setAuthToken(stored as string);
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
  }, [exchange, clearSession]);

  const login = useCallback(async () => {
    setError(null);
    if (Platform.OS === "web") {
      window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(`${window.location.origin}/`)}`;
      return;
    }
    const rawHost = Constants.expoConfig?.hostUri;
    const hostUri = rawHost?.split("?")[0];
    // Link that brings the user back into this app (Expo Go dev server, published update, or build).
    const appLink = rawHost?.includes("u.expo.dev") ? Linking.createURL("") : hostUri ? `exp://${hostUri}/--/` : Linking.createURL("");
    // Google returns to our own backend page (always reachable), which parks the session under a
    // one-time nonce; the app then claims it. No dependency on Expo Go handling the deep link.
    const nonce = Crypto.getRandomBytes(24).reduce((s, b) => s + b.toString(16).padStart(2, "0"), "");
    const redirectUrl = `${BASE_URL}/api/auth/return?nonce=${nonce}&app=${encodeURIComponent(appLink)}`;
    console.log("[auth] env", Constants.executionEnvironment, rawHost, appLink);
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
    captured.current = null;
    try {
      const result = await WebBrowser.openAuthSessionAsync(authUrl, appLink);
      console.log("[auth] result", result.type);
      let sid = extractSessionId(result.type === "success" ? result.url : null) || extractSessionId(captured.current);
      if (sid) {
        await exchange(sid);
        return;
      }
      setSigningIn(true);
      // Claim the parked session (the page may still be posting it): ~20 s.
      for (let i = 0; i < 14; i++) {
        let res: Response | null = null;
        try {
          res = await fetch(`${BASE_URL}/api/auth/handoff/claim`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nonce }),
          });
        } catch {
          res = null; // network blip: try again
        }
        if (res?.ok) {
          const data = await res.json();
          await signInWithSession(data.session_token, data.user);
          setSigningIn(false);
          return;
        }
        if (res && res.status !== 404 && res.status !== 502) throw new Error(`claim ${res.status}`);
        sid = extractSessionId(captured.current);
        if (sid) {
          setSigningIn(false);
          await exchange(sid);
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setSigningIn(false);
      if (result.type !== "cancel") setError("La connexion n'a pas abouti. Réessayez.");
    } catch (e) {
      console.log("[auth] login error", String(e));
      setSigningIn(false);
      setError("Erreur de connexion. Veuillez réessayer.");
    }
  }, [exchange, signInWithSession]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    await clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, loading, signingIn, error, login, logout, signInWithSession }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}
