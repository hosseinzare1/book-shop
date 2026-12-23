# API contracts

BookShop has three kinds of contract. Each service owns its own; services share only these files, never code.

| Contract | Format | Files | Who uses it |
|---|---|---|---|
| External REST APIs (browser / web BFF → services, through Kong) | OpenAPI 3.1 | [`openapi/`](openapi/) — one file per service | web app, Swagger UI, e2e tests |
| Internal synchronous calls (Order → Product, Order → Payment) | Protocol Buffers + gRPC | [`/proto`](../../proto/) | order, product and payment services |
| Asynchronous events (User/Order → Notification) | AsyncAPI 3.0 | [`asyncapi.yaml`](asyncapi.yaml) | user, order and notification services |

> **Design-first, then code-first ([ADR-0010](../adr/0010-design-first-then-code-first-openapi.md)).** The files here were written by hand in Phase 1 and frozen at tag `v0.1.0-design` (the Part 1 deliverable). From Phase 2 on, each service *generates* its OpenAPI file from code and commits it here, replacing the design file. Differences from the design are explained in the final report.

Browse all five REST specs in **Swagger UI**: `make up`, then <http://localhost:8081>.
Lint everything: `make lint-api` (Redocly + AsyncAPI) and `make proto` (buf).

## Base URLs

| Through the gateway | Direct, local development, after `make debug-ports` |
|---|---|
| `http://localhost:8000/api/...` | `http://localhost:4001` (user) · `4002` (product) · `4003` (order) · `4004` (payment) · `4005` (notification) |

