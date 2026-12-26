'use client';

import { ErrorState, LoadingState } from '@/components/shared/states';
import { AddressList } from '@/features/addresses/address-list';
import { PasswordForm } from './password-form';
import { ProfileForm } from './profile-form';
import { useMe } from './queries';

export function Profile() {
  const { data: user, error, refetch } = useMe();

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!user) return <LoadingState />;

  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <div className="space-y-6">
        <ProfileForm user={user} />
        <PasswordForm email={user.email} />
      </div>
      <AddressList />
    </div>
  );
}
