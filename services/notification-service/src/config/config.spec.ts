import { writeTestKeys } from '../../test/helpers/keys';
import { loadConfig } from './config';

describe('loadConfig', () => {
  let base: NodeJS.ProcessEnv;
  beforeAll(async () => {
    const keys = await writeTestKeys();
    base = {
      NOTIFICATION_DB_URL: 'mongodb://u:p@localhost:27017/notification_db?authSource=notification_db',
      RABBITMQ_URL: 'amqp://u:p@localhost:5672',
      SMTP_HOST: 'mailpit',
      EMAIL_FROM: 'no-reply@bookshop.local',
      SHOP_URL: 'http://localhost:3000/',
      JWT_PUBLIC_KEY_FILE: keys.publicFile,
    };
  });

  it('applies defaults', () => {
    const c = loadConfig({ ...base, SMTP_USER: '', SMTP_PASSWORD: '' });
    expect(c).toMatchObject({ port: 4005, retryDelayMs: 30_000, sendLeaseMs: 20_000, shopUrl: 'http://localhost:3000' });
    expect(c.smtp).toEqual({ host: 'mailpit', port: 587, secure: false, auth: undefined, timeoutMs: 5000, from: 'no-reply@bookshop.local' });
  });

  it('switches to a real provider with variables only', () => {
    const c = loadConfig({ ...base, SMTP_HOST: 'smtp.example.com', SMTP_PORT: '465', SMTP_SECURE: 'true', SMTP_USER: 'u', SMTP_PASSWORD: 'p' });
    expect(c.smtp).toMatchObject({ host: 'smtp.example.com', port: 465, secure: true, auth: { user: 'u', pass: 'p' } });
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadConfig({ ...base, NOTIFICATION_DB_URL: 'postgresql://x', RABBITMQ_URL: 'http://x' })).toThrow(
      /NOTIFICATION_DB_URL[\s\S]*RABBITMQ_URL/,
    );
    expect(() => loadConfig({ ...base, SMTP_USER: 'u' })).toThrow(/SMTP_PASSWORD/);
    expect(() => loadConfig({ ...base, SEND_LEASE_MS: '4000' })).toThrow(/SEND_LEASE_MS/);
  });

  it('explains a missing key file', () => {
    expect(() => loadConfig({ ...base, JWT_PUBLIC_KEY_FILE: '/nope.pem' })).toThrow(/gen-jwt-keys/);
  });
});
