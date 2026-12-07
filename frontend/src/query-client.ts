// One QueryClient for the whole app; the provider in app/_layout.tsx uses
// this instance. Import it for cache calls outside components, for example
// queryClient.invalidateQueries or setQueryData in websocket or push
// handlers; inside components useQueryClient() returns this same instance.
import { QueryClient } from "@tanstack/react-query";

import { AuthError } from "@/src/api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Never retry auth failures: the gate sends the user to login instead.
      retry: (count, error) => !(error instanceof AuthError) && count < 2,
    },
  },
});
