import { writeTestKeys } from '../../test/helpers/keys';
import { loadConfig } from './config';

describe('loadConfig', () => {
  let base: NodeJS.ProcessEnv;
  beforeAll(async () => {
    const keys = await writeTestKeys();
    base = {
      PRODUCT_DB_URL: 'mongodb://u:p@localhost:27017/product_db?authSource=product_db',
      REDIS_URL: 'redis://:pw@localhost:6379',
      JWT_PUBLIC_KEY_FILE: keys.publicFile,
    };
  });

  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({ port: 4002, grpc: { port: 5002 }, logLevel: 'info', swaggerEnabled: true });
    expect(c.cache).toEqual({ bookTtlSeconds: 300, listTtlSeconds: 30, listMaxPage: 3 });
    expect(c.reservations).toEqual({ ttlSeconds: 300, sweepIntervalSeconds: 60 });
    expect(c.redis.timeoutMs).toBe(100);
    expect(c.grpc.protoDir).toMatch(/proto$/);
    expect(c.jwt.publicKeyPem).toContain('PUBLIC KEY');
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadConfig({ ...base, PRODUCT_DB_URL: 'postgresql://x', REDIS_URL: 'http://x' })).toThrow(
      /PRODUCT_DB_URL[\s\S]*REDIS_URL/,
    );
  });

  it('explains a missing key file', () => {
    expect(() => loadConfig({ ...base, JWT_PUBLIC_KEY_FILE: '/nope.pem' })).toThrow(/gen-jwt-keys/);
  });
});
