import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { Profile } from '@/features/profile/profile';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.account.profile.title };

export default function ProfilePage() {
  return (
    <>
      <PageHeader title={fa.account.profile.title} />
      <Profile />
    </>
  );
}
