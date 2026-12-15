import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * All configuration comes from environment variables and is validated once at startup.
 * A missing or invalid variable stops the process with a clear message (fail fast).
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4003),
  PRODUCT_GRPC_URL: z.string().min(1).default('localhost:5002'),
  PAYMENT_GRPC_URL: z.string().min(1).default('localhost:5004'),
  GRPC_PROTO_DIR: z.string().min(1).default(join(__dirname, '..', '..', '..', '..', 'proto')),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SWAGGER_ENABLED: z.stringbool().default(true),

  ORDER_DB_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }),

  JWT_PUBLIC_KEY_FILE: z.string().min(1),
  JWT_ISSUER: z.string().default('bookshop-user-service'),
  JWT_AUDIENCE: z.string().default('bookshop'),
});

export type AppConfig = {
  serviceName: 'order-service';
  env: z.infer<typeof EnvSchema>['NODE_ENV'];
  port: number;
  grpc: { product: string; payment: string; protoDir: string };
  logLevel: string;
  swaggerEnabled: boolean;
  databaseUrl: string;
  rabbitmqUrl: string;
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
    serviceName: 'order-service',
    env: e.NODE_ENV,
    port: e.PORT,
    grpc: { product: e.PRODUCT_GRPC_URL, payment: e.PAYMENT_GRPC_URL, protoDir: e.GRPC_PROTO_DIR },
    logLevel: e.LOG_LEVEL,
    swaggerEnabled: e.SWAGGER_ENABLED,
    databaseUrl: e.ORDER_DB_URL,
    rabbitmqUrl: e.RABBITMQ_URL,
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
