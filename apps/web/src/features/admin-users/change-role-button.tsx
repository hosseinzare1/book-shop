'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { User, UserRole } from '@/lib/api/types';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useChangeUserRole } from './queries';

const t = fa.adminUsers;

export function ChangeRoleButton({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  // Chosen when the dialog opens. If it followed `user.role`, the dialog would offer the
  // opposite change as soon as the list refreshes.
  const [newRole, setNewRole] = useState<UserRole>('admin');
  const changeRole = useChangeUserRole();

  const roleAfterClick = user.role === 'admin' ? 'customer' : 'admin';
  const actionLabel = (role: UserRole) => (role === 'admin' ? t.makeAdmin : t.makeCustomer);

  function openDialog() {
    setNewRole(roleAfterClick);
    setOpen(true);
  }

  function confirm() {
    changeRole.mutate(
      { userId: user.id, role: newRole },
      {
        onSuccess: () => toast.success(t.roleChanged),
        onError: (error) => toast.error(getErrorMessage(error)),
        onSettled: () => setOpen(false),
      },
    );
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog}>
        {actionLabel(roleAfterClick)}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={newRole === 'admin' ? t.confirm.titleAdmin : t.confirm.titleCustomer}
        description={
          <>
            <p>
              <bdi className="text-foreground font-medium">{user.email}</bdi>
            </p>
            <p>{newRole === 'admin' ? t.confirm.descriptionAdmin : t.confirm.descriptionCustomer}</p>
            <p>{t.confirm.delay}</p>
          </>
        }
        confirmLabel={actionLabel(newRole)}
        destructive={newRole === 'customer'}
        isPending={changeRole.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
