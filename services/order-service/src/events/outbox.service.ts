import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Cron, Interval } from '@nestjs/schedule';
import { Gauge } from '@prometheus-io/client';
import { MetricsService } from '../common/metrics/metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventEnvelope, EventPublisher } from './event-publisher.service';

@Injectable()
export class Outbox implements OnModuleDestroy {
  private readonly logger = new Logger(Outbox.name);
  private running?: Promise<void>;
  private closing = false;
  private failures = 0;
  private nextAttempt = 0;

  constructor(private readonly db: PrismaService, private readonly broker: EventPublisher, metrics: MetricsService) {
    new Gauge({
      name: 'outbox_backlog', help: 'Order events waiting for confirmation.', registers: [metrics.registry],
      async collect() { this.set(await db.outboxEvent.count({ where: { publishedAt: null } })); },
    });
  }

  @Interval(500)
  async tick() {
    if (this.closing || this.running || Date.now() < this.nextAttempt || !this.broker.isConnected()) return;
    this.running = this.drain();
    try {
      await this.running;
      this.failures = 0;
    } catch {
      const delay = Math.min(30000, 1000 * 2 ** this.failures++);
      this.nextAttempt = Date.now() + delay;
      this.logger.warn({ delay }, 'outbox retry scheduled');
    } finally {
      this.running = undefined;
    }
  }

  private async drain() {
    // Limit the lock to one message and one publisher confirm, even on a large backlog.
    for (let i = 0; i < 50 && !this.closing; i++) {
      const sent = await this.db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string; payload: EventEnvelope<unknown> }[]>`
          SELECT id, payload FROM outbox_events WHERE published_at IS NULL
          ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if (!row) return null;
        const ok = await this.broker.publish(row.payload);
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: { attempts: { increment: 1 }, publishedAt: ok ? new Date() : null, lastError: ok ? null : 'unconfirmed' },
        });
        return ok;
      });
      if (sent === null) return;
      if (!sent) throw new Error('Unconfirmed publish');
    }
  }

  @Cron('0 0 3 * * *', { timeZone: 'UTC' })
  async purge() {
    await this.db.outboxEvent.deleteMany({ where: { publishedAt: { lt: new Date(Date.now() - 7 * 86400000) } } });
  }

  async onModuleDestroy() {
    this.closing = true;
    await this.running?.catch(() => undefined);
  }
}
