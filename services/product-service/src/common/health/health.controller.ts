import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CacheService } from '../../cache/cache.service';
import { MongoService } from '../../mongo/mongo.service';
import { Public } from '../auth/auth.decorators';

type Check = 'up' | 'down';
const CHECK_TIMEOUT_MS = 1000;

/**
 * Kubernetes probes (not routed through the gateway).
 * - live: the process answers. No dependency checks, so a DB outage never restarts the pod.
 * - ready: MongoDB answers. Redis is REPORTED but not required: without the cache every
 *   read goes to MongoDB, slower but correct, so the pod must stay in rotation.
 */
@ApiTags('ops')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly mongo: MongoService,
    private readonly cache: CacheService,
  ) {}

  @Get('live')
  @HttpCode(200)
  @ApiOperation({ operationId: 'healthLive', summary: 'Liveness probe', description: 'The process is up. Checks no dependencies.' })
  @ApiOkResponse({ description: 'The process is up.' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({
    operationId: 'healthReady',
    summary: 'Readiness probe',
    description: 'MongoDB is reachable. Redis is reported but not required (the service works without the cache).',
  })
  @ApiOkResponse({ description: 'MongoDB is reachable.' })
  @ApiServiceUnavailableResponse({ description: 'MongoDB is not reachable.' })
  async ready(@Res({ passthrough: true }) res: Response) {
    const [mongo, redis] = await Promise.all([withTimeout(this.mongo.ping()), withTimeout(this.cache.ping())]);
    const ok = mongo === 'up';
    res.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'down', checks: { mongo, redis } };
  }
}

async function withTimeout(p: Promise<unknown>): Promise<Check> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([p, timeout]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}
