import { readFileSync } from 'node:fs';
import { z } from 'zod';

/**
 * All configuration comes from environment variables and is validated once at startup.
 * A missing or invalid variable stops the process with a clear message (fail fast).
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SWAGGER_ENABLED: z.stringbool().default(true),

  USER_DB_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }),

  JWT_PRIVATE_KEY_FILE: z.string().min(1),
  JWT_PUBLIC_KEY_FILE: z.string().min(1),
  JWT_ISSUER: z.string().default('bookshop-user-service'),
  JWT_AUDIENCE: z.string().default('bookshop'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  LOGIN_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),

  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_FULL_NAME: z.string().min(2).max(100).default('BookShop Admin'),
});

export type AppConfig = {
  serviceName: 'user-service';
  env: z.infer<typeof EnvSchema>['NODE_ENV'];
  port: number;
  logLevel: string;
  swaggerEnabled: boolean;
  databaseUrl: string;
  rabbitmqUrl: string;
  jwt: {
    privateKeyPem: string;
    publicKeyPem: string;
    issuer: string;
    audience: string;
    accessTtlSeconds: number;
    refreshTtlDays: number;
  };
  loginRateLimit: { limit: number; windowSeconds: number };
  admin: { email: string; password: string; fullName: string } | null;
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
    serviceName: 'user-service',
    env: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    swaggerEnabled: e.SWAGGER_ENABLED,
    databaseUrl: e.USER_DB_URL,
    rabbitmqUrl: e.RABBITMQ_URL,
    jwt: {
      privateKeyPem: readKey(e.JWT_PRIVATE_KEY_FILE, 'JWT_PRIVATE_KEY_FILE'),
      publicKeyPem: readKey(e.JWT_PUBLIC_KEY_FILE, 'JWT_PUBLIC_KEY_FILE'),
      issuer: e.JWT_ISSUER,
      audience: e.JWT_AUDIENCE,
      accessTtlSeconds: e.JWT_ACCESS_TTL_SECONDS,
      refreshTtlDays: e.REFRESH_TOKEN_TTL_DAYS,
    },
    loginRateLimit: { limit: e.LOGIN_RATE_LIMIT, windowSeconds: e.LOGIN_RATE_WINDOW_SECONDS },
    admin:
      e.ADMIN_EMAIL && e.ADMIN_PASSWORD
        ? { email: e.ADMIN_EMAIL.toLowerCase(), password: e.ADMIN_PASSWORD, fullName: e.ADMIN_FULL_NAME }
        : null,
  };
}

function readKey(path: string, name: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw new Error(`${name}: cannot read key file "${path}" (run scripts/gen-jwt-keys.sh)`);
  }
}
