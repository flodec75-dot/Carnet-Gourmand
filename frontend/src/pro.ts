import { useQuery } from "@tanstack/react-query";

import { api } from "@/src/api";
import { useSubscription } from "@/src/revenuecat";

export type Usage = { ai_imports: number; beta: boolean; beta_until: string | null };

export const useUsage = () => useQuery({ queryKey: ["usage"], queryFn: () => api<Usage>("/usage") });

/**
 * Pro access = a real store subscription (RevenueCat) OR a beta-tester access granted by the
 * app's own server after redeeming the owner's beta code. Same shape as useSubscription().
 */
export function usePro() {
  const sub = useSubscription();
  const usageQ = useUsage();
  const isBeta = !!usageQ.data?.beta;
  return {
    ...sub,
    isBeta,
    betaUntil: usageQ.data?.beta_until ?? null,
    isSubscribed: sub.isSubscribed || isBeta,
    // Until /usage answers we don't know about beta access: treat as loading, not as free.
    statusLoading: isBeta ? false : sub.statusLoading || (usageQ.isPending && !usageQ.isError),
  };
}
