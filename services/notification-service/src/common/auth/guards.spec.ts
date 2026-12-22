import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SignJWT, importPKCS8 } from 'jose';
import { writeTestKeys } from '../../../test/helpers/keys';
import { AppConfig } from '../../config/config';
import { ProblemException } from '../problem/problem';
import { AuthenticatedRequest, IS_PUBLIC, ROLES_KEY } from './auth.decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtVerifier } from './jwt-verifier.service';
import { RolesGuard } from './roles.guard';

const jwtConfig = { issuer: 'bookshop-user-service', audience: 'bookshop' };

function context(req: Partial<AuthenticatedRequest>, meta: Record<string, unknown> = {}) {
  const handler = () => undefined;
  for (const [k, v] of Object.entries(meta)) Reflect.defineMetadata(k, v, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard + JwtVerifier', () => {
  let verifier: JwtVerifier;
  let guard: JwtAuthGuard;
  let sign: (claims: Record<string, unknown>, opts?: { iss?: string; exp?: string; sub?: string }) => Promise<string>;

  beforeAll(async () => {
    const keys = await writeTestKeys();
    const config = { jwt: { ...jwtConfig, publicKeyPem: keys.publicPem } } as AppConfig;
    verifier = new JwtVerifier(config);
    await verifier.onModuleInit();
    guard = new JwtAuthGuard(new Reflector(), verifier);
    const key = await importPKCS8(keys.privatePem, 'RS256');
    sign = (claims, opts = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer(opts.iss ?? jwtConfig.issuer)
        .setAudience(jwtConfig.audience)
        .setSubject(opts.sub ?? 'u-1')
        .setExpirationTime(opts.exp ?? '5m')
        .sign(key);
  });

  const claims = { email: 'sara@example.com', name: 'Sara', role: 'customer' };

  it('accepts a valid token and sets req.user', async () => {
    const req: Partial<AuthenticatedRequest> = { headers: { authorization: `Bearer ${await sign(claims)}` } };
    await expect(guard.canActivate(context(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u-1', email: 'sara@example.com', name: 'Sara', role: 'customer' });
  });

  it('lets @Public() routes through without a token', async () => {
    await expect(guard.canActivate(context({ headers: {} }, { [IS_PUBLIC]: true }))).resolves.toBe(true);
  });

  it.each([
    ['no header', undefined],
    ['wrong scheme', 'Basic abc'],
    ['garbage', 'Bearer not-a-jwt'],
  ])('rejects %s with 401', async (_name, authorization) => {
    await expect(guard.canActivate(context({ headers: { authorization } }))).rejects.toMatchObject({ slug: 'unauthorized' });
  });

  it('rejects wrong issuer, expired tokens and unknown roles', async () => {
    expect(await verifier.verify(await sign(claims, { iss: 'evil' }))).toBeNull();
    expect(await verifier.verify(await sign(claims, { exp: '-1m' }))).toBeNull();
    expect(await verifier.verify(await sign({ ...claims, role: 'root' }))).toBeNull();
    expect(await verifier.verify(await sign({ role: 'customer' }))).toBeNull();
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const user = (role: 'customer' | 'admin') => ({ user: { id: 'u', email: 'e', name: 'n', role } });

  it('allows routes without @Roles', () => {
    expect(guard.canActivate(context(user('customer')))).toBe(true);
  });

  it('allows a matching role and forbids others with 403', () => {
    expect(guard.canActivate(context(user('admin'), { [ROLES_KEY]: ['admin'] }))).toBe(true);
    expect(() => guard.canActivate(context(user('customer'), { [ROLES_KEY]: ['admin'] }))).toThrow(ProblemException);
    try {
      guard.canActivate(context(user('customer'), { [ROLES_KEY]: ['admin'] }));
    } catch (e) {
      expect((e as ProblemException).getStatus()).toBe(403);
    }
  });
});
