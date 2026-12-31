# Order Service

NestJS handles checkout and tracking on port 4003. PostgreSQL stores orders in `order_db`. The two gRPC clients use the committed [contracts](../../proto/) to call Product and Payment. The [decision record](../../docs/adr/0015-order-checkout.md) covers failure handling and limitations.

## Try checkout

Run these commands from the repository root with Docker Desktop.

```bash
make up
make e2e
```

The [end-to-end test](../../tests/e2e/checkout.test.ts) creates a disposable customer and orders through the gateway. It checks these results.

- The first checkout returns **201 CONFIRMED**. Replaying the same key returns **200** with the same ID.
- Cancellation returns **200 CANCELLED** with a refunded payment. A declined test card returns **402 payment-declined**. Both return the copies to stock.
- The emails are in [Mailpit](http://localhost:8025), sent by [Notification Service](../notification-service/README.md).

## Stop Payment and watch recovery

Only run this on a local stack where Payment can be interrupted. Avoid parallel checkouts of the same book.

```bash
./scripts/chaos/payment-outage.sh
```

The [script](../../scripts/chaos/payment-outage.sh) stops Payment. Five failed checkouts open its circuit. A sixth returns 503 without waiting through retries. The script starts Payment again, also when it is interrupted, waits 16 seconds and pays the last failed order. Check for **200 CONFIRMED** and a closed breaker. A final cancellation restores stock.

The breaker gauge uses 0 for closed, 1 for open and 2 for half-open. A call after the cooldown triggers the probe. Restarting Payment alone cannot prove recovery. To see the gauge and the outbox backlog, which should return to zero:

```bash
make debug-ports
curl -fsS http://localhost:4003/metrics | grep -E '^circuit_breaker_state|^outbox_backlog'
```

## API and implementation

Use [Swagger UI](http://localhost:8081) with a User Service access token. Send an `Idempotency-Key` of 8–64 letters, digits, underscores or hyphens on checkout. For a failed payment use the returned `orderId` and send a fresh `payment` object to `POST /orders/{orderId}/pay`. Only the owner can pay. A 503 during cancellation can be retried with the same cancel endpoint.

Admins get sales per day and orders per status with `GET /admin/orders/stats?days=14` (1–90 days, a day starts at midnight in Tehran; [ADR-0022](../../docs/adr/0022-sold-count-and-order-statistics.md)).

- [OrdersService](src/orders/orders.service.ts) reads current prices once. Later payment attempts use the original item and address snapshots.
- [State guard](src/orders/state.ts) checks allowed transitions. [Transition](src/orders/transition.ts) updates the expected version, adds history and records any event in one transaction.
- [Downstream](src/grpc/downstream.ts) wraps each client in a separate circuit breaker. [Outbox](src/events/outbox.service.ts) publishes stored envelopes and purges confirmed rows after seven days.
- Readiness depends on PostgreSQL. Broker health is reported separately so checkout can continue with queued events.

## Development

Compose supplies `ORDER_DB_URL`, `RABBITMQ_URL`, `JWT_PUBLIC_KEY_FILE`, `PRODUCT_GRPC_URL` and `PAYMENT_GRPC_URL`. The runtime image sets `GRPC_PROTO_DIR`. The migration image applies the Prisma migration before the app starts.

```bash
cd services/order-service
pnpm prisma:generate
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:cov --runInBand  # includes Docker integration tests
pnpm build
pnpm openapi:export
```

The OpenAPI export uses Nest preview mode. Commit the generated [order.yaml](../../docs/api/openapi/order.yaml). Regenerate gRPC types only when the contracts change, from the repository root with `buf generate --template proto/buf.gen.order.yaml`. The generated Prisma client stays local.