Kong removes the `/api` prefix, so `GET /api/books` reaches Product Service as `GET /books`. The specs list both servers. Route table: [services.md](../architecture/services.md#gateway-routes).

## Conventions every REST API follows

| Topic | Rule |
|---|---|
| Paths | plural nouns, kebab-case: `/books`, `/admin/orders/{id}/status` |
| JSON | `camelCase` fields; `null` for "known to be empty", field absent only in PATCH bodies |
| IDs | UUID strings (lowercase, UUIDv7 preferred) |
| Money | `{ "amountMinor": 4500000, "currency": "IRR" }`. Only `IRR` is allowed; `amountMinor` is **whole rials** (see below) |
| Time | UTC, ISO-8601 with `Z`: `2026-12-08T14:03:00.123Z` |
| Auth | `Authorization: Bearer <access token>` (JWT, RS256, 15 min) — see [JWT](#jwt-access-token) |
| Pagination | query `page` (from 1, default 1) and `limit` (1–100, default 20); response `{ "items": [...], "page": 1, "limit": 20, "total": 137 }` |
| Request ID | send `X-Request-ID` (any string ≤ 128 chars) or the service creates one; it is echoed in the response and in every log line |
| Idempotency | `POST /orders` requires an `Idempotency-Key` header (8–64 chars, a UUID is ideal) |
| Errors | RFC 9457 `application/problem+json` (below) |
| Health | `GET /health/live`, `GET /health/ready`, `GET /metrics` on every service, **not** routed through the gateway |

### Money in Iranian rials

The shop sells in Iranian rials only (`IRR`). ISO 4217 gives IRR two decimal places, but rials have no subunit in practice, so **`amountMinor` holds whole rials**: a 4,500,000-rial book is `{"amountMinor": 4500000, "currency": "IRR"}`. The `currency` field stays so the format matches the convention in `CLAUDE.md` and could support more currencies later. The web app and emails show prices in **Toman** (rials ÷ 10) with Persian digits; APIs never do.

### Language

APIs, gRPC, events and logs are in **English**. The website, emails and SMS are in **Persian** ([ADR-0011](../adr/0011-persian-ui-and-localization-boundaries.md)). Clients never show the API's English text to users: they translate the stable `type` of a problem and the `code` of each field error (tables below).

### Customer data formats (Iran)

| Field | Format | Example |
|---|---|---|
| Mobile phone | E.164, Iranian mobile: `^\+989\d{9}$` | `+989121234567` |
| Postal code | 10 digits: `^\d{10}$` | `1968913111` |
| Country | ISO 3166-1 alpha-2, default `IR` | `IR` |
| Province / city | free text (Persian or English) | `تهران` / `Tehran` |

## Errors (RFC 9457 Problem Details)

Every non-2xx response has `Content-Type: application/problem+json`:

```json
{
  "type": "https://bookshop.example/problems/validation-error",
  "title": "Validation failed",
  "status": 422,
  "detail": "The request body has 1 invalid field.",
  "instance": "/orders",
  "requestId": "4b1f0c7e-1d2a-4c55-9c1b-0b6f0b7e9a11",
  "errors": [{ "field": "items[0].quantity", "code": "too_large", "message": "must be at most 10" }]
}
```

- `400` = the request could not be read (bad JSON, missing required header). `422` = it was read but fields are invalid; only these two carry `errors`.
- Some problems add one extension field, e.g. `orderId` on checkout failures and `retryAfterSeconds` on `503`.
- Never stack traces, SQL or internal hostnames.

### Problem types

`type` = `https://bookshop.example/problems/<slug>`. Clients switch on the slug.

| Slug | Status | Used by | Meaning |
|---|---|---|---|
| `malformed-request` | 400 | all | body is not valid JSON, or a required header is missing |
| `validation-error` | 422 | all | one or more fields invalid (see `errors`) |
| `unauthorized` | 401 | all | missing, invalid or expired access token |
| `forbidden` | 403 | all | valid token, wrong role |
| `not-found` | 404 | all | resource does not exist, or belongs to someone else |
| `rate-limited` | 429 | user (login), gateway | too many requests; see `Retry-After` |
| `service-unavailable` | 503 | gateway, web | the service did not answer; try again later |
| `internal-error` | 500 | all | unexpected error (details only in logs, find them by `requestId`) |
| `email-taken` | 409 | user | an account with this email exists |
| `invalid-credentials` | 401 | user | wrong email or password |
| `invalid-refresh-token` | 401 | user | refresh token unknown, expired or revoked |
| `cannot-change-own-role` | 409 | user | an admin tried to change their own role |
| `isbn-taken` | 409 | product | a book with this ISBN exists |
| `unknown-category` | 422 | product | a category slug does not exist |
| `insufficient-stock` | 409 | product | stock adjustment would make `available` negative |
| `out-of-stock` | 409 | order | not enough copies; the order is `REJECTED` |
| `book-unavailable` | 409 | order | a book in the cart no longer exists or was deleted |
| `payment-declined` | 402 | order | card declined or insufficient funds; the order is `PAYMENT_FAILED` and can be paid again |
| `invalid-card` | 422 | order | card number is not a valid test card number |
| `payment-unavailable` | 503 | order | Payment Service down, slow or circuit open; stock released, order `PAYMENT_FAILED`, retry later |
| `product-unavailable` | 503 | order | Product Service down or circuit open; nothing was charged |
| `invalid-status-transition` | 409 | order | the order's current status does not allow this action |
| `idempotency-key-reuse` | 422 | order | this `Idempotency-Key` was already used with a different body |
| `request-in-progress` | 409 | order | a request with this `Idempotency-Key` is still running |
| `refund-unavailable` | 503 | order | cancel needs a refund, but Payment Service is unavailable; order unchanged |
| `notification-not-resendable` | 409 | notification | only `FAILED` notifications can be resent |

### Field error codes

Each item in `errors` has `field` (JSON path), `code` (stable, below) and `message` (English, for developers).

| Code | Meaning |
|---|---|
| `required` | missing or empty |
| `invalid_type` | wrong JSON type |
| `invalid_format` | does not match the format (email, UUID, phone, postal code, ISBN, URL…) |
| `invalid_value` | not one of the allowed values |
| `too_short` / `too_long` | string or array length outside the limits |
| `too_small` / `too_large` | number outside the limits |
| `not_unique` | duplicate value inside the request (e.g. same book twice) |
| `incorrect` | value is wrong (e.g. `currentPassword`) |

## JWT access token

Issued only by User Service, signed with its RS256 private key. Kong and every service verify it with the public key (no call to User Service).

| Claim | Example | Meaning |
|---|---|---|
| `iss` | `bookshop-user-service` | issuer |
| `aud` | `bookshop` | audience |
| `sub` | `0193f8a2-…` | user ID |
| `email` | `sara@example.com` | used by Order for `customerEmail` |
| `name` | `Sara Ahmadi` | full name, used in emails |
| `role` | `customer` \| `admin` | authorization |
| `iat`, `exp` | | issued at, expires (15 min) |

The refresh token is an opaque random string (not a JWT), valid 7 days, stored hashed in `user_db`, rotated on every refresh and revoked on logout or password change.

## Test payments

Payment is simulated: no money moves. The card number decides the outcome (Payment Service stores only the last 4 digits; Order never stores or logs it). Card numbers are 13–19 digits, no spaces, and must pass the Luhn check.

| Card number | Outcome | gRPC code (Order ← Payment) | REST result (client ← Order) |
|---|---|---|---|
| `4242424242424242` and any other valid number | `success` | `OK` | `201`, order `CONFIRMED` |
| `4000000000000002` | `card_declined` | `FAILED_PRECONDITION` | `402 payment-declined` |
| `4000000000009995` | `insufficient_funds` | `FAILED_PRECONDITION` | `402 payment-declined` |
| `4000000000000119` | `processing_error` | `UNAVAILABLE` (Order retries) | `503 payment-unavailable` if all retries fail |
| `4000000000003220` | `timeout` (Payment sleeps 5 s) | `DEADLINE_EXCEEDED` at Order's 2 s deadline (retried) | `503 payment-unavailable` |

The admin **simulation mode** (`GET/PUT /admin/simulation` on Payment Service: `normal`, `always_fail`, `timeout`, `flaky`, `down`) can override these outcomes for the circuit-breaker demo. See [payment.yaml](openapi/payment.yaml) and [Track M](../team-tasks/mahdieh-payment.md).
