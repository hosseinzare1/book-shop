import { readFileSync } from 'node:fs';
import { z } from 'zod';

/** Compose passes unset optional variables as empty strings. */
const optional = z.string().optional().transform((v) => v || undefined);

/**
 * All configuration comes from environment variables and is validated once at startup.
 * A missing or invalid variable stops the process with a clear message (fail fast).
 */
const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4005),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    SWAGGER_ENABLED: z.stringbool().default(true),

    NOTIFICATION_DB_URL: z.url({ protocol: /^mongodb(\+srv)?$/ }),
    RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }),
    // Part of the notification.retry queue arguments: changing it needs the queue to be deleted first.
    RETRY_DELAY_MS: z.coerce.number().int().positive().default(30_000),
    // How long one worker owns a notification. Longer than a send, shorter than the retry delay.
    SEND_LEASE_MS: z.coerce.number().int().positive().default(20_000),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    SMTP_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    EMAIL_FROM: z.email(),
    // Public address of the web app, for links in emails and SMS.
    SHOP_URL: z.url({ protocol: /^https?$/ }).transform((v) => v.replace(/\/+$/, '')),

    JWT_PUBLIC_KEY_FILE: z.string().min(1),
    JWT_ISSUER: z.string().default('bookshop-user-service'),
    JWT_AUDIENCE: z.string().default('bookshop'),
  })
  .refine((e) => !e.SMTP_USER === !e.SMTP_PASSWORD, { path: ['SMTP_PASSWORD'], message: 'set both SMTP_USER and SMTP_PASSWORD, or neither' })
  .refine((e) => e.SMTP_TIMEOUT_MS < e.SEND_LEASE_MS, { path: ['SEND_LEASE_MS'], message: 'must be longer than SMTP_TIMEOUT_MS' });

export type AppConfig = {
  serviceName: 'notification-service';
  env: z.infer<typeof EnvSchema>['NODE_ENV'];
  port: number;
  logLevel: string;
  swaggerEnabled: boolean;
  databaseUrl: string;
  rabbitmqUrl: string;
  retryDelayMs: number;
  sendLeaseMs: number;
  smtp: { host: string; port: number; secure: boolean; auth?: { user: string; pass: string }; timeoutMs: number; from: string };
  shopUrl: string;
  jwt: { publicKeyPem: string; issuer: string; audience: string };
};

export const APP_CONFIG = Symbol('APP_CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  return {
    serviceName: 'notification-service',
    env: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    swaggerEnabled: e.SWAGGER_ENABLED,
    databaseUrl: e.NOTIFICATION_DB_URL,
    rabbitmqUrl: e.RABBITMQ_URL,
    retryDelayMs: e.RETRY_DELAY_MS,
    sendLeaseMs: e.SEND_LEASE_MS,
    smtp: {
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_SECURE,
      auth: e.SMTP_USER && e.SMTP_PASSWORD ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
      timeoutMs: e.SMTP_TIMEOUT_MS,
      from: e.EMAIL_FROM,
    },
    shopUrl: e.SHOP_URL,
    jwt: {
      publicKeyPem: readKey(e.JWT_PUBLIC_KEY_FILE, 'JWT_PUBLIC_KEY_FILE'),
      issuer: e.JWT_ISSUER,
      audience: e.JWT_AUDIENCE,
    },
  };
}

function readKey(path: string, name: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw new Error(`${name}: cannot read key file "${path}" (run scripts/gen-jwt-keys.sh)`);
  }
}
