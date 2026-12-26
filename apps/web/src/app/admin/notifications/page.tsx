import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { NotificationsList } from '@/features/admin-notifications/notifications-list';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminNotifications.title };

export default async function AdminNotificationsPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminNotifications.title} description={fa.adminNotifications.description} />
      <NotificationsList />
    </>
  );
}
