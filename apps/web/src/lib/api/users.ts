import { unwrap, userApi } from './client';
import type { components } from './generated/user';
import type {
  Address,
  AddressInput,
  AddressPatch,
  ChangePasswordInput,
  Page,
  UpdateProfileInput,
  User,
  UserRole,
} from './types';

export type ListUsersParams = { q?: string; role?: UserRole; page?: number; limit?: number };

/** GET /admin/users */
export function listUsers(params: ListUsersParams): Promise<Page<User>> {
  return unwrap(userApi.GET('/admin/users', { params: { query: params } }));
}

/** PATCH /admin/users/:userId/role */
export function changeUserRole(userId: string, role: UserRole): Promise<User> {
  return unwrap(userApi.PATCH('/admin/users/{userId}/role', { params: { path: { userId } }, body: { role } }));
}

/** GET /users/me */
export function getMe(): Promise<User> {
  return unwrap(userApi.GET('/users/me'));
}

/** PATCH /users/me (`phone: null` removes the phone; the email cannot change) */
export function updateMe(input: UpdateProfileInput): Promise<User> {
  return unwrap(userApi.PATCH('/users/me', { body: input }));
}

/** PUT /users/me/password. Ends every session, so log in again afterwards. */
export async function changePassword(input: ChangePasswordInput): Promise<void> {
  await unwrap(userApi.PUT('/users/me/password', { body: input }));
}

/** GET /users/me/addresses (at most 10, the default first) */
export async function listMyAddresses(): Promise<Address[]> {
  return (await unwrap(userApi.GET('/users/me/addresses'))).items;
}

/** POST /users/me/addresses */
export function createMyAddress(input: AddressInput): Promise<Address> {
  // The generated type requires `country` and `isDefault`, but the API has defaults.
  const body = input as components['schemas']['AddressInput'];
  return unwrap(userApi.POST('/users/me/addresses', { body }));
}

/** PATCH /users/me/addresses/:addressId */
export function updateMyAddress(addressId: string, body: AddressPatch): Promise<Address> {
  return unwrap(userApi.PATCH('/users/me/addresses/{addressId}', { params: { path: { addressId } }, body }));
}

/** DELETE /users/me/addresses/:addressId */
export async function deleteMyAddress(addressId: string): Promise<void> {
  await unwrap(userApi.DELETE('/users/me/addresses/{addressId}', { params: { path: { addressId } } }));
}
