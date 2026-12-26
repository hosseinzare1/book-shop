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

/** The owner of an API path. Used in the logs. */
export type ServiceName = 'user' | 'product' | 'order' | 'payment' | 'notification';

/** Base URL of every API: the Kong gateway, which sends each path to the service that owns it. */
export function apiUrl(): string {
  return env('API_URL', 'http://localhost:8000/api');
}

/** The PUBLIC key only: the web app checks tokens, it can never create them. */
export function jwtPublicKeyPem(): string {
  // The ignore comments stop the build from copying files around this path (such as .secrets/) into the image.
  const file = env('JWT_PUBLIC_KEY_FILE', path.join(/* turbopackIgnore: true */ process.cwd(), '../../.secrets/jwt/public.pem'));
  return readFileSync(/* turbopackIgnore: true */ file, 'utf8');
}
