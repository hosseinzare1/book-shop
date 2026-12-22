import { ExecutionContext, SetMetadata, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

export type Role = 'customer' | 'admin';
export const ROLES: readonly Role[] = ['customer', 'admin'];

/** Who is calling: taken from the verified access token (claims sub, email, name, role). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type AuthenticatedRequest = Request & { user?: AuthUser };

export const IS_PUBLIC = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';

/** Every route needs a valid access token unless it is marked @Public(). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restrict a route or controller to roles, e.g. @Roles('admin'). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Inject the caller into a handler: `me(@CurrentUser() user: AuthUser)`. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.user) throw new Error('CurrentUser used on a route without JwtAuthGuard');
  return req.user;
});
