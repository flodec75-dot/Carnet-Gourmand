import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { BASE_URL, User, api, setAuthToken, setUnauthorizedHandler } from "@/src/api";
import { storage } from "@/src/utils/storage";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "auth_token";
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
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captured = useRef<string | null>(null);

  const clearSession = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    setAuthToken(null);
    setUser(null);
  }, []);

  const exchange = useCallback(async (sessionId: string) => {
    if (sentSessionIds.has(sessionId)) return;
    sentSessionIds.add(sessionId);
    setSigningIn(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_URL}/api/auth/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      if (!res.ok) throw new Error("exchange failed");
      const data = await res.json();
      await storage.secureSet(TOKEN_KEY, data.session_token);
      setAuthToken(data.session_token);
      setUser(data.user);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("session_id");
        url.hash = url.hash.replace(/[#&]?session_id=[^&#]+/, "");
        window.history.replaceState(window.history.state, "", url.toString());
      }
    } catch {
      setError("Erreur de connexion. Veuillez réessayer.");
    } finally {
      setSigningIn(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    const sub = Linking.addEventListener("url", ({ url }) => {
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
      if (sid) {
        await exchange(sid);
        setLoading(false);
        return;
      }
      const stored = await storage.secureGet(TOKEN_KEY, null);
      if (typeof stored === "string" && stored) {
        setAuthToken(stored);
        try {
          const me = await api<User>("/auth/me");
          setUser(me);
        } catch {
          await clearSession();
        }
      }
      setLoading(false);
    })();
    return () => sub.remove();
  }, [exchange, clearSession]);

  const login = useCallback(async () => {
    setError(null);
    const redirectUrl =
      Platform.OS === "web" ? `${window.location.origin}/` : Linking.createURL("");
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
    if (Platform.OS === "web") {
      window.location.href = authUrl;
      return;
    }
    captured.current = null;
    try {
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      const url =
        (result.type === "success" ? result.url : null) || captured.current || (await Linking.getInitialURL());
      const sid = extractSessionId(url);
      if (sid) await exchange(sid);
    } catch {
      setError("Erreur de connexion. Veuillez réessayer.");
    }
  }, [exchange]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    await clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, loading, signingIn, error, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}
