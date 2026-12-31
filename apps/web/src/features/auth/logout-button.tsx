'use client';

import { useMutation } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { logout } from './auth-api';

export function useLogout() {
  return useMutation({
    mutationFn: logout,
    onSuccess: () => window.location.assign('/login'),
    onError: (error) => toast.error(getErrorMessage(error)),
  });
}

export function LogoutButton() {
  const mutation = useLogout();
  return (
    <Button variant="ghost" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
      <LogOut aria-hidden />
      {fa.common.actions.logout}
    </Button>
  );
}
