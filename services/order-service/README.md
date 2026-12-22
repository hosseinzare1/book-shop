# Order Service

NestJS handles checkout and tracking on port 4003. PostgreSQL stores orders in `order_db`. The two gRPC clients use the committed [contracts](../../proto/) to call Product and Payment. The [decision record](../../docs/adr/0015-order-checkout.md) covers failure handling and limitations.

## Try checkout

Run these commands from the repository root with Docker Desktop, Node 26 and pnpm installed.

```bash
make up
make verify
pnpm install --frozen-lockfile
pnpm --filter @bookshop/order-service exec ts-node scripts/demo.ts
```

The script uses the default localhost ports. If you changed them, export the matching `USER_SERVICE_PORT`, `PRODUCT_SERVICE_PORT` and `ORDER_SERVICE_PORT` first. It creates a disposable customer and orders in the local databases. It prints no credentials. Check for these results.

- The first checkout returns **201 CONFIRMED**. Replaying the same key returns **200** with the same ID.
- Cancellation returns **200 CANCELLED** with a refunded payment. A declined test card returns **402 payment-declined**. Both return the copies to stock.
- In the [RabbitMQ queue](http://localhost:15672/#/queues/%2F/notification.q), log in with the RabbitMQ values in `.env`. The messages leave quickly, because [Notification Service](../notification-service/README.md) consumes them. The emails are in [Mailpit](http://localhost:8025).

## Stop Payment and watch recovery

Only run this on a local stack where Payment can be interrupted. Start with a healthy stack and avoid parallel checkouts of the same book.

```bash
pnpm --filter @bookshop/order-service exec ts-node scripts/demo.ts --outage
docker compose logs order-service | grep 'circuit changed'
curl -fsS http://localhost:4003/metrics | grep -E '^circuit_breaker_state|^outbox_backlog'
```

After the normal checks, the script stops Payment. Five failed checkouts open its circuit. A sixth returns 503 without waiting through retries. The script starts Payment in a `finally` block, waits 16 seconds and pays the last failed order again. Check for **200 CONFIRMED** and a closed breaker. A final cancellation restores stock. If you interrupt the script, run `docker compose start payment-service`.

The breaker gauge uses 0 for closed, 1 for open and 2 for half-open. A call after the cooldown triggers the probe. Restarting Payment alone cannot prove recovery. The outbox backlog should return to zero when RabbitMQ confirms delivery.

## API and implementation

Use [Swagger](http://localhost:4003/docs) with a User Service access token. Send an `Idempotency-Key` of 8–64 letters, digits, underscores or hyphens on checkout. For a failed payment use the returned `orderId` and send a fresh `payment` object to `POST /orders/{orderId}/pay`. Only the owner can pay. A 503 during cancellation can be retried with the same cancel endpoint.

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
