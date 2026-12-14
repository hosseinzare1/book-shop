import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * All configuration comes from environment variables and is validated once at startup.
 * A missing or invalid variable stops the process with a clear message (fail fast).
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4002),
  GRPC_PORT: z.coerce.number().int().positive().default(5002),
  // Folder holding product/v1/product.proto. Default: the repo's proto/ (src/config -> ../../../../proto).
  GRPC_PROTO_DIR: z.string().min(1).default(join(__dirname, '..', '..', '..', '..', 'proto')),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SWAGGER_ENABLED: z.stringbool().default(true),

  PRODUCT_DB_URL: z.url({ protocol: /^mongodb(\+srv)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  REDIS_TIMEOUT_MS: z.coerce.number().int().positive().default(100),
  CACHE_BOOK_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  CACHE_LIST_TTL_SECONDS: z.coerce.number().int().positive().default(30),
  CACHE_LIST_MAX_PAGE: z.coerce.number().int().min(0).default(3),

  RESERVATION_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  SWEEPER_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),

  JWT_PUBLIC_KEY_FILE: z.string().min(1),
  JWT_ISSUER: z.string().default('bookshop-user-service'),
  JWT_AUDIENCE: z.string().default('bookshop'),
});

export type AppConfig = {
  serviceName: 'product-service';
  env: z.infer<typeof EnvSchema>['NODE_ENV'];
  port: number;
  grpc: { port: number; protoDir: string };
  logLevel: string;
  swaggerEnabled: boolean;
  databaseUrl: string;
  redis: { url: string; timeoutMs: number };
  cache: { bookTtlSeconds: number; listTtlSeconds: number; listMaxPage: number };
  reservations: { ttlSeconds: number; sweepIntervalSeconds: number };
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
    serviceName: 'product-service',
    env: e.NODE_ENV,
    port: e.PORT,
    grpc: { port: e.GRPC_PORT, protoDir: e.GRPC_PROTO_DIR },
    logLevel: e.LOG_LEVEL,
    swaggerEnabled: e.SWAGGER_ENABLED,
    databaseUrl: e.PRODUCT_DB_URL,
    redis: { url: e.REDIS_URL, timeoutMs: e.REDIS_TIMEOUT_MS },
    cache: {
      bookTtlSeconds: e.CACHE_BOOK_TTL_SECONDS,
      listTtlSeconds: e.CACHE_LIST_TTL_SECONDS,
      listMaxPage: e.CACHE_LIST_MAX_PAGE,
    },
    reservations: { ttlSeconds: e.RESERVATION_TTL_SECONDS, sweepIntervalSeconds: e.SWEEPER_INTERVAL_SECONDS },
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
