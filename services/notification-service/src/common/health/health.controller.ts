import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { BrokerService } from '../../broker/broker.service';
import { MongoService } from '../../mongo/mongo.service';
import { Public } from '../auth/auth.decorators';

type Check = 'up' | 'down';
const CHECK_TIMEOUT_MS = 1000;

/**
 * Kubernetes probes (not routed through the gateway).
 * - live: the process answers. No dependency checks, so a DB outage never restarts the pod.
 * - ready: MongoDB answers and the consumer is connected to RabbitMQ. SMTP is not checked:
 *   failed emails go to the retry queue.
 */
@ApiTags('ops')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly mongo: MongoService,
    private readonly broker: BrokerService,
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
    description: 'MongoDB and RabbitMQ are reachable. SMTP is not checked (failures go to the retry queue).',
  })
  @ApiOkResponse({ description: 'MongoDB and RabbitMQ are reachable.' })
  @ApiServiceUnavailableResponse({ description: 'MongoDB or RabbitMQ is not reachable.' })
  async ready(@Res({ passthrough: true }) res: Response) {
    const mongo = await withTimeout(this.mongo.ping());
    const rabbitmq: Check = this.broker.isConnected() ? 'up' : 'down';
    const ok = mongo === 'up' && rabbitmq === 'up';
    res.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'down', checks: { mongo, rabbitmq } };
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
