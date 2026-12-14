import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/config';
import { StockService } from './stock.service';

/**
 * Safety net of the checkout saga: every SWEEPER_INTERVAL_SECONDS (60 s) it releases
 * reservations that Order Service never committed or released within 5 minutes
 * (crash, lost response, ...). Runs in every replica; StockService makes that safe.
 */
@Injectable()
export class ReservationSweeper implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReservationSweeper.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly stock: StockService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.sweep(), this.config.reservations.sweepIntervalSeconds * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** One pass; skipped if the previous pass is still running. */
  async sweep(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.stock.releaseExpired();
    } catch (e) {
      this.logger.error({ err: { message: (e as Error).message } }, 'reservation sweep failed');
      return 0;
    } finally {
      this.running = false;
    }
  }
}
