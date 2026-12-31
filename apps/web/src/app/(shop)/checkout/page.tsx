import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Checkout } from '@/features/checkout/checkout';
import { fa } from '@/messages/fa';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.shop.checkout.title };

export default async function CheckoutPage() {
  const session = await getSession(); // proxy.ts already sent signed-out visitors to the login page
  if (!session) redirect('/login?next=/checkout');
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold md:text-4xl">{fa.shop.checkout.title}</h1>
      <Checkout userName={session.name} />
    </>
  );
}
