# Architecture

Phase 1 design of BookShop (Part 1 of the assignment). Frozen at tag `v0.1.0-design`.

| Document | Contents |
|---|---|
| [c4.md](c4.md) | C4 level 1 (system context) and level 2 (containers) |
| [deployment.md](deployment.md) | Docker Compose, Minikube and online server deployment views |
| [sequences.md](sequences.md) | Register/login, browse/search, checkout success, payment declined, circuit breaker, notification retry/DLQ |
| [services.md](services.md) | Per service: responsibilities, owned data, events, dependencies; gateway routes |
| [../api/](../api/README.md) | REST (OpenAPI), gRPC (proto) and event (AsyncAPI) contracts, error catalogue |
| [../database/](../database/README.md) | ER diagrams, MongoDB schemas, SQL vs NoSQL justification |
| [../adr/](../adr/README.md) | Architecture Decision Records |

Diagrams are Mermaid, so GitHub renders them in place. `make diagrams` exports every marked diagram to SVG and PNG in each folder's `img/` (needs only Docker).

## Assignment Part 1 → files

| Brief asks for | Where |
|---|---|
| Architecture diagram | [c4.md](c4.md), [deployment.md](deployment.md), exports in [img/](img/) |
| Service design (responsibilities, communication) | [services.md](services.md), [sequences.md](sequences.md), [ROADMAP §4–§5](../../ROADMAP.md#4-service-catalog) |
| API contracts | [OpenAPI specs](../api/openapi/) (Swagger UI on <http://localhost:8081>), [gRPC protos](../../proto/), [AsyncAPI](../api/asyncapi.yaml) |
| Database schema | [docs/database/](../database/README.md) |
| Design decisions | [ADRs 0004–0011](../adr/README.md) |

## Changes from the ROADMAP

Phase 1 turned the roadmap's sketch (§2, §4, §5) into exact contracts. Where the contracts refine or change it, ROADMAP §4/§5 were updated to match, and the change is recorded here.

| # | Area | Roadmap said | Design now says | Why |
|---|---|---|---|---|
| 1 | Money | integer minor units + ISO 4217 currency | **IRR only**; `amountMinor` holds **whole rials** (ISO gives IRR 2 decimals, unused in practice) | Iranian shop; whole rials keep numbers readable. The `currency` field stays for the format and future currencies. |
| 2 | Language | not specified | Website, emails and SMS in **Persian** (RTL, Jalali dates in Asia/Tehran, prices in Toman). APIs, events and logs stay English; clients translate stable codes | Persian audience; English contracts keep services simple ([ADR-0011](../adr/0011-persian-ui-and-localization-boundaries.md)) |
| 3 | Errors | `errors: [{field, message}]` | Field errors also carry a stable **`code`**; `400` = unreadable request, `422` = invalid fields; catalogue of problem `type` slugs | The Persian UI maps codes to messages instead of parsing English text |
| 4 | Customer data | generic address fields | Iranian formats: mobile `+989xxxxxxxxx` (E.164), 10-digit postal code, `country` default `IR`; addresses add `recipient_name`, `phone`, `province` | Iranian addresses need a province and a contact phone for delivery |
| 5 | Card data | `ProcessPayment(order_id, amount, currency, method, idempotency_key)` | `POST /orders` and `POST /orders/{id}/pay` take `payment.cardNumber`; Order passes it in gRPC `card_number` and never stores or logs it; Payment stores last 4 only | The test card number decides the simulated outcome, so it has to reach Payment |
| 6 | Payment owner | `payments` without a user | gRPC `ProcessPayment.user_id` and `payments.user_id` | `GET /payments/{id}` must check the owner |
| 7 | Payment statuses | not specified | `PROCESSING`, `SUCCEEDED`, `DECLINED` (business, final), `FAILED` (technical, same key may retry), `REFUNDED`; idempotency key `<orderId>:<attempt>` | Order retries technical failures with the same key; a payment retry by the customer uses a new attempt number |
| 8 | Product update | `PUT / PATCH /books/:id` | `PATCH` only | One way to update; matches Track P |
| 9 | Stock adjustment | `PATCH /books/:id/stock` | body `{ delta, reason? }`; `409 insufficient-stock` if it would go negative | An atomic increment cannot overwrite a concurrent change |
| 10 | Categories | `GET /categories`, categories as strings on books | Small seeded `categories` collection (`_id` = slug, Persian `name`); books store slugs; no category CRUD | Persian display names need a home; no admin UI needed |
| 11 | Stock reservations | idempotent by `order_id` | `ReserveStock` on a `RELEASED` reservation reserves again (payment retry); `ReleaseStock` on a `COMMITTED` one returns the copies (cancel after payment); TTL 5 min; business errors carry `error-reason` metadata | Needed for payment retry and cancellation |
| 12 | Order request | not specified | Shipping address sent **inline**; `customerEmail`/`customerName` from the JWT; contact phone from the address; `orders` adds `customer_name`, `payment_status`, `payment_failure_code`, `payment_attempts`, `request_hash` | Order never calls User Service; admin pages show payment status without another call |
| 13 | Idempotency | `Idempotency-Key` on `POST /orders` | Same key + same body → `200` with the current order and `Idempotent-Replayed: true`; different body → `422 idempotency-key-reuse`; still running → `409 request-in-progress`. `POST /orders/{id}/pay` needs no key (status machine + optimistic lock stop a double charge) | Simple replay without storing response bodies |
| 14 | Cancellation | owner/admin, refund if paid | Allowed from `PAYMENT_FAILED` and `CONFIRMED` only; if the refund cannot be made the order stays `CONFIRMED` (`503 refund-unavailable`). If `CommitStock` fails after payment (reservation expired) Order refunds and cancels with reason `reservation_expired` | Matches Track P's buttons; never "cancelled but not refunded" |
| 15 | Auth tokens | access + simple refresh token | Register returns tokens (auto-login); refresh tokens are **rotated** on every refresh | Better UX; rotation limits a stolen refresh token |
| 16 | Notifications | email + mock SMS | SMS only for `order.confirmed` and `order.shipped`; resend only `FAILED`; records kept 90 days; unparseable messages go straight to the DLQ | Keeps SMS meaningful; clear resend rule |
| 17 | Stub generation | `buf.gen.yaml` (ts-proto + Go) | One template per consumer (`proto/buf.gen.{order,product,payment}.yaml`); local plugins pinned by version (`npx ts-proto@…`, `go run …@…`); stubs committed in each service from Phase 3 on | Each service gets only the stubs it needs; the Buf registry rejects anonymous remote-plugin requests; teammates need no buf |
| 18 | ADR numbers | 0011 = cloud provider (Phase 9b) | 0011 = Persian UI and localization; cloud provider moves to **0012** | New decision taken in Phase 1 |
