import { Controller, Logger } from '@nestjs/common';
import { Metadata, status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { Counter, Histogram } from '@prometheus-io/client';
import { mongo } from 'mongoose';
import { Public } from '../common/auth/auth.decorators';
import { MetricsService } from '../common/metrics/metrics.service';
import {
  CommitStockRequest,
  CommitStockResponse,
  GetBooksRequest,
  GetBooksResponse,
  ProductServiceController,
  ProductServiceControllerMethods,
  ReleaseStockRequest,
  ReleaseStockResponse,
  ReservationStatus,
  ReserveStockRequest,
  ReserveStockResponse,
} from '../generated/proto/product/v1/product';
import { StockError, StockService } from './stock.service';

/**
 * gRPC `product.v1.ProductService` for Order Service. Thin: checks and rules live in
 * StockService; this class maps results to protobuf messages and errors to gRPC statuses.
 * @Public(): internal service-to-service API without a user token; only Order Service can
 * reach port 5002 (not routed through the gateway; NetworkPolicy in Phase 9).
 */
@Public()
@Controller()
@ProductServiceControllerMethods()
export class StockGrpcController implements ProductServiceController {
  private readonly logger = new Logger(StockGrpcController.name);
  private readonly handled: Counter<'method' | 'code'>;
  private readonly duration: Histogram<'method' | 'code'>;

  constructor(
    private readonly stock: StockService,
    metrics: MetricsService,
  ) {
    this.handled = metrics.counter('grpc_server_handled_total', 'gRPC calls handled, by method and status code.', [
      'method',
      'code',
    ]);
    this.duration = metrics.histogram(
      'grpc_server_handling_seconds',
      'gRPC call duration in seconds, by method and status code.',
      ['method', 'code'],
      [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    );
  }

  async getBooks(req: GetBooksRequest): Promise<GetBooksResponse> {
    return this.call('GetBooks', async () => ({
      books: (await this.stock.getBooks(req.bookIds)).map((b) => ({
        bookId: b.bookId,
        title: b.title,
        price: { amountMinor: b.price.amountMinor, currency: b.price.currency },
        available: b.available,
      })),
    }));
  }

  async reserveStock(req: ReserveStockRequest): Promise<ReserveStockResponse> {
    return this.call('ReserveStock', async () => {
      const r = await this.stock.reserve(
        req.orderId,
        (req.items ?? []).map((i) => ({ bookId: i.bookId, quantity: i.quantity })),
      );
      const ms = new Date(r.expiresAt).getTime();
      return {
        status: ReservationStatus.RESERVATION_STATUS_RESERVED,
        expiresAt: { seconds: Math.floor(ms / 1000), nanos: (ms % 1000) * 1e6 },
      };
    });
  }

  async commitStock(req: CommitStockRequest): Promise<CommitStockResponse> {
    return this.call('CommitStock', async () => {
      await this.stock.commit(req.orderId);
      return { status: ReservationStatus.RESERVATION_STATUS_COMMITTED };
    });
  }

  async releaseStock(req: ReleaseStockRequest): Promise<ReleaseStockResponse> {
    return this.call('ReleaseStock', async () => {
      const state = await this.stock.release(req.orderId);
      return {
        status: state ? ReservationStatus.RESERVATION_STATUS_RELEASED : ReservationStatus.RESERVATION_STATUS_UNSPECIFIED,
      };
    });
  }

  private async call<T>(method: string, fn: () => Promise<T>): Promise<T> {
    const start = process.hrtime.bigint();
    let code: number = status.OK;
    try {
      return await fn();
    } catch (e) {
      const rpc = toRpcException(e, method, this.logger);
      code = (rpc.getError() as { code: number }).code;
      throw rpc;
    } finally {
      const labels = { method, code: status[code] };
      this.handled.inc(labels);
      this.duration.observe(labels, Number(process.hrtime.bigint() - start) / 1e9);
    }
  }
}

const KIND_TO_CODE = {
  invalid_argument: status.INVALID_ARGUMENT,
  failed_precondition: status.FAILED_PRECONDITION,
  not_found: status.NOT_FOUND,
} as const;

/**
 * Business failures -> INVALID_ARGUMENT / FAILED_PRECONDITION / NOT_FOUND with the
 * `error-reason`, `book-id`, `available` trailing metadata (never retried by Order).
 * MongoDB unreachable -> UNAVAILABLE (Order retries). Anything else -> INTERNAL, details only in the log.
 */
export function toRpcException(e: unknown, method: string, logger: Pick<Logger, 'error'>): RpcException {
  if (e instanceof StockError) {
    const metadata = new Metadata();
    if (e.reason) metadata.set('error-reason', e.reason);
    if (e.bookId) metadata.set('book-id', e.bookId);
    if (e.available !== undefined) metadata.set('available', String(e.available));
    return new RpcException({ code: KIND_TO_CODE[e.kind], message: e.message, metadata });
  }
  const err = e instanceof Error ? e : new Error(String(e));
  logger.error({ method, err: { type: err.name, message: err.message } }, 'grpc call failed');
  if (e instanceof mongo.MongoNetworkError || e instanceof mongo.MongoServerSelectionError) {
    return new RpcException({ code: status.UNAVAILABLE, message: 'The product database is unavailable.' });
  }
  return new RpcException({ code: status.INTERNAL, message: 'Internal error.' });
}
