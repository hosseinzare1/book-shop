import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerLimitDetail } from '@nestjs/throttler';
import type { Request } from 'express';
import { Problems } from '../common/problem/problem';

/**
 * Login brute-force protection: N attempts per window per (client IP + email).
 * Counters are in memory, i.e. per pod; Kong adds a global rate limit in Phase 7.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Request): Promise<string> {
    const body = req.body as { email?: unknown } | undefined;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    return `${req.ip}|${email}`;
  }

  protected override async throwThrottlingException(_ctx: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    throw Problems.rateLimited(Math.max(1, Math.ceil(detail.timeToBlockExpire)));
  }
}
