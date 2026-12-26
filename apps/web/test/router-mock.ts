/** A small stand-in for the Next.js router: it reads the address bar, like the real one. */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const pushState = window.history.pushState.bind(window.history);
window.history.pushState = (...args) => {
  pushState(...args);
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePathname = () => window.location.pathname;
export const useSearchParams = () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search));
export const useRouter = () => ({ push: () => undefined });
