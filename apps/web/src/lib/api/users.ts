import { unwrap, userApi } from './client';
import type { Page, User, UserRole } from './types';

export type ListUsersParams = { q?: string; role?: UserRole; page?: number; limit?: number };

/** GET /admin/users */
export function listUsers(params: ListUsersParams): Promise<Page<User>> {
  return unwrap(userApi.GET('/admin/users', { params: { query: params } }));
}

/** PATCH /admin/users/:userId/role */
export function changeUserRole(userId: string, role: UserRole): Promise<User> {
  return unwrap(userApi.PATCH('/admin/users/{userId}/role', { params: { path: { userId } }, body: { role } }));
}
