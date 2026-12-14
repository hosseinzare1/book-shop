import { Injectable, Logger } from '@nestjs/common';
import { ProblemException } from '../common/problem/problem';
import { EventPublisher } from '../events/event-publisher.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { toUserDto } from '../users/dto/user.dto';
import { AuthResultDto, LoginRequest, RegisterRequest, TokenPairDto } from './dto/auth.dto';
import { PasswordService } from './password.service';
import { TokenService, hashToken } from './token.service';

export const USER_REGISTERED = 'user.registered';

const emailTaken = () =>
  new ProblemException('email-taken', 'Email already registered', 409, 'An account with this email already exists.');
const invalidCredentials = () =>
  new ProblemException('invalid-credentials', 'Invalid credentials', 401, 'Email or password is incorrect.');
const invalidRefreshToken = () =>
  new ProblemException('invalid-refresh-token', 'Invalid refresh token', 401, 'Refresh token is unknown, expired or revoked.');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly logins;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly events: EventPublisher,
    metrics: MetricsService,
  ) {
    this.logins = metrics.counter('auth_logins_total', 'Login attempts by result.', ['result']);
  }

  /** Create a customer, publish user.registered (best effort) and log them in. */
  async register(input: RegisterRequest, requestId: string): Promise<AuthResultDto> {
    const passwordHash = await this.passwords.hash(input.password);
    let result: AuthResultDto;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: input.email, passwordHash, fullName: input.fullName, phone: input.phone ?? null },
        });
        const pair = await this.tokens.issuePair(user, tx);
        return { ...pair, user: toUserDto(user) };
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw emailTaken();
      throw e;
    }
    this.logger.log({ userId: result.user.id }, 'user registered');

    // After the commit, outside the transaction: a broker outage must not fail registration.
    const { id: userId, email, fullName, phone } = result.user;
    await this.events.publish(USER_REGISTERED, { userId, email, fullName, phone }, requestId);
    return result;
  }

  /** Same error for an unknown email and a wrong password (no account enumeration). */
  async login(input: LoginRequest): Promise<AuthResultDto> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const ok = await this.passwords.verify(user?.passwordHash ?? null, input.password);
    if (!user || !ok) {
      this.logins.inc({ result: 'failure' });
      throw invalidCredentials();
    }
    this.logins.inc({ result: 'success' });
    const pair = await this.tokens.issuePair(user);
    return { ...pair, user: toUserDto(user) };
  }

  /**
   * Rotation: the presented token is revoked and a new pair is issued, atomically.
   * The conditional update (revokedAt IS NULL) makes two concurrent refreshes with the
   * same token impossible: only one of them wins.
   */
  async refresh(refreshToken: string): Promise<TokenPairDto> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const row = await tx.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, include: { user: true } });
      if (!row || row.revokedAt || row.expiresAt <= now) throw invalidRefreshToken();
      const { count } = await tx.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: now } });
      if (count !== 1) throw invalidRefreshToken();
      return this.tokens.issuePair(row.user, tx);
    });
  }

  /** Idempotent: an unknown, foreign or already revoked token is silently ignored. */
  async logout(userId: string, refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
