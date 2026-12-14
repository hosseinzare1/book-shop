import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { EventPublisher } from '../../events/event-publisher.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../auth/auth.decorators';

type Check = 'up' | 'down';
const CHECK_TIMEOUT_MS = 1000;

/**
 * Kubernetes probes (not routed through the gateway).
 * - live: the process answers. No dependency checks, so a DB outage never restarts the pod.
 * - ready: PostgreSQL answers. RabbitMQ is REPORTED but not required: user-service works
 *   without the broker (only the welcome email is lost), so it must stay in rotation.
 */
@ApiTags('ops')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventPublisher,
  ) {}

  @Get('live')
  @HttpCode(200)
  @ApiOperation({ operationId: 'healthLive', summary: 'Liveness probe' })
  @ApiOkResponse({ description: 'The process is up.' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ operationId: 'healthReady', summary: 'Readiness probe', description: 'PostgreSQL must be reachable; RabbitMQ is reported but optional.' })
  @ApiOkResponse({ description: 'PostgreSQL is reachable.' })
  @ApiServiceUnavailableResponse({ description: 'PostgreSQL is not reachable.' })
  async ready(@Res({ passthrough: true }) res: Response) {
    const postgres = await withTimeout(this.prisma.ping());
    const rabbitmq: Check = this.events.isConnected() ? 'up' : 'down';
    const ok = postgres === 'up';
    res.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'down', checks: { postgres, rabbitmq } };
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
