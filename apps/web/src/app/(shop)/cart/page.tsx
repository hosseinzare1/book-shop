import type { Metadata } from 'next';
import { CartView } from '@/features/cart/cart-view';
import { BookShelf } from '@/features/catalog/book-shelf';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.shop.cart.title };

export default function CartPage() {
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold md:text-4xl">{fa.shop.cart.title}</h1>
      <div className="min-h-[60dvh] md:min-h-80">
        <CartView />
      </div>
      <div className="pt-6">
        <BookShelf title={fa.shop.cart.more} params={{ sort: 'price_asc', inStock: true }} allHref="/books" />
      </div>
    </>
  );
}
