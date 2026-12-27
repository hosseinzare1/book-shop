import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  CircuitBreakerPolicy,
  CircuitState,
  ConsecutiveBreaker,
  IPolicy,
  TimeoutStrategy,
  circuitBreaker,
  handleAll,
  timeout,
  wrap,
} from 'cockatiel';
import { Redis } from 'ioredis';
import { Counter } from '@prometheus-io/client';
import { MetricsService } from '../common/metrics/metrics.service';
import { APP_CONFIG, AppConfig } from '../config/config';

/** Which cached thing: a label on the hit/miss counter. */
export type CacheName = 'book' | 'book_list' | 'categories';

const GENERATION_KEY = 'catalog:gen';
const BREAKER_OPEN_AFTER_FAILURES = 5;
const BREAKER_HALF_OPEN_AFTER_MS = 10_000;

/**
 * Cache-aside on Redis, and never a reason for a request to fail (ROADMAP §5.3 "Product → Redis"):
 * - every Redis call has a 100 ms timeout;
 * - after 5 failures in a row a circuit breaker opens and the service stops calling Redis
 *   for 10 s (reads go straight to MongoDB), then lets one call through to test it;
 * - every error is swallowed: `get` returns undefined (a miss), `set`/`del` do nothing.
 *
 * Keys: `book:<id>` for one book; `books:<generation>:<hash of the query>` for search pages.
 * Admin catalog writes increment the generation, which makes every cached page unreachable
 * at once (old keys simply expire), without scanning for keys.
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly redis: Redis;
  private readonly breaker: CircuitBreakerPolicy;
  private readonly policy: IPolicy;
  private readonly requests: Counter<'cache' | 'result'>;
  /** Database reads that are running now, by cache key. See `load`. */
  private readonly loading = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    metrics: MetricsService,
  ) {
    this.redis = new Redis(config.redis.url, {
      // Fail fast while disconnected instead of queueing commands; reconnect in the background.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 2000,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
    });
    // Without a listener ioredis logs every connection error as "Unhandled error event".
    this.redis.on('error', (err: Error) => this.logger.debug({ err: { message: err.message } }, 'redis error'));

    this.breaker = circuitBreaker(handleAll, {
      halfOpenAfter: BREAKER_HALF_OPEN_AFTER_MS,
      breaker: new ConsecutiveBreaker(BREAKER_OPEN_AFTER_FAILURES),
    });
    this.policy = wrap(this.breaker, timeout(config.redis.timeoutMs, TimeoutStrategy.Aggressive));

    this.requests = metrics.counter('cache_requests_total', 'Cache lookups by cache and result (hit, miss, error).', [
      'cache',
      'result',
    ]);
    const state = metrics.gauge(
      'circuit_breaker_state',
      'Circuit breaker state: 0 closed, 1 open, 2 half-open.',
      ['target'],
    );
    state.set({ target: 'redis' }, 0);
    this.breaker.onStateChange((s) => {
      state.set({ target: 'redis' }, s === CircuitState.Open || s === CircuitState.Isolated ? 1 : s === CircuitState.HalfOpen ? 2 : 0);
      this.logger.warn({ target: 'redis', state: CircuitState[s] }, 'circuit breaker state changed');
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.redis.disconnect();
  }

  isConnected(): boolean {
    return this.redis.status === 'ready';
  }

  async ping(): Promise<void> {
    await this.redis.ping();
  }

  /** The cached value, or undefined on a miss or any Redis problem. */
  async get<T>(cache: CacheName, key: string): Promise<T | undefined> {
    try {
      const raw = await this.policy.execute(() => this.redis.get(key));
      this.requests.inc({ cache, result: raw === null ? 'miss' : 'hit' });
      return raw === null ? undefined : (JSON.parse(raw) as T);
    } catch {
      this.requests.inc({ cache, result: 'error' });
      return undefined;
    }
  }

  /**
   * Reads a value from the database after a miss and caches it. Requests that miss the same key at
   * the same time share one read. Without this, a rush on an empty cache, or on a stopped Redis,
   * repeats the same query for every visitor (measured in docs/reports/load-testing.md).
   */
  load<T>(key: string, ttlSeconds: number, read: () => Promise<T>): Promise<T> {
    const running = this.loading.get(key) as Promise<T> | undefined;
    if (running) return running;
    // False after a write to this key: the value may be old then, so it is not cached.
    const isCurrent = () => this.loading.get(key) === started;
    const started: Promise<T> = (async () => {
      const value = await read();
      if (isCurrent()) await this.set(key, value, ttlSeconds);
      return value;
    })().finally(() => {
      if (isCurrent()) this.loading.delete(key);
    });
    this.loading.set(key, started);
    return started;
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.quietly(() => this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds));
  }

  async del(...keys: string[]): Promise<void> {
    // A request after a write must not join a read that started before it.
    for (const key of keys) this.loading.delete(key);
    if (keys.length) await this.quietly(() => this.redis.del(...keys));
  }

  /** Current catalog generation (0 if unknown or Redis is down). */
  async generation(): Promise<number> {
    try {
      return Number((await this.policy.execute(() => this.redis.get(GENERATION_KEY))) ?? 0);
    } catch {
      return 0;
    }
  }

  /** Makes every cached search page and category count stale at once. */
  async bumpGeneration(): Promise<void> {
    this.loading.clear();
    await this.quietly(() => this.redis.incr(GENERATION_KEY));
  }

  bookKey(id: string): string {
    return `book:${id}`;
  }

  listKey(generation: number, query: object): string {
    return `books:${generation}:${hashOf(query)}`;
  }

  categoriesKey(generation: number): string {
    return `categories:${generation}`;
  }

  private async quietly(fn: () => Promise<unknown>): Promise<void> {
    try {
      await this.policy.execute(fn);
    } catch (e) {
      this.logger.debug({ err: { message: (e as Error).message } }, 'cache write skipped');
    }
  }
}

/** Stable hash of a query object: keys sorted, undefined values dropped. */
export function hashOf(query: object): string {
  const entries = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha1').update(JSON.stringify(entries)).digest('hex').slice(0, 20);
}
