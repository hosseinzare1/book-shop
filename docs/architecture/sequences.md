# Sequence diagrams

The main runtime flows. Paths are shown as the client calls them through Kong (`/api/...`); Kong removes `/api` before forwarding. Contracts: [OpenAPI](../api/openapi/), [proto](../../proto/), [AsyncAPI](../api/asyncapi.yaml). Exports: [`img/`](img/).

1. [Register and log in](#1-register-and-log-in)
2. [Browse and search](#2-browse-and-search)
3. [Checkout — success](#3-checkout--success)
4. [Checkout — payment declined](#4-checkout--payment-declined)
5. [Circuit breaker opens](#5-circuit-breaker-opens)
6. [Notification retry and dead-letter queue](#6-notification-retry-and-dead-letter-queue)

## 1. Register and log in

The web app's server side (BFF) calls the APIs and keeps the tokens in httpOnly cookies, so JavaScript in the page never sees them.

<!-- diagram: seq-register-login -->
```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant W as Web (BFF)
    participant G as Kong
    participant U as User Service
    participant DB as user_db
    participant Q as RabbitMQ
    participant N as Notification

    C->>W: Fill in the Persian sign-up form
    W->>G: POST /api/auth/register {email, password, fullName, phone}
    G->>U: POST /auth/register (public route)
    U->>U: validate, argon2id hash
    U->>DB: INSERT users (email is citext UNIQUE)
    alt email already exists
        U-->>W: 409 problem+json (email-taken)
        W-->>C: Persian error message (mapped from the problem type)
    else created
        U->>DB: INSERT refresh_tokens (sha-256 hash)
        U->>Q: publish user.registered (direct, no outbox)
        U-->>W: 201 {user, accessToken (RS256, 15 min), refreshToken}
        W-->>C: Set httpOnly cookies, redirect to the shop
        Q-->>N: deliver user.registered
        N->>N: send Persian welcome email
    end

    Note over C,U: Later: log in, then refresh
    C->>W: Log in
    W->>G: POST /api/auth/login (rate-limited)
    G->>U: POST /auth/login
    U->>DB: find user, verify argon2id hash
    U-->>W: 200 tokens (or 401 invalid-credentials)
    W->>G: (access token expired) POST /api/auth/refresh {refreshToken}
    G->>U: POST /auth/refresh
    U->>DB: revoke old token, store new one (rotation)
    U-->>W: 200 new token pair
```

## 2. Browse and search

Catalog reads are public and cached (cache-aside). If Redis fails, Product reads MongoDB directly (100 ms timeout + circuit breaker).

<!-- diagram: seq-browse-search -->
```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant W as Web
    participant G as Kong
    participant P as Product Service
    participant R as Redis
    participant M as product_db

    C->>W: Search "dune", category science-fiction
    W->>G: GET /api/books?q=dune&category=science-fiction&page=1
    G->>P: GET /books?... (public, no JWT)
    P->>R: GET search key (first pages only)
    alt cache hit
        R-->>P: cached page
    else miss or Redis unavailable
        P->>M: text search + filters, sorted, paged
        M-->>P: books + total
        P-)R: SET page (short TTL, ignored if Redis is down)
    end
    P-->>W: 200 {items, page, limit, total}
    W-->>C: Persian results page (Toman prices, Persian digits)

    C->>W: Open a book
    W->>G: GET /api/books/{id}
    G->>P: GET /books/{id}
    P->>R: GET book:{id}
    alt hit
        R-->>P: book
    else miss
        P->>M: findOne({_id, deletedAt: null})
        P-)R: SET book:{id}
    end
    P-->>W: 200 book (or 404 not-found)
```

## 3. Checkout — success

Order Service orchestrates the saga. Stock is reserved before payment so two customers can never buy the last copy; the order row and the `order.confirmed` event are committed in one transaction (outbox).

<!-- diagram: seq-checkout-success -->
```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant G as Kong
    participant O as Order Service
    participant ODB as order_db
    participant P as Product (gRPC)
    participant Pay as Payment (Go, gRPC)
    participant Q as RabbitMQ
    participant N as Notification

    C->>G: POST /api/orders (JWT, Idempotency-Key, items, address, card)
    G->>O: forward (JWT verified)
    O->>ODB: idempotency check (user_id, key)
    O->>P: GetBooks(book_ids)
    P-->>O: titles + current prices
    O->>ODB: INSERT order PENDING + items (price snapshot)
    O->>P: ReserveStock(order_id, items)
    P-->>O: RESERVED (expires in 5 min)
    O->>ODB: status STOCK_RESERVED
    O->>Pay: ProcessPayment(order_id, user_id, total, card, key "order_id:1") [2 s deadline]
    Pay->>Pay: simulator: card 4242… → success, store last4 only
    Pay-->>O: payment SUCCEEDED
    O->>P: CommitStock(order_id)
    P-->>O: COMMITTED
    O->>ODB: one transaction: status CONFIRMED + history + outbox(order.confirmed)
    O-->>C: 201 Order (CONFIRMED)
    loop outbox relay (every second, FOR UPDATE SKIP LOCKED)
        O->>ODB: read unpublished events
        O->>Q: publish order.confirmed (publisher confirm)
        O->>ODB: mark published
    end
    Q-->>N: deliver order.confirmed
    N->>N: dedupe (eventId, channel), render Persian template
    N->>N: send email (+ SMS if phone), store history, ack
```

## 4. Checkout — payment declined

A **business** failure: the bank said no. Order does not retry; it compensates by releasing the stock. The customer can pay again with another card.

<!-- diagram: seq-checkout-declined -->
```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant O as Order Service
    participant ODB as order_db
    participant P as Product (gRPC)
    participant Pay as Payment (gRPC)
    participant Q as RabbitMQ
    participant N as Notification

    C->>O: POST /orders (card 4000000000000002)
    O->>P: GetBooks + ReserveStock
    P-->>O: RESERVED
    O->>Pay: ProcessPayment(...)
    Pay->>Pay: simulator → card_declined, store DECLINED payment
    Pay-->>O: FAILED_PRECONDITION (error-reason card_declined)
    Note over O: business error → no retry, breaker not affected
    O->>P: ReleaseStock(order_id) (compensation)
    P-->>O: RELEASED
    O->>ODB: one transaction: PAYMENT_FAILED (card_declined) + outbox(order.payment_failed)
    O-->>C: 402 problem+json (payment-declined, orderId)
    O-)Q: relay publishes order.payment_failed
    Q-->>N: deliver → Persian "payment failed, try again" email

    Note over C,O: Customer retries with another card
    C->>O: POST /orders/{id}/pay (card 4242…)
    O->>P: ReserveStock(order_id) (RELEASED → reserved again)
    O->>Pay: ProcessPayment(..., key "order_id:2")
    Pay-->>O: SUCCEEDED
    O->>P: CommitStock
    O->>ODB: CONFIRMED + outbox(order.confirmed)
    O-->>C: 200 Order (CONFIRMED)
```

## 5. Circuit breaker opens

A **technical** failure: Payment Service is down (stopped, or simulator mode `down`/`timeout`). Order retries 3 times with backoff; after 5 consecutive failed calls the breaker opens and later checkouts fail fast without calling Payment at all.

<!-- diagram: seq-circuit-breaker -->
```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant O as Order Service
    participant CB as Retry + breaker (cockatiel)
    participant P as Product (gRPC)
    participant Pay as Payment (gRPC)

    C->>O: POST /orders
    O->>P: GetBooks + ReserveStock → RESERVED
    O->>CB: ProcessPayment
    CB->>Pay: attempt 1 (2 s deadline)
    Pay--xCB: UNAVAILABLE
    CB->>Pay: attempt 2 after ~200 ms (+ jitter), same idempotency key
    Pay--xCB: UNAVAILABLE
    CB->>Pay: attempt 3 after ~400 ms (+ jitter)
    Pay--xCB: DEADLINE_EXCEEDED
    CB-->>O: failed (failure counted)
    O->>P: ReleaseStock (compensation)
    O->>O: PAYMENT_FAILED (payment_unavailable) + outbox(order.payment_failed)
    O-->>C: 503 payment-unavailable, Retry-After: 15, orderId

    Note over CB: 5 consecutive failed calls (each after its retries) → OPEN<br/>circuit_breaker_state{target="payment"} = 1, alert fires
    C->>O: POST /orders (another customer)
    O->>P: GetBooks + ReserveStock → RESERVED
    O->>CB: ProcessPayment
    CB-->>O: BrokenCircuitError (no call to Payment)
    O->>P: ReleaseStock
    O-->>C: 503 payment-unavailable in milliseconds (fail fast)

    Note over CB: after 15 s → HALF-OPEN: one trial call
    O->>CB: ProcessPayment (next checkout)
    CB->>Pay: trial call
    alt Payment is back
        Pay-->>CB: SUCCEEDED
        Note over CB: CLOSED again, gauge = 0
        O-->>C: 201 CONFIRMED
    else still down
        Pay--xCB: UNAVAILABLE
        Note over CB: OPEN for another 15 s
    end
```

## 6. Notification retry and dead-letter queue

At-least-once delivery means duplicates are possible, so the consumer is idempotent. A failing SMTP server never blocks the queue: the message waits in a delay queue and comes back.

<!-- diagram: seq-notification-retry-dlq -->
```mermaid
sequenceDiagram
    autonumber
    participant X as bookshop.events (topic)
    participant Q as notification.q
    participant N as Notification Service
    participant DB as notification_db
    participant S as SMTP
    participant R as notification.retry (TTL 30 s)
    participant D as notification.dlq

    X->>Q: order.confirmed (routing key matches order.*)
    Q->>N: deliver (manual ack, prefetch 10), x-attempt missing = 1
    N->>DB: claim (eventId, channel=email): RETRYING + 20 s lease
    alt already SENT (duplicate delivery)
        N->>Q: ack, do nothing
    else another worker holds the lease
        N->>R: republish with the same x-attempt, then ack
    else new or retrying
        N->>S: send Persian email (5 s timeout)
        alt sent
            S-->>N: 250 OK
            N->>DB: status SENT, sentAt
            N->>Q: ack
        else SMTP error, attempt < 5
            S--xN: timeout
            N->>DB: status RETRYING, error
            N->>R: republish with x-attempt + 1
            N->>Q: ack
            Note over R: after 30 s the message dead-letters<br/>back to notification.q
            R->>Q: same message, x-attempt = 2
        else SMTP error on attempt 5
            N->>DB: status FAILED
            N->>D: publish to DLQ
            N->>Q: ack
            Note over D: alert "DLQ not empty"<br/>admin can POST /admin/notifications/{id}/resend
        end
    end
    Note over Q,D: A message that cannot be parsed is rejected<br/>(requeue=false) and dead-lettered straight to notification.dlq
```
