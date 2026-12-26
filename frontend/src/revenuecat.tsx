import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import Purchases, { LOG_LEVEL } from "react-native-purchases";
import type { CustomerInfo, PurchasesPackage } from "react-native-purchases";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { SUBSCRIPTIONS_ENABLED } from "@/src/constants";

const TEST_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

export const REVENUECAT_ENTITLEMENT_IDENTIFIER = "pro";

export const rcEnabled = SUBSCRIPTIONS_ENABLED && (Platform.OS !== "web" || __DEV__); // web preview uses the Test Store
export const isTestStore = Platform.OS === "web" || __DEV__;

function getRevenueCatApiKey() {
  if (!TEST_KEY || !IOS_KEY || !ANDROID_KEY) {
    throw new Error("RevenueCat public API keys not found; run connectors__revenuecat_setup");
  }
  if (isTestStore) return TEST_KEY; // Expo Go and web preview: Test Store
  if (Platform.OS === "ios") return IOS_KEY;
  if (Platform.OS === "android") return ANDROID_KEY;
  return TEST_KEY;
}

export function initializeRevenueCat() {
  if (!rcEnabled) return;
  Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
  Purchases.configure({ apiKey: getRevenueCatApiKey() }); // no appUserID: logIn sets identity
}

function useSubscriptionContext(userId: string | null) {
  const queryClient = useQueryClient();
  const rcIdentityRef = useRef<string | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const [boundUserId, setBoundUserId] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const retriesRef = useRef(0);
  const attemptUserRef = useRef<string | null>(null);

  // A new user (or sign-out) starts with a clean retry budget and no stale error.
  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    setIdentityError(null);
  }

  // Bind purchases to the signed-in app user (session restore and sign-in), unbind on sign-out.
  // Calls are serialized so overlapping logIn/logOut never race; a failed logIn is retried.
  useEffect(() => {
    if (!rcEnabled) return;
    chainRef.current = chainRef.current.then(async () => {
      if (attemptUserRef.current !== userId) {
        attemptUserRef.current = userId;
        retriesRef.current = 0;
      }
      try {
        if (userId && rcIdentityRef.current !== userId) {
          const { customerInfo } = await Purchases.logIn(userId);
          rcIdentityRef.current = userId;
          retriesRef.current = 0;
          queryClient.setQueryData(["revenuecat", "customer-info", userId], customerInfo);
          setBoundUserId(userId);
          setIdentityError(null);
        } else if (!userId && rcIdentityRef.current) {
          rcIdentityRef.current = null;
          setBoundUserId(null);
          await Purchases.logOut();
        }
      } catch (e: any) {
        console.log("[rc] identity error", e?.message || String(e));
        if (userId && retriesRef.current < 4) {
          retriesRef.current += 1;
          setTimeout(() => setRetryTick((t) => t + 1), 1500 * retriesRef.current);
        } else {
          setIdentityError(e?.message || String(e));
        }
      }
    });
  }, [userId, queryClient, retryTick]);

  // Status is only read once the app user is bound, so a stale anonymous answer can't overwrite it.
  const customerInfoQuery = useQuery({
    queryKey: ["revenuecat", "customer-info", boundUserId],
    queryFn: () => Purchases.getCustomerInfo(),
    enabled: rcEnabled && !!boundUserId,
    staleTime: 60 * 1000,
  });
  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: () => Purchases.getOfferings(),
    enabled: rcEnabled,
    staleTime: 300 * 1000,
  });

  // The SDK pushes fresh CustomerInfo after purchases, restores, renewals and logIn/logOut.
  useEffect(() => {
    if (!rcEnabled) return;
    const listener = (info: CustomerInfo) => {
      const bound = rcIdentityRef.current;
      if (bound) queryClient.setQueryData(["revenuecat", "customer-info", bound], info);
    };
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(listener);
    };
  }, [queryClient]);

  const purchaseMutation = useMutation({
    mutationFn: async (pkg: PurchasesPackage) => {
      const id = await Purchases.getAppUserID();
      if (!id || id.startsWith("$RCAnonymousID:")) throw new Error("identity_not_ready");
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      return customerInfo;
    },
    // The update listener does not fire on the web preview; write the result so the UI unlocks in-session.
    onSuccess: (info) => {
      const bound = rcIdentityRef.current;
      if (bound) queryClient.setQueryData(["revenuecat", "customer-info", bound], info);
    },
  });
  const restoreMutation = useMutation({
    mutationFn: () => Purchases.restorePurchases(),
    onSuccess: (info) => {
      const bound = rcIdentityRef.current;
      if (bound) queryClient.setQueryData(["revenuecat", "customer-info", bound], info);
    },
  });

  const info = customerInfoQuery.data;
  // Abonnement coupé : tout le monde a accès à tout.
  const isSubscribed = !SUBSCRIPTIONS_ENABLED || info?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined;
  const identityReady = !!userId && boundUserId === userId;
  // True until we know the signed-in user's real status (avoids a "free" flash for Pro users).
  const statusLoading = rcEnabled && !!userId && (!identityReady || customerInfoQuery.isPending) && !identityError;

  return {
    customerInfo: info,
    offerings: offeringsQuery.data,
    offeringsError: offeringsQuery.isError,
    isSubscribed,
    identityReady,
    identityError,
    statusLoading,
    isLoading: statusLoading || offeringsQuery.isLoading,
    purchase: purchaseMutation.mutateAsync,
    restore: restoreMutation.mutateAsync,
    isPurchasing: purchaseMutation.isPending,
    isRestoring: restoreMutation.isPending,
  };
}

type SubscriptionContextValue = ReturnType<typeof useSubscriptionContext>;
const Context = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  return <Context.Provider value={useSubscriptionContext(userId)}>{children}</Context.Provider>;
}

export function useSubscription() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useSubscription must be used within a SubscriptionProvider");
  return ctx;
}
