import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ShareIntentProvider, useShareIntentContext } from "expo-share-intent";
import { useEffect, useState } from "react";
import { ActivityIndicator, LogBox, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { AuthProvider, useAuth } from "@/src/auth";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { fontAssets } from "@/src/fonts";
import { loadPreferences } from "@/src/preferences";
import { queryClient } from "@/src/query-client";
import { initializeRevenueCat, SubscriptionProvider } from "@/src/revenuecat";
import { shareIntentEnabled } from "@/src/share-intent";
import { useTheme } from "@/src/theme";

try {
  initializeRevenueCat();
} catch (err) {
  console.warn("RevenueCat unavailable:", err);
}

// Disable logbox errors etc so that users can see the app
// and agent works as expected.
LogBox.ignoreAllLogs(true);

function Gate() {
  const { user, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const { hasShareIntent } = useShareIntentContext();

  useEffect(() => {
    if (loading) return;
    const onLogin = typeof segments[0] === "string" && segments[0].startsWith("login");
    if (!user && !onLogin) router.replace("/login");
    else if (user && onLogin) router.replace("/");
    else if (user && hasShareIntent && (segments as string[])[1] !== "import") router.navigate("/import");
  }, [user, loading, segments, router, hasShareIntent]);

  return (
    <SubscriptionProvider userId={user?.user_id ?? null}>
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      {/* La page de connexion a toujours une photo sombre. */}
      <StatusBar style={scheme === "dark" || (segments[0] as string) === "login" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }}>
        <Stack.Screen name="cook/[id]" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="edit/[id]" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="share/[id]" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="paywall" options={{ animation: "slide_from_bottom" }} />
        <Stack.Screen name="profile" />
        <Stack.Screen name="trash" />
      </Stack>
      {loading && (
        <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.surface }]} testID="app-loading">
          <ActivityIndicator color={colors.brandPrimary} size="large" />
        </View>
      )}
    </View>
    </SubscriptionProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts(fontAssets);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  useEffect(() => {
    void loadPreferences().finally(() => setPreferencesLoaded(true));
  }, []);
  // One app level ErrorBoundary; a render crash shows a reload screen
  // instead of a blank app. GestureHandlerRootView must wrap the whole tree
  // or any gesture/swipe/drawer screen crashes in Expo Go.
  return (
    <ShareIntentProvider options={{ disabled: !shareIntentEnabled, resetOnBackground: false }}>
      <GestureHandlerRootView style={styles.root}>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <KeyboardProvider>
              <AuthProvider>{fontsLoaded && preferencesLoaded ? <Gate /> : <View style={styles.root} />}</AuthProvider>
            </KeyboardProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </GestureHandlerRootView>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});
