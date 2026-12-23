import type { Metadata } from 'next';
import { CartView } from '@/features/cart/cart-view';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.shop.cart.title };

export default function CartPage() {
  return (
    <>
      <h1 className="text-xl font-bold">{fa.shop.cart.title}</h1>
      <CartView />
    </>
  );
}
