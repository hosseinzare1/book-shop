/**
 * Integration test: the real app (all modules, guards, filter, pipes) against a real
 * PostgreSQL 18 started by Testcontainers, with migrations applied by Prisma.
 * RabbitMQ is deliberately NOT running: registration must still succeed (ROADMAP Phase 2).
 */
import { execFileSync } from 'node:child_process';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { TokenCleanupJob } from '../src/auth/token-cleanup.job';
import { PrismaService } from '../src/prisma/prisma.service';
import { writeTestKeys } from './helpers/keys';

// Pulling and starting PostgreSQL can take a while on a fresh CI runner.
// (Jest ignores `testTimeout` inside a `projects` entry, so it is set here.)
jest.setTimeout(180_000);

const ADMIN = { email: 'admin@bookshop.test', password: 'admin-password-123' };
const PASSWORD = 'correct-horse-battery';

describe('user-service (integration)', () => {
  let pg: StartedPostgreSqlContainer;
  let app: NestExpressApplication;
  let http: App;
  let prisma: PrismaService;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgres:18.7-alpine')
      .withDatabase('user_db')
      .withUsername('user_svc')
      .withPassword('test-pw')
      .start();
    const dbUrl = pg.getConnectionUri();
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      env: { ...process.env, USER_DB_URL: dbUrl },
      stdio: 'pipe',
    });

    const keys = await writeTestKeys();
    Object.assign(process.env, {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      USER_DB_URL: dbUrl,
      RABBITMQ_URL: 'amqp://guest:guest@127.0.0.1:1', // nothing listens here
      JWT_PRIVATE_KEY_FILE: keys.privateFile,
      JWT_PUBLIC_KEY_FILE: keys.publicFile,
      ADMIN_EMAIL: ADMIN.email,
      ADMIN_PASSWORD: ADMIN.password,
      LOGIN_RATE_LIMIT: '5',
    });

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    http = app.getHttpServer();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  let seq = 0;
  async function register(overrides: Record<string, unknown> = {}) {
    const email = `user${++seq}@example.com`;
    const res = await request(http)
      .post('/auth/register')
      .send({ email, password: PASSWORD, fullName: 'Sara Ahmadi', phone: '+989121234567', ...overrides })
      .expect(201);
    return { email, ...res.body } as { email: string; accessToken: string; refreshToken: string; user: { id: string } };
  }
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  async function login(email: string, password: string) {
    return (await request(http).post('/auth/login').send({ email, password }).expect(200)).body as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: string };
    };
  }

  describe('ops', () => {
    it('live and ready (postgres up, broker down is reported but not fatal)', async () => {
      await request(http).get('/health/live').expect(200, { status: 'ok' });
      await request(http).get('/health/ready').expect(200, { status: 'ok', checks: { postgres: 'up', rabbitmq: 'down' } });
    });

    it('echoes X-Request-ID, or creates one', async () => {
      const mine = await request(http).get('/health/live').set('X-Request-ID', 'abc-123');
      expect(mine.headers['x-request-id']).toBe('abc-123');
      const created = await request(http).get('/health/live');
      expect(created.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('exposes Prometheus metrics with route templates', async () => {
      await request(http).delete('/users/me/addresses/not-a-uuid');
      await request(http).get('/no-such-route');
      const res = await request(http).get('/metrics').expect(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('http_requests_total');
      expect(res.text).toMatch(/route="\/users\/me\/addresses\/:addressId",status="401"/);
      expect(res.text).toMatch(/route="unmatched",status="404"/);
      expect(res.text).toContain('nodejs_eventloop_lag_seconds');
    });

    it('returns problem+json for unknown routes', async () => {
      const res = await request(http).get('/nope').expect(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body).toMatchObject({ type: 'https://bookshop.example/problems/not-found', instance: '/nope' });
    });
  });

  describe('auth', () => {
    it('register -> login -> refresh (rotation) -> me -> logout', async () => {
      const reg = await register();
      expect(reg.user).toMatchObject({ email: reg.email, fullName: 'Sara Ahmadi', phone: '+989121234567', role: 'customer' });
      expect(reg).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
      expect(reg.refreshToken.length).toBeGreaterThanOrEqual(32);

      const claims = JSON.parse(Buffer.from(reg.accessToken.split('.')[1], 'base64url').toString());
      expect(claims).toMatchObject({ iss: 'bookshop-user-service', aud: 'bookshop', sub: reg.user.id, email: reg.email, name: 'Sara Ahmadi', role: 'customer' });
      expect(claims.exp - claims.iat).toBe(900);

      const logged = await login(reg.email.toUpperCase(), PASSWORD);
      const refreshed = await request(http).post('/auth/refresh').send({ refreshToken: logged.refreshToken }).expect(200);
      expect(refreshed.body.refreshToken).not.toBe(logged.refreshToken);
      await request(http)
        .post('/auth/refresh')
        .send({ refreshToken: logged.refreshToken })
        .expect(401)
        .expect((r) => expect(r.body.type).toMatch(/invalid-refresh-token$/));

      await request(http).get('/users/me').set(bearer(refreshed.body.accessToken)).expect(200).expect((r) => expect(r.body.id).toBe(reg.user.id));

      await request(http).post('/auth/logout').set(bearer(refreshed.body.accessToken)).send({ refreshToken: refreshed.body.refreshToken }).expect(204);
      await request(http).post('/auth/logout').set(bearer(refreshed.body.accessToken)).send({ refreshToken: refreshed.body.refreshToken }).expect(204);
      await request(http).post('/auth/refresh').send({ refreshToken: refreshed.body.refreshToken }).expect(401);
    });

    it('stores the email case-insensitively unique and the password as argon2id', async () => {
      const reg = await register();
      const res = await request(http).post('/auth/register').send({ email: reg.email.toUpperCase(), password: PASSWORD, fullName: 'Other' }).expect(409);
      expect(res.body.type).toMatch(/email-taken$/);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: reg.user.id } });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('registers without a phone (phone: null)', async () => {
      const reg = await register({ phone: undefined });
      expect(reg.user).toMatchObject({ phone: null });
    });

    it('returns the same 401 for unknown email and wrong password', async () => {
      const reg = await register();
      const a = await request(http).post('/auth/login').send({ email: reg.email, password: 'wrong-password' }).expect(401);
      const b = await request(http).post('/auth/login').send({ email: 'nobody@example.com', password: 'wrong-password' }).expect(401);
      expect(a.body.type).toBe(b.body.type);
      expect(a.body.detail).toBe(b.body.detail);
    });

    it('rejects invalid and malformed bodies', async () => {
      const bad = await request(http).post('/auth/register').send({ email: 'x', password: 'short', fullName: 'S' }).expect(422);
      expect(bad.body.errors.map((e: { field: string; code: string }) => `${e.field}:${e.code}`)).toEqual([
        'email:invalid_format',
        'password:too_short',
        'fullName:too_short',
      ]);
      const malformed = await request(http).post('/auth/login').set('Content-Type', 'application/json').send('{oops').expect(400);
      expect(malformed.body).toMatchObject({ type: expect.stringMatching(/malformed-request$/), requestId: expect.any(String) });
    });

    it('rate-limits login per IP + email with 429 and Retry-After', async () => {
      const body = { email: 'brute@example.com', password: 'guess-guess' };
      for (let i = 0; i < 5; i++) await request(http).post('/auth/login').send(body).expect(401);
      const res = await request(http).post('/auth/login').send(body).expect(429);
      expect(res.body.type).toMatch(/rate-limited$/);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      // Another email from the same IP is not blocked.
      await request(http).post('/auth/login').send({ ...body, email: 'other@example.com' }).expect(401);
    });

    it('rejects tokens after the user is gone', async () => {
      const reg = await register();
      await prisma.user.delete({ where: { id: reg.user.id } });
      await request(http).get('/users/me').set(bearer(reg.accessToken)).expect(401);
    });

    it('cleans up expired refresh tokens', async () => {
      const reg = await register();
      await prisma.refreshToken.updateMany({ where: { userId: reg.user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await app.get(TokenCleanupJob).run()).toBeGreaterThanOrEqual(1);
      expect(await prisma.refreshToken.count({ where: { userId: reg.user.id } })).toBe(0);
    });
  });

  describe('profile', () => {
    it('updates name and removes the phone; email cannot change', async () => {
      const reg = await register();
      const res = await request(http)
        .patch('/users/me')
        .set(bearer(reg.accessToken))
        .send({ fullName: 'Sara A.', phone: null, email: 'hacker@example.com' })
        .expect(200);
      expect(res.body).toMatchObject({ fullName: 'Sara A.', phone: null, email: reg.email });
      await request(http).patch('/users/me').set(bearer(reg.accessToken)).send({}).expect(422);
      await request(http).patch('/users/me').set(bearer(reg.accessToken)).send({ phone: '0912' }).expect(422);
    });

    it('changes the password and logs out other devices', async () => {
      const reg = await register();
      const wrong = await request(http)
        .put('/users/me/password')
        .set(bearer(reg.accessToken))
        .send({ currentPassword: 'nope-nope', newPassword: 'brand-new-password' })
        .expect(422);
      expect(wrong.body.errors).toEqual([{ field: 'currentPassword', code: 'incorrect', message: expect.any(String) }]);

      await request(http)
        .put('/users/me/password')
        .set(bearer(reg.accessToken))
        .send({ currentPassword: PASSWORD, newPassword: 'brand-new-password' })
        .expect(204);
      await request(http).post('/auth/refresh').send({ refreshToken: reg.refreshToken }).expect(401);
      await request(http).post('/auth/login').send({ email: reg.email, password: PASSWORD }).expect(401);
      await login(reg.email, 'brand-new-password');
    });
  });

  describe('addresses', () => {
    const address = (n: number, extra: Record<string, unknown> = {}) => ({
      recipientName: 'Sara Ahmadi',
      phone: '+989121234567',
      province: 'Tehran',
      city: `City ${n}`,
      line1: `No. ${n}, Azadi St.`,
      postalCode: '1458889694',
      ...extra,
    });

    it('keeps exactly one default and enforces the rules', async () => {
      const { accessToken: t } = await register();
      const a1 = (await request(http).post('/users/me/addresses').set(bearer(t)).send(address(1)).expect(201)).body;
      expect(a1).toMatchObject({ isDefault: true, country: 'IR', line2: null });
      const a2 = (await request(http).post('/users/me/addresses').set(bearer(t)).send(address(2, { isDefault: true, line2: 'Unit 4' })).expect(201)).body;
      const a3 = (await request(http).post('/users/me/addresses').set(bearer(t)).send(address(3)).expect(201)).body;
      expect(a3.isDefault).toBe(false);

      let list = (await request(http).get('/users/me/addresses').set(bearer(t)).expect(200)).body.items;
      expect(list.map((a: { id: string }) => a.id)).toEqual([a2.id, a3.id, a1.id]); // default first, then newest

      await request(http).patch(`/users/me/addresses/${a1.id}`).set(bearer(t)).send({ isDefault: true, city: 'Shiraz' }).expect(200);
      list = (await request(http).get('/users/me/addresses').set(bearer(t))).body.items;
      expect(list.filter((a: { isDefault: boolean }) => a.isDefault).map((a: { id: string }) => a.id)).toEqual([a1.id]);
      expect(list[0].city).toBe('Shiraz');

      const unset = await request(http).patch(`/users/me/addresses/${a1.id}`).set(bearer(t)).send({ isDefault: false }).expect(422);
      expect(unset.body.errors[0]).toMatchObject({ field: 'isDefault', code: 'invalid_value' });

      await request(http).delete(`/users/me/addresses/${a1.id}`).set(bearer(t)).expect(204);
      list = (await request(http).get('/users/me/addresses').set(bearer(t))).body.items;
      expect(list[0]).toMatchObject({ id: a3.id, isDefault: true }); // newest remaining becomes default
    });

    it('allows at most 10 addresses', async () => {
      const { accessToken: t } = await register();
      for (let i = 0; i < 10; i++) await request(http).post('/users/me/addresses').set(bearer(t)).send(address(i)).expect(201);
      const res = await request(http).post('/users/me/addresses').set(bearer(t)).send(address(11)).expect(422);
      expect(res.body.errors[0]).toMatchObject({ field: 'addresses', code: 'too_long' });
    });

    it("hides other users' addresses and validates ids", async () => {
      const owner = await register();
      const other = await register();
      const a = (await request(http).post('/users/me/addresses').set(bearer(owner.accessToken)).send(address(1)).expect(201)).body;
      await request(http).patch(`/users/me/addresses/${a.id}`).set(bearer(other.accessToken)).send({ city: 'Hack' }).expect(404);
      await request(http).delete(`/users/me/addresses/${a.id}`).set(bearer(other.accessToken)).expect(404);
      await request(http).delete('/users/me/addresses/not-a-uuid').set(bearer(owner.accessToken)).expect(422);
      await request(http).patch(`/users/me/addresses/${a.id}`).set(bearer(owner.accessToken)).send({}).expect(422);
    });
  });

  describe('admin', () => {
    it('is seeded from env and is the only one allowed in', async () => {
      const customer = await register();
      await request(http).get('/admin/users').set(bearer(customer.accessToken)).expect(403);
      await request(http).get('/admin/users').expect(401);

      const admin = await login(ADMIN.email, ADMIN.password);
      expect(admin.user.role).toBe('admin');

      const page = (await request(http).get('/admin/users?limit=2&page=1').set(bearer(admin.accessToken)).expect(200)).body;
      expect(page).toMatchObject({ page: 1, limit: 2, total: expect.any(Number) });
      expect(page.items).toHaveLength(2);
      expect(page.total).toBeGreaterThan(2);

      const search = (await request(http).get(`/admin/users?q=${customer.email.toUpperCase()}`).set(bearer(admin.accessToken)).expect(200)).body;
      expect(search.items.map((u: { id: string }) => u.id)).toEqual([customer.user.id]);
      const admins = (await request(http).get('/admin/users?role=admin').set(bearer(admin.accessToken)).expect(200)).body;
      expect(admins.items.every((u: { role: string }) => u.role === 'admin')).toBe(true);
      await request(http).get('/admin/users?limit=101').set(bearer(admin.accessToken)).expect(422);
    });

    it('promotes and demotes, but never self', async () => {
      const admin = await login(ADMIN.email, ADMIN.password);
      const customer = await register();
      const promoted = await request(http)
        .patch(`/admin/users/${customer.user.id}/role`)
        .set(bearer(admin.accessToken))
        .send({ role: 'admin' })
        .expect(200);
      expect(promoted.body.role).toBe('admin');
      // The new role is in the next token.
      const pair = (await request(http).post('/auth/refresh').send({ refreshToken: customer.refreshToken }).expect(200)).body;
      await request(http).get('/admin/users').set(bearer(pair.accessToken)).expect(200);

      const self = await request(http).patch(`/admin/users/${admin.user.id}/role`).set(bearer(admin.accessToken)).send({ role: 'customer' }).expect(409);
      expect(self.body.type).toMatch(/cannot-change-own-role$/);
      await request(http)
        .patch('/admin/users/01a27637-0000-7000-8000-000000000000/role')
        .set(bearer(admin.accessToken))
        .send({ role: 'customer' })
        .expect(404);
      await request(http).patch(`/admin/users/${customer.user.id}/role`).set(bearer(admin.accessToken)).send({ role: 'root' }).expect(422);
    });
  });

  describe('database rules (defence in depth)', () => {
    it('rejects a second default address and bad formats at the DB level', async () => {
      const reg = await register();
      const base = { userId: reg.user.id, recipientName: 'X', phone: '+989121234567', province: 'P', city: 'C', line1: 'L1', postalCode: '1234567890' };
      await prisma.address.create({ data: { ...base, isDefault: true } });
      await expect(prisma.address.create({ data: { ...base, isDefault: true } })).rejects.toThrow();
      await expect(prisma.address.create({ data: { ...base, postalCode: '12345' } })).rejects.toThrow();
      await expect(prisma.user.update({ where: { id: reg.user.id }, data: { role: 'root' } })).rejects.toThrow();
    });
  });
});
