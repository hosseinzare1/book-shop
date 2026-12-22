'use client';

import { ErrorState } from '@/components/shared/states';

/** Shown when a page crashes. The details stay in the logs. */
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState error={error} onRetry={reset} />;
}
