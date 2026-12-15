import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Problems } from '../problem/problem';
import { AuthenticatedRequest, IS_PUBLIC } from './auth.decorators';
import { JwtVerifier } from './jwt-verifier.service';

/**
 * Global guard: secure by default. Reads `Authorization: Bearer <jwt>`, verifies it locally
 * and puts the caller on `req.user`. Routes marked @Public() skip it.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: JwtVerifier,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw Problems.unauthorized('Access token is missing.');

    const user = await this.verifier.verify(token);
    if (!user) throw Problems.unauthorized('Access token is invalid or expired.');
    req.user = user;
    return true;
  }
}
