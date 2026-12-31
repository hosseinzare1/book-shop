import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { MyOrder } from '@/features/account-orders/my-order';
import { fa } from '@/messages/fa';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.account.order.title };

/** The emails and SMS of Notification Service link to this address. Do not change it. */
export default async function MyOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const session = await getSession(); // proxy.ts already sent signed-out visitors to the login page
  if (!session) redirect(`/login?next=${encodeURIComponent(`/orders/${orderId}`)}`);
  return <MyOrder orderId={orderId} userId={session.userId} />;
}
