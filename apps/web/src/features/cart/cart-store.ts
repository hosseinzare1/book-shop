'use client';

import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Limits of POST /orders (docs/api/openapi/order.yaml). */
export const MAX_QUANTITY = 10;
export const MAX_BOOKS = 20;

/** Only ids and quantities. Titles, prices and stock always come fresh from the API. */
export type CartItem = { bookId: string; quantity: number };

type CartState = {
  items: CartItem[];
  /** A quantity of 0 removes the book. */
  setQuantity: (bookId: string, quantity: number) => void;
  clear: () => void;
};

const STORAGE_KEY = 'bookshop-cart';

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      setQuantity: (bookId, quantity) =>
        set(({ items }) => {
          if (quantity <= 0) return { items: items.filter((item) => item.bookId !== bookId) };
          const next = { bookId, quantity: Math.min(quantity, MAX_QUANTITY) };
          return items.some((item) => item.bookId === bookId)
            ? { items: items.map((item) => (item.bookId === bookId ? next : item)) }
            : { items: [...items, next].slice(0, MAX_BOOKS) };
        }),
      clear: () => set({ items: [] }),
    }),
    // On the server `window` does not exist, so nothing is saved there.
    { name: STORAGE_KEY, version: 1, storage: createJSONStorage(() => window.localStorage) },
  ),
);

if (typeof window !== 'undefined') {
  // Another tab changed the cart.
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) void useCart.persist.rehydrate();
  });
}

const never = () => () => {};

/** The cart, or null during the first render, when the browser's storage has not been read yet. */
export function useCartItems(): CartItem[] | null {
  const items = useCart((state) => state.items);
  const isBrowser = useSyncExternalStore(never, () => true, () => false);
  return isBrowser ? items : null;
}
