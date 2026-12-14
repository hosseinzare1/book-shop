# PostgreSQL databases

Three databases on one PostgreSQL 18 server, one login each. Types: `uuid` keys (default `uuidv7()`), `timestamptz` times, `bigint` money in whole rials. Exports of the diagrams: [`img/`](img/).

## user_db

Owner: **User Service** (Prisma). Login `user_svc`.

<!-- diagram: erd-user-db -->
```mermaid
erDiagram
    users ||--o{ addresses : "has (max 10)"
    users ||--o{ refresh_tokens : "has"

    users {
        uuid id PK "default uuidv7()"
        citext email UK "case-insensitive unique"
        text password_hash "argon2id"
        varchar full_name "2-100 chars"
        varchar phone "nullable, +989xxxxxxxxx"
        text role "customer | admin"
        timestamptz created_at
        timestamptz updated_at
    }
    addresses {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        varchar recipient_name
        varchar phone "+989xxxxxxxxx"
        varchar province
        varchar city
        varchar line1
        varchar line2 "nullable"
        char postal_code "10 digits"
        char country "default IR"
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK "ON DELETE CASCADE"
        char token_hash UK "sha-256 hex of the token"
        timestamptz expires_at "7 days"
        timestamptz revoked_at "nullable"
        timestamptz created_at
    }
```

| Constraint / index | Purpose |
|---|---|
| `users.email` unique (`citext`) | one account per email, case-insensitive |
| `CHECK (role IN ('customer','admin'))` | valid roles only |
| `CHECK (phone ~ '^\+989[0-9]{9}$')` on users and addresses | Iranian mobile format |
| `CHECK (postal_code ~ '^[0-9]{10}$')` | Iranian postal code |
| unique `addresses (user_id) WHERE is_default` | at most one default address per user |
| index `addresses (user_id)`, `refresh_tokens (user_id)` | lookups by user |
| `refresh_tokens.token_hash` unique | find a token by its hash; the raw token is never stored |

Notes: the "max 10 addresses" rule is checked in the service. A refresh is a rotation: the old row gets `revoked_at`, a new row is inserted. A password change revokes all of a user's tokens. Expired tokens are deleted by a daily cleanup job.

## order_db

Owner: **Order Service** (Prisma). Login `order_svc`.

<!-- diagram: erd-order-db -->
```mermaid
erDiagram
    orders ||--|{ order_items : "contains"
    orders ||--|{ order_status_history : "tracks"
    orders ||--o{ outbox_events : "emits"

    orders {
        uuid id PK "default uuidv7()"
        uuid user_id "from JWT sub (no FK: other service)"
        varchar customer_email "snapshot from JWT"
        varchar customer_name "snapshot from JWT"
        varchar customer_phone "nullable, from shipping address"
        text status "PENDING ... CANCELLED"
        bigint total_minor "whole rials"
        char currency "IRR"
        jsonb shipping_address "snapshot"
        varchar idempotency_key "unique per user"
        char request_hash "sha-256 of the request body"
        uuid payment_id "nullable, latest payment"
        text payment_status "nullable"
        text payment_failure_code "nullable"
        int payment_attempts "default 0"
        int version "optimistic lock"
        timestamptz created_at
        timestamptz updated_at
    }
    order_items {
        uuid id PK
        uuid order_id FK "ON DELETE CASCADE"
        uuid book_id "no FK: product_db"
        varchar title_snapshot
        bigint unit_price_minor
        int quantity "1-10"
    }
    order_status_history {
        uuid id PK
        uuid order_id FK
        text from_status "nullable"
        text to_status
        varchar reason "nullable"
        timestamptz at
    }
    outbox_events {
        uuid id PK "= event id (UUIDv7)"
        uuid aggregate_id "order id"
        text type "order.confirmed ..."
        jsonb payload "full event envelope"
        timestamptz created_at
        timestamptz published_at "nullable"
        int attempts "default 0"
        text last_error "nullable"
    }
```

| Constraint / index | Purpose |
|---|---|
| unique `orders (user_id, idempotency_key)` | the same checkout request can never create two orders |
| `CHECK (status IN (...8 statuses...))` | valid statuses only; transitions are checked in the service (transition table) |
| `CHECK (currency = 'IRR')`, `CHECK (total_minor >= 0)` | money rules |
| index `orders (user_id, created_at DESC)` | "my orders", newest first |
| index `orders (status, created_at DESC)` | admin list filtered by status |
| index `order_items (order_id)`, `order_status_history (order_id, at)` | order detail and timeline |
| partial index `outbox_events (created_at) WHERE published_at IS NULL` | the relay finds unpublished events fast |

**Outbox:** every status change that emits an event runs `UPDATE orders ... WHERE version = $v` + `INSERT order_status_history` + `INSERT outbox_events` in **one transaction**. The relay selects unpublished rows with `FOR UPDATE SKIP LOCKED` (safe with several replicas), publishes with publisher confirms, then sets `published_at`. Published rows older than 7 days are deleted.

**No foreign keys to other services:** `user_id` and `book_id` refer to data in other databases, so they are plain UUIDs. The order keeps snapshots (email, name, titles, prices, address) and never needs to look them up again.

## payment_db

Owner: **Payment Service** (Go: goose migrations, sqlc queries). Login `payment_svc`.

<!-- diagram: erd-payment-db -->
```mermaid
erDiagram
    payments ||--|{ payment_events : "ledger"

    payments {
        uuid id PK "default uuidv7()"
        uuid order_id "no FK: order_db"
        uuid user_id "owner, for REST access checks"
        varchar idempotency_key UK "orderId:attempt"
        char request_hash "sha-256 of order_id + amount"
        bigint amount_minor "whole rials, > 0"
        char currency "IRR"
        text status "PROCESSING | SUCCEEDED | DECLINED | FAILED | REFUNDED"
        text method "card"
        char card_last4 "never the full number"
        text failure_code "nullable"
        text failure_reason "nullable"
        timestamptz created_at
        timestamptz updated_at
        timestamptz refunded_at "nullable"
    }
    payment_events {
        uuid id PK
        uuid payment_id FK
        text type "created | succeeded | declined | failed | refunded"
        jsonb data "simulator outcome, mode, latency"
        timestamptz at
    }
    simulation_config {
        smallint id PK "always 1 (single row)"
        text mode "normal | always_fail | timeout | flaky | down"
        numeric failure_rate "0.00-1.00"
        int latency_ms "0-10000"
        int jitter_ms "0-5000"
        uuid updated_by "nullable, admin user id"
        timestamptz updated_at
    }
```

| Constraint / index | Purpose |
|---|---|
| `payments.idempotency_key` unique | two concurrent duplicates cannot both charge: the second insert fails and reads the first |
| `CHECK (status IN (...))`, `CHECK (amount_minor > 0)`, `CHECK (currency = 'IRR')`, `CHECK (card_last4 ~ '^[0-9]{4}$')` | data rules |
| index `payments (order_id)`, `payments (user_id)` | `GET /payments?orderId=`, owner checks |
| index `payment_events (payment_id, at)` | ledger per payment |
| `GRANT INSERT, SELECT` only on `payment_events` | the ledger is append-only, even for the service itself |
| `simulation_config`: `CHECK (id = 1)` and range checks | one config row; values match the API limits |

`simulation_config` is used by Track M (task M2). If the row does not exist, the service uses the `PAYMENT_SIM_*` environment defaults.
