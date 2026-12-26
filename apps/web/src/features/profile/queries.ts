import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { changePassword, getMe, updateMe } from '@/lib/api/users';
import { login, logout } from '@/features/auth/auth-api';

const meKey = ['me'];

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: getMe });
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateMe,
    onSuccess: (user) => queryClient.setQueryData(meKey, user),
  });
}

/** User Service ends every session when the password changes. Logging in again keeps this browser signed in. */
export function useChangePassword(email: string) {
  return useMutation({
    mutationFn: async (input: { currentPassword: string; newPassword: string }) => {
      await changePassword(input);
      try {
        await login({ email, password: input.newPassword });
      } catch {
        // The password has changed, so the login page is the way on. It sends signed-in visitors
        // straight back, so the old session must go first.
        await logout().catch(() => undefined);
        window.location.assign('/login?next=/profile');
      }
    },
  });
}
