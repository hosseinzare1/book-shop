import { importSPKI, jwtVerify, type CryptoKey } from 'jose';
import { jwtPublicKeyPem } from '../config';

export type Session = { userId: string; email: string; name: string; role: 'customer' | 'admin' };

/** Treat a token as expired a little early, so it cannot expire on its way to a service. */
const EXPIRY_MARGIN_MS = 30_000;

let publicKey: Promise<CryptoKey> | undefined;

function getPublicKey(): Promise<CryptoKey> {
  publicKey ??= importSPKI(jwtPublicKeyPem(), 'RS256');
  return publicKey;
}

/** Checks signature, issuer, audience and expiry (ADR-0009). Returns null for any bad token. */
export async function verifyAccessToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  const key = await getPublicKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['RS256'],
      issuer: 'bookshop-user-service',
      audience: 'bookshop',
      requiredClaims: ['sub', 'exp'],
      currentDate: new Date(Date.now() + EXPIRY_MARGIN_MS),
    });
    if (payload.role !== 'admin' && payload.role !== 'customer') return null;
    return {
      userId: String(payload.sub),
      email: String(payload.email ?? ''),
      name: String(payload.name ?? ''),
      role: payload.role,
    };
  } catch {
    return null;
  }
}
