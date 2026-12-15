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
export function policy(target: string, gauge: Gauge<'target'>, cooldown = 15_000) {
  const logger = new Logger('Downstream');
  const transient = handleWhen((e) => {
    const code = (e as ServiceError).code;
    return code === status.UNAVAILABLE || code === status.DEADLINE_EXCEEDED;
  });
  const breaker = circuitBreaker(transient, { breaker: new ConsecutiveBreaker(5), halfOpenAfter: cooldown });
  const retries = retry(transient, { maxAttempts: 2, backoff: new ExponentialBackoff({ initialDelay: 100, maxDelay: 500 }) });
  gauge.set({ target }, CircuitState.Closed);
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
    },
  });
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
  private readonly products;
  private readonly payments;
  private readonly stock;
  private readonly pay;
  private readonly productPolicy;
  private readonly paymentPolicy;

  constructor(@Inject(APP_CONFIG) config: AppConfig, metrics: MetricsService) {
    const { product, payment, protoDir } = config.grpc;
    this.products = client(protoDir, product, stock);
    this.payments = client(protoDir, payment, pay);
    this.stock = this.products.getService<stock.ProductServiceClient>(stock.PRODUCT_SERVICE_NAME);
    this.pay = this.payments.getService<pay.PaymentServiceClient>(pay.PAYMENT_SERVICE_NAME);
    const gauge = new Gauge<'target'>({
      name: 'circuit_breaker_state', help: '0 closed, 1 open, 2 half-open.',
      labelNames: ['target'], registers: [metrics.registry],
    });
    this.productPolicy = policy('product', gauge);
    this.paymentPolicy = policy('payment', gauge);
  }

  books(bookIds: string[], id: string) {
    return this.productPolicy(() => unary(this.stock.getBooks, { bookIds }, id, 1000));
  }
  reserve(orderId: string, items: stock.StockItem[], id: string) {
    return this.productPolicy(() => unary(this.stock.reserveStock, { orderId, items }, id, 1000));
  }
  commit(orderId: string, id: string) {
    return this.productPolicy(() => unary(this.stock.commitStock, { orderId }, id, 1000));
  }
  release(orderId: string, id: string) {
    return this.productPolicy(() => unary(this.stock.releaseStock, { orderId }, id, 1000));
  }
  charge(body: pay.ProcessPaymentRequest, id: string) {
    return this.paymentPolicy(() => unary(this.pay.processPayment, body, id, 2000));
  }
  refund(paymentId: string, reason: string, id: string) {
    return this.paymentPolicy(() => unary(this.pay.refundPayment, { paymentId, reason }, id, 2000));
  }
  onModuleDestroy() {
    this.products.close();
    this.payments.close();
  }
}
