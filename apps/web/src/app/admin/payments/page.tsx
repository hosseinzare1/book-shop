import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { SimulatorPanel } from '@/features/admin-payments/simulator-panel';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminPayments.title };

export default async function AdminPaymentsPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminPayments.title} description={fa.adminPayments.description} />
      <SimulatorPanel />
    </>
  );
}
