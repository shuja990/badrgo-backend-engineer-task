'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiError } from '@/lib/api-client';

/**
 * React Query configuration for the whole app.
 *
 * The client is created inside state rather than at module scope so it is not
 * shared between requests during server rendering.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Balances change whenever an operator moves money, so this data is
            // never treated as fresh — correctness matters more than saving a
            // request on an internal tool.
            staleTime: 0,
            refetchOnWindowFocus: true,
            retry: (failureCount, error) => {
              // Retrying a rejected request just repeats the rejection; only
              // connectivity failures are worth another attempt.
              if (error instanceof ApiError && !error.isNetworkError) {
                return false;
              }
              return failureCount < 2;
            },
          },
          mutations: {
            // Money movements are never retried automatically. The API is
            // idempotent by referenceId, but an automatic retry would hide a
            // real failure from the operator who needs to see it.
            retry: false,
          },
        },
      }),
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
