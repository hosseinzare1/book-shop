import { writeTestKeys } from '../../test/helpers/keys';
import { loadConfig } from './config';

describe('loadConfig', () => {
  let base: NodeJS.ProcessEnv;
  beforeAll(async () => {
    const keys = await writeTestKeys();
    base = {
      USER_DB_URL: 'postgresql://u:p@localhost:5432/user_db',
      RABBITMQ_URL: 'amqp://u:p@localhost:5672',
      JWT_PRIVATE_KEY_FILE: keys.privateFile,
      JWT_PUBLIC_KEY_FILE: keys.publicFile,
    };
  });

  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({ port: 4001, logLevel: 'info', swaggerEnabled: true, admin: null });
    expect(c.jwt).toMatchObject({ issuer: 'bookshop-user-service', audience: 'bookshop', accessTtlSeconds: 900, refreshTtlDays: 7 });
    expect(c.jwt.privateKeyPem).toContain('PRIVATE KEY');
  });

  it('reads the admin seed and lower-cases its email', () => {
    const c = loadConfig({ ...base, ADMIN_EMAIL: 'Admin@Shop.IR', ADMIN_PASSWORD: 'long-enough', SWAGGER_ENABLED: 'false' });
    expect(c.admin).toEqual({ email: 'admin@shop.ir', password: 'long-enough', fullName: 'BookShop Admin' });
    expect(c.swaggerEnabled).toBe(false);
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadConfig({ ...base, USER_DB_URL: 'mysql://x', PORT: 'abc' })).toThrow(/USER_DB_URL[\s\S]*PORT|PORT[\s\S]*USER_DB_URL/);
  });

  it('explains a missing key file', () => {
    expect(() => loadConfig({ ...base, JWT_PRIVATE_KEY_FILE: '/nope.pem' })).toThrow(/gen-jwt-keys/);
  });
});
