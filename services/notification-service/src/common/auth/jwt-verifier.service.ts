import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { CryptoKey, importSPKI, jwtVerify } from 'jose';
import { APP_CONFIG, AppConfig } from '../../config/config';
import { AuthUser, ROLES, Role } from './auth.decorators';

/**
 * Verifies RS256 access tokens with the PUBLIC key only (ADR-0009).
 * Every service has this class; only user-service also has the private key to sign.
 */
@Injectable()
export class JwtVerifier implements OnModuleInit {
  private publicKey: CryptoKey;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async onModuleInit(): Promise<void> {
    this.publicKey = await importSPKI(this.config.jwt.publicKeyPem, 'RS256');
  }

  /** Returns the caller, or null if the token is invalid, expired or has the wrong iss/aud. */
  async verify(token: string): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        algorithms: ['RS256'],
        issuer: this.config.jwt.issuer,
        audience: this.config.jwt.audience,
      });
      const { sub, email, name, role } = payload as Record<string, unknown>;
      if (typeof sub !== 'string' || typeof email !== 'string' || typeof name !== 'string') return null;
      if (!ROLES.includes(role as Role)) return null;
      return { id: sub, email, name, role: role as Role };
    } catch {
      return null;
    }
  }
}
