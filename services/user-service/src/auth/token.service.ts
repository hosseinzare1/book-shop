import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { CryptoKey, SignJWT, importPKCS8 } from 'jose';
import { APP_CONFIG, AppConfig } from '../config/config';
import type { User } from '../generated/prisma/client';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { TokenPairDto } from './dto/auth.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Issues token pairs (ADR-0009):
 * - access token: RS256 JWT signed with the private key (only this service has it), 15 min;
 * - refresh token: 32 random bytes (base64url); only its SHA-256 hash is stored.
 */
@Injectable()
export class TokenService implements OnModuleInit {
  private privateKey: CryptoKey;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.privateKey = await importPKCS8(this.config.jwt.privateKeyPem, 'RS256');
  }

  async signAccessToken(user: Pick<User, 'id' | 'email' | 'fullName' | 'role'>): Promise<string> {
    const { issuer, audience, accessTtlSeconds } = this.config.jwt;
    return new SignJWT({ email: user.email, name: user.fullName, role: user.role })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${accessTtlSeconds}s`)
      .sign(this.privateKey);
  }

  /** Creates a new refresh token row (inside the caller's transaction if given) and a new access token. */
  async issuePair(user: User, tx: Tx = this.prisma): Promise<TokenPairDto> {
    const refreshToken = randomBytes(32).toString('base64url');
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.config.jwt.refreshTtlDays * DAY_MS),
      },
    });
    return {
      accessToken: await this.signAccessToken(user),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.jwt.accessTtlSeconds,
    };
  }
}
