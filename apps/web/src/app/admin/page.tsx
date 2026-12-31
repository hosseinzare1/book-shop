import type { Metadata } from 'next';
import { Dashboard } from '@/features/admin-dashboard/dashboard';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminDashboard.title };

export default async function AdminPage() {
  await requireAdmin();
  return <Dashboard />;
}
