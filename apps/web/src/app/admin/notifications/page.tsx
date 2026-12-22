import type { Metadata } from 'next';
import { PlaceholderSection } from '@/components/admin/placeholder-section';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.common.nav.notifications };

/** Placeholder: built in Phase 8c. */
export default function AdminNotificationsPage() {
  return <PlaceholderSection title={fa.common.nav.notifications} />;
}
