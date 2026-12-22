import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { UsersList } from '@/features/admin-users/users-list';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminUsers.title };

export default async function AdminUsersPage() {
  const admin = await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminUsers.title} description={fa.adminUsers.description} />
      <UsersList currentUserId={admin.userId} />
    </>
  );
}
