import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { MyNotificationsList } from '@/features/notifications/my-notifications-list';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.account.notifications.title };

export default function MyNotificationsPage() {
  return (
    <>
      <PageHeader title={fa.account.notifications.title} description={fa.account.notifications.description} />
      <MyNotificationsList />
    </>
  );
}
