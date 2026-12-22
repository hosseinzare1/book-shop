import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { CircuitState, ConsecutiveBreaker, IPolicy, TimeoutStrategy, circuitBreaker, handleAll, timeout, wrap } from 'cockatiel';
import { Transporter, createTransport } from 'nodemailer';
import { MetricsService } from '../common/metrics/metrics.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import { RenderedEmail } from '../templates/templates.service';

const BREAKER_OPEN_AFTER_FAILURES = 5;
const BREAKER_HALF_OPEN_AFTER_MS = 15_000;

/**
 * Email over SMTP. Mailpit and a real provider differ only in the SMTP_* variables.
 * Every send has a hard timeout; after 5 failures in a row the breaker fails fast for 15 s.
 */
@Injectable()
export class EmailChannel implements OnApplicationShutdown {
  private readonly logger = new Logger(EmailChannel.name);
  private readonly transport: Transporter;
  private readonly policy: IPolicy;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    metrics: MetricsService,
  ) {
    const { host, port, secure, auth, timeoutMs } = config.smtp;
    this.transport = createTransport({
      host,
      port,
      secure,
      auth,
      // Never send a password over an unencrypted connection.
      requireTLS: !!auth && !secure,
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
      dnsTimeout: timeoutMs,
    });

    const breaker = circuitBreaker(handleAll, {
      halfOpenAfter: BREAKER_HALF_OPEN_AFTER_MS,
      breaker: new ConsecutiveBreaker(BREAKER_OPEN_AFTER_FAILURES),
    });
    this.policy = wrap(breaker, timeout(timeoutMs, TimeoutStrategy.Aggressive));
    const state = metrics.gauge('circuit_breaker_state', 'Circuit breaker state: 0 closed, 1 open, 2 half-open.', ['target']);
    state.set({ target: 'smtp' }, 0);
    breaker.onStateChange((s) => {
      state.set({ target: 'smtp' }, s === CircuitState.Open || s === CircuitState.Isolated ? 1 : s === CircuitState.HalfOpen ? 2 : 0);
      this.logger.warn({ target: 'smtp', state: CircuitState[s] }, 'circuit breaker state changed');
    });
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }

  /** `eventId` gives every copy of one notification the same Message-ID. */
  async send(to: string, email: RenderedEmail, eventId: string): Promise<void> {
    await this.policy.execute(() =>
      this.transport.sendMail({
        from: { name: 'بوک‌شاپ', address: this.config.smtp.from },
        to: { name: '', address: to },
        subject: email.subject,
        html: email.html,
        text: email.text,
        messageId: `<${eventId}.email@bookshop>`,
        headers: { 'Auto-Submitted': 'auto-generated' },
      }),
    );
  }
}
