import { writeTestKeys } from '../../test/helpers/keys';
import { loadConfig } from './config';

describe('loadConfig', () => {
  let base: NodeJS.ProcessEnv;
  beforeAll(async () => {
    const keys = await writeTestKeys();
    base = {
      ORDER_DB_URL: 'postgresql://u:p@localhost:5432/order_db',
      RABBITMQ_URL: 'amqp://u:p@localhost:5672',
      JWT_PUBLIC_KEY_FILE: keys.publicFile,
    };
  });

  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({ port: 4003, logLevel: 'info', swaggerEnabled: true });
    expect(c.jwt).toMatchObject({ issuer: 'bookshop-user-service', audience: 'bookshop' });
    expect(c.jwt.publicKeyPem).toContain('PUBLIC KEY');
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadConfig({ ...base, ORDER_DB_URL: 'mysql://x', PORT: 'abc' })).toThrow(/ORDER_DB_URL[\s\S]*PORT|PORT[\s\S]*ORDER_DB_URL/);
  });

  it('explains a missing key file', () => {
    expect(() => loadConfig({ ...base, JWT_PUBLIC_KEY_FILE: '/nope.pem' })).toThrow(/gen-jwt-keys/);
  });
});
