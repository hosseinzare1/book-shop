'use client';

import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Keeps a list's search, filters, sort and page in the URL, so a refresh or a shared link
 * shows the same list. An empty value is removed from the URL. Changing anything except
 * the page goes back to page 1.
 */
export function useListParams() {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  function setParams(changes: Record<string, string | number>) {
    // Read the address bar, not `searchParams`: a delayed search may call an old copy of this function.
    const next = new URLSearchParams(window.location.search);
    if (!('page' in changes)) next.delete('page');
    for (const [name, value] of Object.entries(changes)) {
      if (value === '' || (name === 'page' && value === 1)) next.delete(name);
      else next.set(name, String(value));
    }
    const query = next.toString();
    // Next.js updates useSearchParams() after this, without asking the server for the page again.
    window.history.pushState(null, '', query ? `${pathname}?${query}` : pathname);
  }

  const page = Number(searchParams.get('page'));
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    get: (name: string) => searchParams.get(name) ?? '',
    setParams,
  };
}
