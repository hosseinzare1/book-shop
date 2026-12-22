import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { changeUserRole, listUsers, type ListUsersParams } from '@/lib/api/users';
import type { UserRole } from '@/lib/api/types';

/** Every query of this section starts with this key, so one call can refresh them all. */
const usersKey = ['admin-users'];

export function useUsers(params: ListUsersParams) {
  return useQuery({
    queryKey: [...usersKey, params],
    queryFn: () => listUsers(params),
    // Keep the old rows on screen while the next page loads.
    placeholderData: keepPreviousData,
  });
}

export function useChangeUserRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) => changeUserRole(userId, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
}
