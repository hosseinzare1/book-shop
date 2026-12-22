'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Direction } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/problem';

/**
 * The session ended (and could not be refreshed): log in, then come back to this page.
 * Checks the slug, not status 401: a wrong password is also 401, but `invalid-credentials`.
 */
function goToLoginIfSignedOut(error: unknown) {
  if (error instanceof ApiError && error.slug === 'unauthorized') {
    const next = window.location.pathname + window.location.search;
    window.location.assign(`/login?next=${encodeURIComponent(next)}`);
  }
}

function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: goToLoginIfSignedOut }),
    mutationCache: new MutationCache({ onError: goToLoginIfSignedOut }),
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        // Only technical failures are worth trying again (CLAUDE.md, Errors).
        retry: (failures, error) =>
          failures < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <Direction.Provider dir="rtl">
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      <Toaster dir="rtl" position="bottom-left" richColors toastOptions={{ style: { fontFamily: 'inherit' } }} />
    </Direction.Provider>
  );
}
