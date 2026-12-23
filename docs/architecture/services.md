# Service catalog

What each service does, what data it owns, what it publishes and consumes, and what it depends on. The contracts are the source of truth for details: [OpenAPI](../api/openapi/), [proto](../../proto/), [AsyncAPI](../api/asyncapi.yaml), [database design](../database/README.md).

**Rules for every service:** owns exactly one database with its own credentials, never reads another service's database, never imports another service's code. Exposes `GET /health/live`, `GET /health/ready`, `GET /metrics` on its HTTP port. Logs structured JSON with `requestId`. Shuts down gracefully on `SIGTERM`.

## Summary

| Service | Stack | Ports | Owns | Publishes | Consumes | Calls (sync) |
|---|---|---|---|---|---|---|
| User | NestJS + Prisma | HTTP 4001 | `user_db` (PostgreSQL) | `user.registered` | — | — |
| Product | NestJS + Mongoose + Redis | HTTP 4002, gRPC 5002 | `product_db` (MongoDB), Redis cache | — | — | — |
| Order | NestJS + Prisma | HTTP 4003 | `order_db` (PostgreSQL) | `order.confirmed`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled` (outbox) | — | Product (gRPC), Payment (gRPC) |
| Payment | Go (chi + Huma, pgx + sqlc) | HTTP 4004, gRPC 5004 | `payment_db` (PostgreSQL) | — | — | — |
| Notification | NestJS + Mongoose | HTTP 4005 | `notification_db` (MongoDB) | — | `user.registered`, `order.*` | SMTP, SMS adapter |
| Web | Next.js (App Router) | 3000 | — (cookies only) | — | — | all REST APIs via Kong |

## User Service

- **Responsibilities:** registration, login, RS256 JWT access tokens (15 min) and rotating refresh tokens (7 days), logout, profile, password change, shipping addresses (max 10), roles `customer`/`admin`, admin user list and role change.
- **Owned data:** `users`, `addresses`, `refresh_tokens` in `user_db`. Only service that holds the JWT **private** key.
- **Publishes:** `user.registered` directly after the insert (no outbox: a lost welcome email is acceptable, see [ADR-0008](../adr/0008-saga-orchestration-and-outbox.md)).
- **Depends on:** PostgreSQL (ready check), RabbitMQ (ready check).
- **Contract:** [user.yaml](../api/openapi/user.yaml).

## Product Service

- **Responsibilities:** book catalog CRUD (admin), soft delete, full-text search with filters, sort and pagination, categories (Persian names), stock adjustment, stock reservations for checkout, cache-aside with Redis, sweeper that releases expired reservations every minute.
- **Owned data:** `books`, `categories`, `reservations` in `product_db`; cache keys in Redis.
- **gRPC server** `product.v1.ProductService`: `GetBooks`, `ReserveStock`, `CommitStock`, `ReleaseStock`, all idempotent by `order_id`.
- **Publishes / consumes:** nothing.
- **Depends on:** MongoDB (ready check). Redis is optional: on errors or a 100 ms timeout the cache is bypassed (circuit breaker).
- **Contracts:** [product.yaml](../api/openapi/product.yaml), [product.proto](../../proto/product/v1/product.proto).

## Order Service

- **Responsibilities:** checkout **saga orchestrator** (`GetBooks` → `ReserveStock` → `ProcessPayment` → `CommitStock` or compensation `ReleaseStock`), order status machine and history, `Idempotency-Key` handling, payment retry, cancellation with stock return and refund, admin status changes, transactional outbox + relay.
- **Owned data:** `orders`, `order_items`, `order_status_history`, `outbox_events` in `order_db`. Stores a snapshot of titles, prices, customer email/name and shipping address, so it never needs to ask other services about old orders. Never stores the card number.
- **Publishes:** `order.confirmed`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled` through the outbox.
- **Calls:** Product and Payment over gRPC with timeouts, retries (only on `UNAVAILABLE`/`DEADLINE_EXCEEDED`) and a circuit breaker per target ([ROADMAP §5.3](../../ROADMAP.md#53-fault-tolerance-policies)). Exposes `circuit_breaker_state{service,target}`.
- **Depends on:** PostgreSQL (ready check). RabbitMQ is not in the ready check: events wait in the outbox.
- **Contract:** [order.yaml](../api/openapi/order.yaml).

## Payment Service (Go)

- **Responsibilities:** simulated card payments with idempotency keys, full refunds, append-only payment ledger, payment simulator (test cards + runtime modes `normal`, `always_fail`, `timeout`, `flaky`, `down`), owner/admin payment lookups.
- **Owned data:** `payments`, `payment_events`, `simulation_config` in `payment_db`. Stores only the last 4 card digits.
- **gRPC server** `payment.v1.PaymentService`: `ProcessPayment`, `RefundPayment`, `GetPayment`. Honours client deadlines; returns `FAILED_PRECONDITION` for business failures and `UNAVAILABLE` for technical ones.
- **Publishes / consumes:** nothing.
- **Depends on:** PostgreSQL (ready check).
- **Team:** core by Hossein (Phase 4); simulator and admin API by Mahdieh ([Track M](../team-tasks/mahdieh-payment.md)).
- **Contracts:** [payment.yaml](../api/openapi/payment.yaml), [payment.proto](../../proto/payment/v1/payment.proto).

## Notification Service

- **Responsibilities:** consume events, render **Persian** templates (RTL HTML emails, Jalali dates in Tehran time, prices in Toman), send email over SMTP (Mailpit locally) and SMS through a mock adapter, idempotent processing, one retry queue + DLQ, notification history, admin resend.
- **Owned data:** `notifications` in `notification_db` (unique `(eventId, channel)`, deleted after 90 days).
- **Consumes:** `user.registered`, `order.confirmed`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled` from `notification.q`.
- **Depends on:** MongoDB and RabbitMQ (ready check). SMTP is protected by a 5 s timeout, the retry queue and a circuit breaker. Delivery rules: [ADR-0017](../adr/0017-notification-delivery.md).
- **Contract:** [notification.yaml](../api/openapi/notification.yaml), [asyncapi.yaml](../api/asyncapi.yaml).

## Web app

- **Responsibilities:** Persian, right-to-left storefront and admin panel; Route Handlers as a small BFF that stores tokens in httpOnly cookies; maps API problem types and field error codes to Persian messages; formats dates (Jalali, Asia/Tehran) and prices (Toman, Persian digits).
- **Owned data:** none (cart in the browser's local storage).
- **Calls:** every REST API through Kong (`API_URL`). The browser uses `/bff/*` on the web app, never `/api/*` ([ADR-0016](../adr/0016-web-foundation-and-bff.md)).
- **Team:** built by Hossein (Phase 8); admin Books & Orders by Parisa ([Track P](../team-tasks/parisa-admin-panel.md)).

## Gateway routes

Kong (DB-less, [`kong.yml`](../../deploy/compose/kong.yml), [ADR-0018](../adr/0018-gateway-in-compose.md)) routes by path prefix and removes `/api`. JWT is checked by Kong on protected routes **and** again by each service (defence in depth); public routes are listed below.

| Gateway path | Service | Upstream path | Public (no JWT) |
|---|---|---|---|
| `/api/auth/*` | user-service:4001 | `/auth/*` | register, login, refresh |
| `/api/users/*` | user-service:4001 | `/users/*` | — |
| `/api/admin/users*` | user-service:4001 | `/admin/users*` | — |
| `/api/books*` | product-service:4002 | `/books*` | `GET` only |
| `/api/categories` | product-service:4002 | `/categories` | yes |
| `/api/orders*` | order-service:4003 | `/orders*` | — |
| `/api/admin/orders*` | order-service:4003 | `/admin/orders*` | — |
| `/api/payments*` | payment-service:4004 | `/payments*` | — |
| `/api/admin/simulation` | payment-service:4004 | `/admin/simulation` | — |
| `/api/notifications/*` | notification-service:4005 | `/notifications/*` | — |
| `/api/admin/notifications*` | notification-service:4005 | `/admin/notifications*` | — |
| `/` (everything else) | web:3000 | `/` | yes |

Kong also limits logins (20 per minute and customer address) and bodies (100 KB), and sets `X-Request-ID`.

Not routed (404): unknown `/api/*` paths, `/health/*`, `/metrics`. Not reachable from outside: gRPC ports 5002/5004, databases, RabbitMQ.

## Who calls whom

| Caller → callee | Style | Timeout / retry / breaker |
|---|---|---|
| Browser → Kong → services | REST/JSON over HTTPS | Kong rate limiting on login |
| Order → Product | gRPC (`GetBooks`, `ReserveStock`, `CommitStock`, `ReleaseStock`) | 1 s, 3 attempts, breaker |
| Order → Payment | gRPC (`ProcessPayment`, `RefundPayment`) | 2 s, 3 attempts with the same idempotency key, breaker (5 failures, half-open after 15 s) |
| Order → RabbitMQ | AMQP via outbox relay | unlimited retries with backoff; events wait in `order_db` |
| User → RabbitMQ | AMQP, direct publish | best effort, logged on failure |
| RabbitMQ → Notification | AMQP consumer, manual ack | retry queue (30 s, 5 attempts) → DLQ |
| Notification → SMTP | SMTP | 5 s, breaker |
| Product → Redis | RESP | 100 ms, breaker, bypass on failure |
