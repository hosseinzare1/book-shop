import { join } from 'node:path';
import { CallOptions, Metadata, ServiceError, status } from '@grpc/grpc-js';
import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ClientGrpcProxy } from '@nestjs/microservices';
import { Gauge } from '@prometheus-io/client';
import { circuitBreaker, CircuitState, ConsecutiveBreaker, ExponentialBackoff, handleWhen, retry } from 'cockatiel';
import { firstValueFrom, Observable } from 'rxjs';
import { MetricsService } from '../common/metrics/metrics.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import * as pay from '../generated/proto/payment/v1/payment';
import * as stock from '../generated/proto/product/v1/product';

export function trailer(error: unknown, key: string) {
  return (error as ServiceError)?.metadata?.get(key)[0]?.toString();
}

// gRPC deadlines cancel work at the server too. Each retry gets a fresh deadline.
// A healthy server returning a business error counts as reachable, even half-open.
export function policy(target: string, gauge: Gauge<'target'>, cooldown = 15_000, beforeTrial?: () => void) {
  const logger = new Logger('Downstream');
  const transient = handleWhen((e) => {
    const code = (e as ServiceError).code;
    return code === status.UNAVAILABLE || code === status.DEADLINE_EXCEEDED;
  });
  const breaker = circuitBreaker(transient, { breaker: new ConsecutiveBreaker(5), halfOpenAfter: cooldown });
  const retries = retry(transient, { maxAttempts: 2, backoff: new ExponentialBackoff({ initialDelay: 100, maxDelay: 500 }) });
  gauge.set({ target }, CircuitState.Closed);
  if (beforeTrial) breaker.onHalfOpen(beforeTrial);
  breaker.onStateChange((state) => {
    gauge.set({ target }, state);
    logger.log({ target, state: CircuitState[state] }, 'circuit changed');
  });
  return async <T>(run: () => Promise<T>) => {
    const result = await breaker.execute(async () => {
      try {
        return { value: await retries.execute(run) };
      } catch (error) {
        const code = (error as ServiceError).code;
        if ([status.INVALID_ARGUMENT, status.FAILED_PRECONDITION, status.NOT_FOUND].includes(code)) return { error };
        throw error;
      }
    });
    if ('error' in result) throw result.error;
    return result.value;
  };
}

function client(dir: string, url: string, schema: { protobufPackage: string; protobufFileName: string }) {
  return new ClientGrpcProxy({
    url, package: schema.protobufPackage, protoPath: join(dir, schema.protobufFileName),
    loader: { longs: Number, defaults: true },
    // A restarted Compose service may have a new IP. Resolve and reconnect within the probe window.
    channelOptions: {
      'grpc.enable_retries': 0,
      'grpc.initial_reconnect_backoff_ms': 250,
      'grpc.max_reconnect_backoff_ms': 1000,
      'grpc.dns_min_time_between_resolutions_ms': 1000,
      // Without this, a new channel would share the stuck connection attempt of the old one.
      'grpc.use_local_subchannel_pool': 1,
    },
  });
}

/**
 * A gRPC service and the channel to it. grpc-js has no connect timeout: when a container is replaced,
 * an attempt to reach its old address can hang for a minute, and DNS is only asked again after it
 * fails. So the circuit breaker calls reconnect() before its trial call.
 */
class Remote<T extends object> {
  private proxy: ClientGrpcProxy;
  service: T;

  constructor(private readonly open: () => ClientGrpcProxy, private readonly name: string) {
    this.proxy = open();
    this.service = this.proxy.getService<T>(name);
  }

  reconnect() {
    this.close();
    this.proxy = this.open();
    this.service = this.proxy.getService<T>(this.name);
  }

  close() {
    this.proxy.close();
  }
}

// ts-proto declares request and metadata. Nest forwards the optional grpc-js call options too.
function unary<T, R>(method: (body: T, meta: Metadata, options: CallOptions) => Observable<R>,
  body: T, requestId: string, timeout: number) {
  const meta = new Metadata({ waitForReady: true });
  meta.set('x-request-id', requestId);
  return firstValueFrom(method(body, meta, { deadline: Date.now() + timeout }));
}

@Injectable()
export class Downstream implements OnModuleDestroy {
  private readonly products: Remote<stock.ProductServiceClient>;
  private readonly payments: Remote<pay.PaymentServiceClient>;
  private readonly productPolicy;
  private readonly paymentPolicy;

  constructor(@Inject(APP_CONFIG) config: AppConfig, metrics: MetricsService) {
    const { product, payment, protoDir } = config.grpc;
    this.products = new Remote(() => client(protoDir, product, stock), stock.PRODUCT_SERVICE_NAME);
    this.payments = new Remote(() => client(protoDir, payment, pay), pay.PAYMENT_SERVICE_NAME);
    const gauge = new Gauge<'target'>({
      name: 'circuit_breaker_state', help: '0 closed, 1 open, 2 half-open.',
      labelNames: ['target'], registers: [metrics.registry],
    });
    this.productPolicy = policy('product', gauge, undefined, () => this.products.reconnect());
    this.paymentPolicy = policy('payment', gauge, undefined, () => this.payments.reconnect());
  }

  books(bookIds: string[], id: string) {
    return this.productPolicy(() => unary(this.products.service.getBooks, { bookIds }, id, 1000));
  }
  reserve(orderId: string, items: stock.StockItem[], id: string) {
    return this.productPolicy(() => unary(this.products.service.reserveStock, { orderId, items }, id, 1000));
  }
  commit(orderId: string, id: string) {
    return this.productPolicy(() => unary(this.products.service.commitStock, { orderId }, id, 1000));
  }
  release(orderId: string, id: string) {
    return this.productPolicy(() => unary(this.products.service.releaseStock, { orderId }, id, 1000));
  }
  charge(body: pay.ProcessPaymentRequest, id: string) {
    return this.paymentPolicy(() => unary(this.payments.service.processPayment, body, id, 2000));
  }
  refund(paymentId: string, reason: string, id: string) {
    return this.paymentPolicy(() => unary(this.payments.service.refundPayment, { paymentId, reason }, id, 2000));
  }
  onModuleDestroy() {
    this.products.close();
    this.payments.close();
  }
}
