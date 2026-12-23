# Communication strategies and fault tolerance (Part 3)

How the BookShop services talk to each other, what happens when one of them fails, and the evidence. All output below comes from real runs of the local stack on 2026-12-23 and can be repeated with the commands shown.

## 1. Which style for which call

| Call | Style | Reason |
|---|---|---|
| Browser → Kong → web app and services | REST/JSON | Public, readable, supported by every client |
| Order → Product, Order → Payment | gRPC, synchronous | The customer waits for the answer (price, stock, payment), and the contract is checked in both languages |
| Order, User → Notification | RabbitMQ events, asynchronous | An email must never delay or fail an order |
| Any service ← user identity | no call at all | Kong and each service check the JWT with the public key, so User Service is not needed for every request |

**gRPC across languages.** [`product.proto`](../../proto/product/v1/product.proto) and [`payment.proto`](../../proto/payment/v1/payment.proto) are the only shared code. Order (TypeScript) and Payment (Go) use stubs generated from the same file, and CI rejects breaking changes. Status codes carry the meaning: `FAILED_PRECONDITION` is a business answer such as a declined card, `UNAVAILABLE` is a technical failure.

**One request, five programs.** The request ID travels through HTTP headers, gRPC metadata and event envelopes. One checkout sent with `X-Request-ID: report-trace-1` (shortened log lines):

```text
kong                  POST /api/orders 201                            61 ms
order-service         POST /orders 201                                55 ms
payment-service       /payment.v1.PaymentService/ProcessPayment OK     9 ms
order-service         event published  order.confirmed
notification-service  order.confirmed  channel=sms    attempt=1
notification-service  order.confirmed  channel=email  attempt=1
```

The customer had the answer after 61 ms. The email and SMS followed about 0.4 s later.

## 2. Timeouts, retries and circuit breakers

| Call | Timeout | Attempts | Circuit breaker | If it still fails |
|---|---|---|---|---|
| Order → Payment | 2 s | 3, with backoff and jitter | opens after 5 failed calls, trial call after 15 s | stock released, order `PAYMENT_FAILED`, HTTP 503 |
| Order → Product | 1 s | 3 | the same | HTTP 503, nothing charged |
| Product → Redis | 100 ms | 1 | yes | read MongoDB instead |
| Outbox → RabbitMQ | – | no limit | – | events wait in `order_db` |
| Notification → SMTP | 5 s | 5, 30 s apart | yes | dead-letter queue, status `FAILED` |

**Why these values.** A payment normally takes about 10 ms, so 2 s means something is wrong. Three attempts survive a short network problem and still answer the customer after about 6 s. Jitter keeps many clients from retrying at the same moment. After five failures in a row more calls only add waiting time and load, so the breaker answers at once. After 15 s one call may test whether Payment is back.

**Only technical failures are retried.** With the simulator in `down` mode, Payment logged three attempts with the same request ID. A declined card was called once:

```text
07:10:59.544  97503fec…  ProcessPayment  Unavailable
07:10:59.633  97503fec…  ProcessPayment  Unavailable
07:10:59.696  97503fec…  ProcessPayment  Unavailable

07:09:24.736  db4556e2…  ProcessPayment  FailedPrecondition
```

## 3. No lost events, no double effects

- **Outbox.** Order saves the new status and the event in one database transaction. A relay publishes it and marks it only after RabbitMQ confirmed it. If RabbitMQ is down, checkout continues.
- **At least once + idempotency.** A message can arrive twice. Notification stores each `(eventId, channel)` once and claims it before sending ([ADR-0017](../adr/0017-notification-delivery.md)).
- **Idempotency keys.** The same `Idempotency-Key` returns the same order. Payment has its own key per attempt, so a retry after a lost answer does not charge twice.
- **Saga.** If payment fails, Order releases the reserved stock. Reservations that nobody releases expire in Product after five minutes.

## 4. Chaos test: Payment is down

`./scripts/chaos/payment-outage.sh` stops the Payment container during checkouts:

```text
Breaker before the outage: closed
checkout 1: HTTP 503 payment-unavailable in 6.297151s, breaker closed
checkout 2: HTTP 503 payment-unavailable in 6.287225s, breaker closed
checkout 3: HTTP 503 payment-unavailable in 6.277781s, breaker closed
checkout 4: HTTP 503 payment-unavailable in 6.375443s, breaker closed
checkout 5: HTTP 503 payment-unavailable in 6.251674s, breaker open
checkout 6: HTTP 503 payment-unavailable in 0.046988s, breaker open
Stock is unchanged: 3 copies.
paying order 01a2a1bc-… again: HTTP 200 CONFIRMED, breaker closed
```

With the breaker open the answer took 0.05 s instead of 6.3 s. After Payment returned, the customer paid the same order. The Order Service log shows the full cycle:

```text
07:10:38.542  circuit changed  target=payment  state=Open
07:10:57.041  circuit changed  target=payment  state=HalfOpen
07:10:57.086  circuit changed  target=payment  state=Closed
```

Two more scripts by Mahdieh use the payment simulator, so no container stops: [`payment-down-mode.sh`](../../scripts/chaos/payment-down-mode.sh) opened the breaker on the fifth checkout and recovered. [`payment-flaky.sh`](../../scripts/chaos/payment-flaky.sh) lets half of all attempts fail: 8 of 10 checkouts still succeeded, because Order retries.

## 5. Chaos test: a message nobody can read

`./scripts/chaos/poison-notification.sh` publishes broken JSON as `order.confirmed`:

```text
notification.dlq before: 0
notification.dlq after:  1
notification.q: 0 waiting, notification.retry: 0 waiting
"unreadable message sent to the dead-letter queue"   correlationId=poison-1798009805
events_consumed_total{type="unknown",outcome="unreadable"} 1
```

The message is not retried, because reading it again cannot help. It does not block the queue, and an operator can look at it in `notification.dlq`.

## 6. The gateway

Kong ([`kong.yml`](../../deploy/compose/kong.yml)) is the only published entry point. It checks tokens, limits logins and body size, sets the request ID and answers 503 when a service is gone. Each service checks the token again. Decisions: [ADR-0007](../adr/0007-kong-gateway.md), [ADR-0018](../adr/0018-gateway-in-compose.md).

## 7. Automated tests

| Behaviour | Test |
|---|---|
| Breaker opens after five calls, skips work, probes again | Order: *opens only after five exhausted calls, skips work and probes again after cooldown* |
| Retries with the same key; no retry of a decline | Order: *retries twice with the same key and metadata*, *does not retry a decline* |
| Timeout cancels the call | Order: *cancels a hanging call at each two-second deadline* |
| Outbox keeps events | Order: *keeps unconfirmed events, then delivers the original ID and price snapshot* |
| Duplicate event, one email | Notification: *one event delivered several times at once sends one email* |
| Retry limit and DLQ | Notification: *gives up after 5 attempts (FAILED + DLQ); an admin resend delivers it* |
| Stock is never sold twice | Product: *50 orders race for 10 copies: exactly 10 win, stock never negative* |
| The whole story through Kong | [`tests/e2e/`](../../tests/e2e/): `make e2e` |

## 8. Limits

- A crash between a payment and saving its result can leave an order that a person must check ([ADR-0015](../adr/0015-order-checkout.md)).
- An email can be sent twice if the service dies between sending and saving.
- Each Order replica has its own breaker, and each Kong replica its own login counter.
