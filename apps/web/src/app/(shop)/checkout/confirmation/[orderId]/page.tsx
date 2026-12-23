import type { Metadata } from 'next';
import { Confirmation } from '@/features/checkout/confirmation';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.shop.confirmation.otherTitle };

export default async function ConfirmationPage({ params }: { params: Promise<{ orderId: string }> }) {
  return <Confirmation orderId={(await params).orderId} />;
}
