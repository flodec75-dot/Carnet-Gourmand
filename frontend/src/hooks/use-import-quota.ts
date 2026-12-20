import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/src/api";
import { FREE_AI_IMPORTS } from "@/src/constants";
import { useSubscription } from "@/src/revenuecat";

type Usage = { ai_imports: number };
const usageQuery = { queryKey: ["usage"], queryFn: () => api<Usage>("/usage") };

/** Imports gratuits restants. Le serveur contrôle aussi la limite : ici, on évite un envoi inutile. */
export function useImportQuota() {
  const qc = useQueryClient();
  const { isSubscribed, statusLoading } = useSubscription();
  const { data: usage } = useQuery(usageQuery);

  return {
    statusLoading,
    /** null tant que le nombre est inconnu, ou si l'utilisateur est abonné. */
    remaining: isSubscribed || statusLoading || !usage ? null : Math.max(0, FREE_AI_IMPORTS - usage.ai_imports),
    /** Peut-on lancer un import ? Échoue si le réseau ne répond pas. */
    canImport: async () => {
      if (isSubscribed) return true;
      const current: Usage = usage ?? (await qc.fetchQuery<Usage>(usageQuery));
      return current.ai_imports < FREE_AI_IMPORTS;
    },
  };
}
