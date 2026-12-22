import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Server settings from environment variables. With `next dev` the defaults point at the
 * local stack (`make up`), so no .env file is needed. In production they are required.
 */
function env(name: string, devDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === 'production') throw new Error(`Missing environment variable ${name}`);
  return devDefault;
}

export type ServiceName = 'user' | 'product' | 'order' | 'payment';

/** Direct service URLs. In Phase 7 all of them can point at Kong (`http://kong:8000/api`). */
export function serviceUrl(service: ServiceName): string {
  switch (service) {
    case 'user':
      return env('USER_SERVICE_URL', 'http://localhost:4001');
    case 'product':
      return env('PRODUCT_SERVICE_URL', 'http://localhost:4002');
    case 'order':
      return env('ORDER_SERVICE_URL', 'http://localhost:4003');
    case 'payment':
      return env('PAYMENT_SERVICE_URL', 'http://localhost:4004');
  }
}

/** The PUBLIC key only: the web app checks tokens, it can never create them. */
export function jwtPublicKeyPem(): string {
  // The ignore comments stop the build from copying files around this path (such as .secrets/) into the image.
  const file = env('JWT_PUBLIC_KEY_FILE', path.join(/* turbopackIgnore: true */ process.cwd(), '../../.secrets/jwt/public.pem'));
  return readFileSync(/* turbopackIgnore: true */ file, 'utf8');
}
