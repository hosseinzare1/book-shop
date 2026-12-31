# BookShop — Microservices Implementation Roadmap

> Course: **Scalable Systems** (MSc Computer Science) · Practical Assignment: *Design, Develop, and Deploy a Microservice-based Application*
> Domain: **Online Book Shop** · Team: 3 people (team size approved by the instructor) · Repository: one public Git monorepo (code + docs)
> Every phase below is sized for **one Claude Code session** (some are split into a/b). Start each session with the kickoff prompt in that phase.
> AI-assisted development is allowed by the university; it is disclosed in `docs/references.md` and the final report.

---

## Table of Contents

1. [Goals & Grading Strategy](#1-goals--grading-strategy)
2. [System Overview](#2-system-overview)
3. [Tech Stack Decisions (with reasons)](#3-tech-stack-decisions-with-reasons)
4. [Service Catalog](#4-service-catalog)
5. [Communication Design](#5-communication-design)
6. [Repository Layout](#6-repository-layout)
7. [Team Organization & Workflow](#7-team-organization--workflow)
8. [How to Run a Phase with Claude Code](#8-how-to-run-a-phase-with-claude-code)
9. [Phase Plan (0 → 14)](#9-phase-plan)
10. [Requirements Traceability Matrix](#10-requirements-traceability-matrix)
11. [Risks & Mitigations](#11-risks--mitigations)
12. [Decision Log](#12-decision-log)
13. [Progress Tracker](#13-progress-tracker)

---

## 1. Goals & Grading Strategy

| Part | Weight | What graders look for | Where we win the points |
|---|---|---|---|
| 1. Setup & Service Design | 10% | Architecture diagram, API contracts, DB schema | Phase 1: C4 diagrams, OpenAPI per service, `.proto` files, AsyncAPI for events, ER diagrams, ADRs |
| 2. Service Implementation | **40%** | Functional services, correct logic | Phases 2–6: five complete services with tests, validation, security |
| 3. Communication & Fault Tolerance | 15% | REST/gRPC, MQ, retries, circuit breakers | Phases 5–7: gRPC Order→Product/Payment, RabbitMQ Order→Notification, retries + breakers + timeouts + outbox + DLQ, chaos demo, comms report |
| 4. Containerization & Deployment | 20% | Docker, compose, K8s, ingress/gateway | Phases 7, 9: Dockerfiles, `docker-compose.yml`, Kustomize YAML, Kong Ingress, HPA on Minikube, a public demo server, demo video |
| 5. CI/CD & Monitoring | 10% | Working pipelines, monitoring, alerts | Phases 10–11: GitHub Actions build/test/deploy (kind test cluster → online server), Prometheus + Grafana + alerts, screenshots |
| 6. Testing & Reporting | 5% | Unit/integration tests, load test, report | Phases 12–13: Testcontainers integration tests, k6 load tests with results, final report ≤ 2000 words |

**Submission checklist (from the brief)** — all verified in Phase 13:

- [ ] GitHub repository with all code, configs and documentation (public)
- [ ] Instructions to run locally with Docker Compose (README)
- [ ] Final report **as PDF** (≤ 2000 words)
- [ ] API documentation **as PDF**
- [ ] Demo video of services running on Kubernetes
- [ ] Grafana/Prometheus dashboard screenshot
- [ ] Link to the deployed application (online server — optional in the brief, **primary target for us**)
- [ ] Meaningful commits throughout (Conventional Commits, small PRs)
- [ ] External sources cited + AI-usage disclosure (`docs/references.md`)

**Principle:** every bullet in the assignment maps to a concrete file in the repo (see [§10](#10-requirements-traceability-matrix)). Graders should never have to search.

**Simplicity rule:** we build what the brief asks for, done well, and stop there. Anything beyond the brief must either make the demo convincing (frontend) or produce a measurable result for the report (cache, HPA). Everything else is listed as "future improvement" in the report instead of being built.

---

## 2. System Overview

### 2.1 Context

A customer browses and searches books, registers/logs in, places an order, pays (simulated), and receives an email confirmation (plus a mocked SMS). An admin manages the catalog, updates order status (shipped/delivered), and can switch the payment simulator into failure modes for demos.

The shop is Iranian: the website, emails and SMS are in **Persian** (right-to-left, Jalali dates, prices shown in Toman), prices are stored in **Iranian rials** (`IRR`), and all APIs, events and logs stay in English ([ADR-0011](docs/adr/0011-persian-ui-and-localization-boundaries.md)). The Phase 1 design that refines this overview lives in [`docs/architecture/`](docs/architecture/README.md); its table of changes from this roadmap is in [docs/architecture/README.md](docs/architecture/README.md#changes-from-the-roadmap).

### 2.2 Container diagram (target)

```mermaid
flowchart LR
    U[Browser] -->|HTTPS| GW[Kong API Gateway / Ingress]
    GW -->|/| WEB[Web - Next.js]
    GW -->|/api/auth, /api/users| US[User Service<br/>NestJS]
    GW -->|/api/books, /api/categories| PS[Product Service<br/>NestJS]
    GW -->|/api/orders| OS[Order Service<br/>NestJS]
    GW -->|/api/payments| PAY[Payment Service<br/>Go]
    GW -->|/api/notifications| NS[Notification Service<br/>NestJS]

    subgraph PG[PostgreSQL server]
      UDB[(user_db)]
      ODB[(order_db)]
      PAYDB[(payment_db)]
    end
    subgraph MG[MongoDB server]
      PDB[(product_db)]
      NDB[(notification_db)]
    end

    US --- UDB
    PS --- PDB
    PS --- RC[(Redis<br/>cache)]
    OS --- ODB
    PAY --- PAYDB
    NS --- NDB

    OS -->|gRPC: GetBooks / Reserve / Commit / Release| PS
    OS -->|gRPC: ProcessPayment / Refund| PAY
    OS -->|order.* via transactional outbox| MQ{{RabbitMQ<br/>topic exchange}}
    US -->|user.registered| MQ
    MQ -->|consume| NS
    NS -->|SMTP| MAIL[Mailpit local /<br/>email provider online]
    NS -->|SMS adapter| SMS[SMS mock]

    subgraph Observability
      PROM[Prometheus] --> GRAF[Grafana]
      PROM --> AM[Alertmanager]
    end
    PROM -.scrape /metrics.-> US & PS & OS & PAY & NS & MQ & GW
```

**Database-per-service, made light:** each service has its **own database and its own credentials** on a shared server (one PostgreSQL, one MongoDB). No service can read another's data, but we run two DB servers instead of five — important on 16 GB laptops and free-tier cloud nodes. The trade-off (shared failure domain / resources) and the upgrade path (one instance or managed DB per service) are documented in ADR-0004 and the report.

### 2.3 Checkout flow (Saga, orchestrated by Order Service)

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as Kong
    participant O as Order Svc
    participant P as Product Svc
    participant Pay as Payment Svc (Go)
    participant Q as RabbitMQ
    participant N as Notification Svc

    C->>G: POST /api/orders (JWT, Idempotency-Key, items, address, test card)
    G->>O: forward (JWT verified)
    O->>P: gRPC GetBooks(ids) — current prices
    O->>O: INSERT order (PENDING) + items
    O->>P: gRPC ReserveStock(orderId, items)
    alt out of stock
        O->>O: status = REJECTED
        O-->>C: 409 Conflict
    end
    O->>Pay: gRPC ProcessPayment(orderId, userId, amount, cardNumber, idempotencyKey)  [timeout + retry + circuit breaker]
    alt payment success
        O->>P: gRPC CommitStock(orderId)
        O->>O: status = CONFIRMED + outbox(order.confirmed) in ONE transaction
        O-->>C: 201 Created (CONFIRMED)
    else declined / breaker open / timeout
        O->>P: gRPC ReleaseStock(orderId)  (compensation)
        O->>O: status = PAYMENT_FAILED + outbox(order.payment_failed)
        O-->>C: 402 / 503 with reason (user may retry payment)
    end
    O-->>Q: outbox relay publishes event
    Q-->>N: deliver (at-least-once)
    N->>N: dedupe by eventId, render template
    N->>N: send email (+ mock SMS), store log
```

---

## 3. Tech Stack Decisions (with reasons)

### 3.1 Service-by-service

| Service | Language / Framework | Database | Why this combination |
|---|---|---|---|
| **User** | NestJS (TypeScript) | **PostgreSQL** (`user_db`) | Identity data is relational and needs strong constraints (unique email, FK to addresses/refresh tokens) and ACID. NestJS has mature auth building blocks (Passport, guards, class-validator), so effort goes into security correctness (argon2id, RS256 JWT) instead of plumbing. |
| **Product** (books catalog) | NestJS (TypeScript) | **MongoDB** (`product_db`) + Redis cache | Book metadata is **semi-structured** (several authors, categories, subjects, optional fields from Open Library) → document model fits naturally; MongoDB text indexes give us search without an extra search engine. The catalog is the **read-heavy hot path** → Redis cache-aside and HPA are measured in load tests. NestJS keeps it in the same blueprint as the other TS services. |
| **Order** | NestJS (TypeScript) | **PostgreSQL** (`order_db`) | Most complex **business logic**: state machine, saga orchestration, compensation, outbox. NestJS's modular DI keeps this testable. PostgreSQL gives **multi-table ACID transactions**, required for the transactional outbox (order row + event row committed atomically). |
| **Payment** | **Go** | **PostgreSQL** (`payment_db`) | Financial data needs ACID, unique constraints for **idempotency keys**, and an append-only audit trail → relational. Go is the reference ecosystem for **gRPC**; payment is the "critical service" the brief asks us to test heavily, and Go's table-driven tests make failure-simulation tests concise. It is a small, self-contained service → the right place to **prove language independence**: a TypeScript client (Order) calls a Go server purely through a protobuf contract. |
| **Notification** | NestJS (TypeScript) | **MongoDB** (`notification_db`) | An **async consumer** with heterogeneous payloads (email vs SMS, many event types) → document store; TTL index for log retention. Node has the richest email ecosystem (Nodemailer + Handlebars templates); `amqplib` makes RabbitMQ consumers simple. |
| **Web** | Next.js (App Router, TypeScript) | — | SSR/ISR for book pages, Route Handlers as a small **BFF** that keeps JWTs in httpOnly cookies (no tokens in `localStorage`). Same language as the backend. |

**Language split:** 4 × NestJS + 1 × Go + Next.js. One main blueprint (NestJS) keeps the work and the learning curve small; one Go service keeps the polyglot/gRPC story real.

### 3.2 Alternatives considered (goes into ADR-0002 and the report)

| Option | Why not chosen |
|---|---|
| **All NestJS** | Simplest, but loses the cross-language contract demonstration that is central to microservices. |
| **Go for Product + Payment** (earlier draft) | Second Go service doubles Go maintenance for a lead with moderate Go experience; the catalog's performance needs are met by Redis cache + HPA, which we can measure. |
| **Java/Kotlin + Spring Boot** | Would use Resilience4j exactly as the brief names it, but 300–500 MB per JVM pod is too heavy for 16 GB laptops and free-tier nodes. We use the equivalent pattern library for TypeScript (cockatiel). |
| **Python FastAPI** | Readable and auto-documents OpenAPI, but weaker gRPC/async tooling and lower throughput for load tests. |
| **Kafka instead of RabbitMQ** | Built for high-throughput event streaming and replay; heavier to run; our need is task routing with retries/DLQ. Future work. |
| **Istio instead of library-level resilience** | Mesh-level retries/breakers/mTLS, but too heavy for Minikube/free tier. Future work. |

### 3.3 Platform & infrastructure

| Concern | Choice | Reason |
|---|---|---|
| External API style | **REST + OpenAPI 3.1** | Required by the brief; Swagger UI for graders. |
| API docs approach | **Design-first in Phase 1, code-first afterwards** | Phase 1 hand-written specs are the Part 1 deliverable (frozen at tag `v0.1.0-design`). From Phase 2 on, specs are generated from code (`@nestjs/swagger`, Huma in Go) and committed to `docs/api/openapi/`; deviations from the design are explained in the report. No drift-check tooling. |
| Internal sync calls | **gRPC + Protobuf** (managed with **Buf**) | Typed contracts across TS/Go, HTTP/2, deadlines. Buf lint + breaking-change check in CI (cheap and valuable). |
| Async messaging | **RabbitMQ** (topic exchange) | Per-message ack, dead-letter exchanges, TTL-based retry, management UI; light enough for Minikube. |
| Reliable publishing | **Transactional Outbox in Order Service only** | Order events must never be lost (confirmation email, the brief's core flow). `user.registered` (welcome email, non-critical) is published directly — trade-off documented. |
| Resilience | **cockatiel** (TypeScript) | Resilience4j/Polly equivalent: retry with exponential backoff + jitter, circuit breaker, timeout — used in Order Service's gRPC clients and Notification's senders. The Go Payment service only serves requests; it honours gRPC deadlines and shuts down gracefully. |
| API Gateway / Ingress | **Kong** (DB-less) — Kong Ingress Controller in K8s | Named in the brief; same tool locally and in K8s. Plugins: JWT (RS256), rate limiting, CORS, correlation-id, Prometheus. |
| DB access (TS) | **Prisma** (Postgres), **Mongoose** (Mongo) | Typed clients, migrations (Prisma), AI-friendly. |
| DB access (Go) | **pgx + sqlc**, **goose** migrations | Type-safe Go from plain SQL — easy to explain. |
| Go HTTP | **chi + Huma v2** | Huma generates OpenAPI 3.1 from Go code (code-first, consistent with NestJS). |
| Auth | **JWT RS256** access token (15 min) + **refresh token** (hashed in DB, revocable on logout) | Only User Service holds the private key; Kong and services verify with the public key (shared via ConfigMap/Secret). No per-request call to User Service. |
| Passwords | **argon2id** | OWASP recommendation. |
| Cache | **Redis** | Cache-aside for catalog reads; measurable in load tests. |
| Book data | **Open Library** open data | Real titles/authors/covers → convincing demo. A fixed set (~300 books) is fetched once by a script into a committed seed file (respects their API rate limits; source cited). |
| Email | **Mailpit** locally (fake inbox) · **free-tier transactional email provider** over SMTP on the online server (the lead picks it, e.g. Brevo/Resend) | Same Nodemailer code, different SMTP config. SMS: provider interface + mock adapter (logged + stored). |
| Containers | Docker multi-stage; Go → distroless non-root; Node → slim non-root; **multi-arch** (amd64 + arm64) builds | Small, secure images that also run on ARM free-tier nodes. |
| Local orchestration | **Docker Compose** (profiles: default, `monitoring`) | Required by the brief. |
| Kubernetes | **Kustomize** base + overlays: `minikube`, `ci` (kind) | Plain YAML deliverables; Helm only for the Kong chart. |
| Online demo | **Docker Compose in a GitHub Codespace**, switched on for presentations ([ADR-0023](docs/adr/0023-public-demo-in-codespaces.md)) | Free, no card. Trade-off: online only while it runs, one copy per service, no autoscaling. |
| K8s scalability & security | Probes, requests/limits, **HPA**, **PDBs**, **NetworkPolicies** (DB servers reachable only from backend services; gateway/web can't reach DBs), non-root securityContext; TLS from Let's Encrypt (Caddy) on the online server | "Best practices for security and scalability". |
| CI/CD | **GitHub Actions** + **GHCR**: PRs → tests + deploy to throwaway **kind** cluster + smoke tests; merge to `main` → build & push images → **deploy to the online server over SSH** + smoke test + rollback on failure | Fully automated build/test/deploy with no extra CD tool. Kept fast with path filters and caching. |
| Security scanning | **Trivy** (images), **Dependabot**, **gitleaks** | Cheap, visible security practice. |
| Monitoring | **Prometheus, Grafana and Alertmanager** in Docker Compose (`monitoring` profile), alert emails to Mailpit ([ADR-0020](docs/adr/0020-monitoring-in-compose.md)) | Covers the brief with one setup. Kubernetes scaling is shown with `kubectl`. |
| Logs | Structured JSON (pino / slog) with `X-Request-ID` correlation | Requests traceable across services. |
| Testing | Jest + Supertest (Nest), Go `testing` + testify, **Testcontainers**, Playwright smoke (web) | Real integration tests. |
| Load testing | **k6** | JS scripts, thresholds as pass/fail, HTML report export. |
| Docs | Markdown + **Mermaid**, **ADRs**, Redocly (API HTML/PDF), Pandoc/md-to-pdf (report PDF) | Everything in `.md`, converted to PDF at the end. |
| Monorepo tooling | `pnpm` workspaces (TS), Go module for payment, root `Makefile` | Services stay independently buildable (own Dockerfile, own deps, no shared runtime library). |

> Exact versions are pinned in Phase 0 (latest stable / current LTS at that time) and recorded in `docs/adr/0002-tech-stack.md`.

---

## 4. Service Catalog

Ports: HTTP `40xx`, gRPC `50xx`. All services expose `GET /health/live`, `GET /health/ready`, `GET /metrics` (metrics not routed through the gateway).

### 4.1 User Service — NestJS · PostgreSQL `user_db` · `:4001`

**Responsibilities:** registration, login, JWT issuing, refresh/logout, profile & addresses, roles (`customer`, `admin`), `user.registered` event.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | public | validates, argon2id hash, publishes `user.registered`, returns tokens (auto-login) |
| POST | `/auth/login` | public | access + refresh token; rate-limited |
| POST | `/auth/refresh` | refresh token | new token pair; the refresh token is rotated |
| POST | `/auth/logout` | user | revokes refresh token |
| GET / PATCH | `/users/me` | user | profile management |
| PUT | `/users/me/password` | user | requires current password; revokes refresh tokens |
| GET/POST/PATCH/DELETE | `/users/me/addresses[/:id]` | user | shipping addresses |
| GET | `/admin/users` | admin | paginated list |
| PATCH | `/admin/users/:id/role` | admin | promote/demote |

**Schema:** `users(id uuid pk, email citext unique, password_hash, full_name, phone, role, created_at, updated_at)`, `addresses(id, user_id fk, recipient_name, phone, province, city, line1, line2, postal_code, country, is_default)`, `refresh_tokens(id, user_id fk, token_hash, expires_at, revoked_at)`. Iranian formats: mobile `+989xxxxxxxxx`, 10-digit postal code, country default `IR`. Contract: [user.yaml](docs/api/openapi/user.yaml), details: [postgres.md](docs/database/postgres.md#user_db).

### 4.2 Product Service (Books) — NestJS · MongoDB `product_db` · Redis · `:4002` / gRPC `:5002`

**Responsibilities:** book catalog CRUD, categories, search/filter/sort/paginate, stock & reservations, caching.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/books` | public | `q` (full-text), `category`, `author`, `minPrice`, `maxPrice`, `inStock`, `sort`, `page`, `limit` |
| GET | `/books/:id` | public | cached |
| POST | `/books` | admin | create |
| PATCH | `/books/:id` | admin | update (invalidates cache) |
| DELETE | `/books/:id` | admin | soft delete |
| PATCH | `/books/:id/stock` | admin | `{ delta, reason? }`, atomic; 409 if it would go negative |
| GET | `/categories` | public | seeded list, Persian names, book counts |

**gRPC `product.v1.ProductService`:** `GetBooks(ids)`, `ReserveStock(order_id, items)`, `CommitStock(order_id)`, `ReleaseStock(order_id)` — all **idempotent by `order_id`**. `ReserveStock` on a released reservation reserves again (payment retry); `ReleaseStock` on a committed one returns the copies (cancel after payment). Reservations expire after 5 minutes. Contract: [product.proto](proto/product/v1/product.proto).

**Stock without multi-document transactions:** each item is reserved with an atomic conditional update (`findOneAndUpdate({_id, 'stock.available': {$gte: qty}}, {$inc: {...}})`). If any item fails, the items already reserved in that call are released (local compensation). A `reservations` document per order makes the calls idempotent. A scheduled sweeper (every minute) releases reservations past `expiresAt` — safety net if Order never commits/releases. This keeps MongoDB single-node (no replica set needed).

**Schema:**
`books { _id, isbn (unique), openLibraryId, title, slug (unique), authors[], description, categories[] (slugs), publisher, publishedYear, language, pages, price{amountMinor, currency}, stock{available, reserved}, coverUrl, deletedAt, createdAt, updatedAt }` — text index on `title, authors, description`; indexes for filters.
`categories { _id: slug, name (Persian), sortOrder }` (small seeded list).
`reservations { _id: orderId, items[{bookId, qty}], status: RESERVED|COMMITTED|RELEASED, expiresAt }`. Details: [mongodb.md](docs/database/mongodb.md#product_db).

### 4.3 Order Service — NestJS · PostgreSQL `order_db` · `:4003`

**Responsibilities:** order creation (saga orchestrator), state machine, tracking history, cancellation (+refund), payment retry, admin status updates, events via outbox.

**State machine:** `PENDING → STOCK_RESERVED → CONFIRMED → SHIPPED → DELIVERED`; failure branches `REJECTED` (no stock), `PAYMENT_FAILED` (retryable), `CANCELLED` (refund if paid).

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/orders` | user | header `Idempotency-Key`; body: items, inline shipping address, test card number; runs saga |
| GET | `/orders` | user | my orders, paginated |
| GET | `/orders/:id` | owner/admin | includes status history (tracking) |
| POST | `/orders/:id/pay` | owner | retry a `PAYMENT_FAILED` order with a card number |
| POST | `/orders/:id/cancel` | owner/admin | from `PAYMENT_FAILED` or `CONFIRMED`; releases stock / refunds |
| GET | `/admin/orders` | admin | filter by status |
| PATCH | `/admin/orders/:id/status` | admin | SHIPPED / DELIVERED (validated transitions) |

**Schema:** `orders(id, user_id, customer_email, customer_name, customer_phone, status, total_minor, currency, shipping_address jsonb, idempotency_key, request_hash, unique(user_id, idempotency_key), payment_id, payment_status, payment_failure_code, payment_attempts, created_at, updated_at, version)`, `order_items(id, order_id fk, book_id, title_snapshot, unit_price_minor, qty)`, `order_status_history(id, order_id, from_status, to_status, reason, at)`, `outbox_events(id uuid, aggregate_id, type, payload jsonb, created_at, published_at, attempts)`. The card number is never stored. Contract (incl. status machine): [order.yaml](docs/api/openapi/order.yaml), details: [postgres.md](docs/database/postgres.md#order_db).

### 4.4 Payment Service — Go · PostgreSQL `payment_db` · `:4004` / gRPC `:5004`

**Responsibilities:** simulate payment processing, success/failure responses, **error simulation**, idempotency, refunds, audit trail.

**gRPC `payment.v1.PaymentService`:** `ProcessPayment(order_id, user_id, amount, method, card_number, idempotency_key)`, `RefundPayment(payment_id, reason)`, `GetPayment(id)`. Idempotency key = `<orderId>:<attempt>`; statuses `PROCESSING | SUCCEEDED | DECLINED | FAILED | REFUNDED` (a technical `FAILED` may be retried with the same key). Contract: [payment.proto](proto/payment/v1/payment.proto).

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/payments/:id` | owner/admin | |
| GET | `/payments?orderId=` | owner/admin | |
| GET / PUT | `/admin/simulation` | admin | runtime failure config |

**Error simulation (runtime + env configurable):**

- Magic test card numbers → `success`, `card_declined`, `insufficient_funds`, `processing_error`, `timeout` (only last4 stored, never full numbers). The final table is in [docs/api/README.md](docs/api/README.md#test-payments).
- Global `failureRate` (0–1), `latencyMs` + jitter, `mode` (`normal | always_fail | timeout | flaky | down`) → drives the circuit-breaker demo.
- **Business failures** (declined → `FAILED_PRECONDITION`, don't retry) vs **technical failures** (`UNAVAILABLE` / `DEADLINE_EXCEEDED` → retry).

**Schema:** `payments(id, order_id, user_id, idempotency_key unique, request_hash, amount_minor, currency, status, method, card_last4, failure_code, failure_reason, created_at, updated_at, refunded_at)`, `payment_events(id, payment_id, type, data jsonb, at)` (append-only ledger), `simulation_config(single row)`.

### 4.5 Notification Service — NestJS · MongoDB `notification_db` · `:4005`

**Responsibilities:** consume events, render **Persian** templates (RTL HTML emails, Jalali dates, Toman), send email (SMTP: Mailpit locally, email provider online) and SMS (mock adapter, only for `order.confirmed` and `order.shipped`), idempotent processing, retry & DLQ, notification history.

**Consumes:** `user.registered` (welcome), `order.confirmed` (order placed — the brief's core requirement), `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/notifications/me` | user | my notification history |
| GET | `/admin/notifications` | admin | filter by status/channel |
| POST | `/admin/notifications/:id/resend` | admin | manual retry of a `FAILED` notification |

**Schema:** `notifications { _id, eventId, eventType, userId, orderId, channel (email|sms), recipient, template, subject, status (SENT|FAILED|RETRYING), attempts, error, sentAt, createdAt, updatedAt }` plus two internal fields, `lockedUntil` and `event` ([ADR-0017](docs/adr/0017-notification-delivery.md)) (unique `(eventId, channel)`, TTL index on `createdAt`, 90 days).

### 4.6 Web — Next.js · `:3000`

Pages: home/featured, catalog with search & filters, book detail, cart (client state), checkout (address + test-card picker), order list & tracking timeline, profile & addresses, notifications; admin: books CRUD + stock, orders status, **payment simulator switch** (for the live demo).

The UI is **Persian and right-to-left**; dates use the Jalali calendar (Asia/Tehran), prices are shown in Toman with Persian digits, and API errors are shown by mapping the problem `type` and field error `code` to Persian messages ([ADR-0011](docs/adr/0011-persian-ui-and-localization-boundaries.md)).

---

## 5. Communication Design

### 5.1 Matrix

| From → To | Style | Why |
|---|---|---|
| Browser → Web / APIs | REST via Kong | Public, standard |
| Order → Product | gRPC (sync) | Needs immediate answer (price, stock) inside the request |
| Order → Payment | gRPC (sync, TS → Go) | Customer waits for payment result |
| Order → Notification | RabbitMQ (async, via outbox) | Customer must **not** wait for email; notification failure must not fail the order |
| User → Notification | RabbitMQ (async, direct publish) | Welcome email, non-critical |
| Kong / services ← JWT | Verified locally with the public key | No per-request call to User Service (no single point of failure) |

### 5.2 Events (RabbitMQ)

- Exchange `bookshop.events` (topic, durable). Routing keys = event types.
- Queue `notification.q` bound to `order.*` and `user.registered`.
- **One retry queue** `notification.retry` (message TTL 30 s, dead-letters back to `notification.q`); after **5 attempts** → `notification.dlq`. Unparseable messages are rejected straight to the DLQ.
- Envelope (CloudEvents-style): `{ id, type, source, time, correlationId, data }`, documented in `docs/api/asyncapi.yaml`.
- Guarantee: **at-least-once** (outbox + manual ack) + **idempotent consumer** (unique `(eventId, channel)`) ⇒ each email sent once.

### 5.3 Fault-tolerance policies

| Call | Timeout | Retry | Circuit breaker | Fallback |
|---|---|---|---|---|
| Order → Payment `ProcessPayment` | 2 s deadline | 3 attempts, exp. backoff + jitter, **only** on UNAVAILABLE/DEADLINE_EXCEEDED, same idempotency key | opens after 5 consecutive failures, half-open after 15 s | Release stock, `PAYMENT_FAILED (payment_unavailable)`, HTTP 503 + `Retry-After` |
| Order → Product (reserve/commit/release) | 1 s | 3 attempts | yes | Reject order with 503; un-released reservations expire via Product's sweeper |
| Product → Redis | 100 ms | none | yes | Bypass cache, read MongoDB |
| Outbox relay → RabbitMQ | — | unlimited with backoff | — | Events wait safely in DB |
| Notification → SMTP | 5 s | retry queue (5 attempts) | yes | DLQ + `FAILED` status + alert |

Breaker state is exported as a Prometheus gauge (`circuit_breaker_state{service,target}`) → Grafana panel + alert.

---

## 6. Repository Layout

```text
book-shop/
├── apps/
│   └── web/                         # Next.js
├── services/
│   ├── user-service/                # NestJS + Prisma
│   ├── product-service/             # NestJS + Mongoose + Redis
│   ├── order-service/               # NestJS + Prisma
│   ├── payment-service/             # Go
│   └── notification-service/        # NestJS + Mongoose
├── proto/                           # gRPC contracts (buf.yaml, product/v1, payment/v1)
├── docs/
│   ├── architecture/                # C4 diagrams, sequence diagrams, PNG exports
│   ├── adr/                         # Architecture Decision Records
│   ├── api/                         # openapi/*.yaml, asyncapi.yaml, generated HTML/PDF
│   ├── database/                    # ER diagrams, Mongo schemas
│   ├── reports/                     # communication report, final report, test results, assets/
│   ├── runbooks/                    # setup, run, kubernetes, server, cicd, monitoring, demo script
│   └── references.md                # citations + AI-usage disclosure
├── deploy/
│   ├── compose/                     # kong.yml, db init scripts
│   ├── k8s/
│   │   ├── base/                    # per-service Deployment/Service/ConfigMap/HPA/PDB/NetPol
│   │   └── overlays/{minikube,ci}/
│   └── monitoring/                  # Prometheus, Alertmanager and Grafana config, dashboards JSON, alert rules
├── tests/
│   ├── e2e/                         # API-level end-to-end checkout test
│   └── load/                        # k6 scripts + results/
├── scripts/                         # dev, seeding (Open Library fetch), chaos demo, pdf build
├── .github/workflows/
├── docker-compose.yml
├── Makefile
├── CLAUDE.md                        # AI session context & conventions (committed)
├── AGENTS.md                        # rules for teammates' AI agent (Cursor); points to CLAUDE.md
├── docs/team-tasks/                 # step-by-step task briefs for Parisa and Mahdieh (committed)
├── ROADMAP.md                       # this file (committed)
├── README.md
└── team-learning/                   # tracked onboarding notes for teammates
```

---

## 7. Team Organization & Workflow

### 7.1 Roles

| Person | Role | Owns | Tool |
|---|---|---|---|
| **Hossein** | Lead, full-stack | All phases except the two team tracks: architecture, every service core, all UIs except two admin sections, gateway, Kubernetes, online server, CI/CD, monitoring, tests, report. Reviews and merges every PR. | Claude Code |
| **Mahdieh** | Developer — Payment track | [Track M](#track-m--payment-simulation--api--mahdieh): Payment Service simulation engine, admin simulation API, payment queries, metrics, tests to ≥ 80% coverage, payment chaos scripts (Go) | Cursor |
| **Parisa** | Developer — Admin UI track | [Track P](#track-p--admin-panel-books--orders--parisa): admin panel **Books & stock** and **Orders** sections in the Next.js app | Cursor |

**Design of the split:**

- Teammates start only when a working base exists (Milestone **M1** = Phase 5 done, tag `v0.5.0-services`; Parisa additionally needs Phase 8a).
- Hossein builds every **hard or cross-cutting part** (auth, gRPC core, idempotency, saga, resilience, messaging, UI foundation and design system, deployment). Teammates fill in **well-bounded features** inside a skeleton that already has a working example to copy.
- Each teammate owns a part that is clearly theirs and graded: Mahdieh the payment error simulation (Part 2 "simulate payment errors", Part 3 chaos demo), Parisa the admin pages used in the demo video.
- Their work is specified task by task in [`docs/team-tasks/`](docs/team-tasks/README.md): allowed files, steps, acceptance criteria, how to test. Their AI agent reads [`AGENTS.md`](AGENTS.md).

Until their tracks start, Parisa and Mahdieh do the warm-up task (environment setup, first PR) and read the `team-learning/` notes.

### 7.2 Git workflow

- `main` is protected: PR + passing CI required. Hossein reviews and merges teammates' PRs (with Claude Code's `/code-review` as a second pair of eyes); teammates are not required to review Hossein's PRs.
- Short-lived branches: `feat/order-saga`, `fix/payment-timeout`, `docs/adr-gateway`, `ci/kind-deploy`.
- **Conventional Commits** (`feat(order): add outbox relay`) enforced by commitlint — the brief requires *each commit to reflect meaningful progress*.
- One phase ≈ one or a few PRs. Milestone tags: `v0.1.0-design`, `v0.5.0-services`, `v0.8.0-k8s`, `v1.0.0-submission`.
- Never commit secrets: `.env.example` only; gitleaks in CI.

### 7.3 GitHub Actions rules

The repository is public since December 2026, so minutes on standard runners are free ([current limits](docs/runbooks/cicd.md#minutes-and-storage)). To keep the pipelines fast:

- Per-service jobs run only when that service's files change (`paths` filters).
- kind deploy test runs only on PRs targeting `main` that touch `services/`, `apps/`, `deploy/` or `proto/`.
- Dependency + Docker layer caching everywhere; `concurrency` cancels superseded runs.
- GHCR retention: keep the last ~5 images per service (cleanup workflow).

### 7.4 How teammates work

1. Pick the next task in your brief (`docs/team-tasks/<name>-*.md`); create a branch `feat/<scope>-<task>` from the latest `main`.
2. Open the repo in Cursor. The agent reads `AGENTS.md` automatically. Start the chat with the task's **agent prompt** from the brief.
3. Stay inside the task's **allowed files**. If something outside them must change (a shared component, a proto, a migration), ask Hossein in the PR or chat; don't change it yourself.
4. Run the task's checks locally (tests, lint, `make up` + manual test) before pushing.
5. Open a PR with the template, screenshots or command output as evidence, and request Hossein's review. Fix review comments on the same branch.
6. One task = one PR, ideally under ~400 changed lines.

---

## 8. How to Run a Phase with Claude Code

1. Create a branch for the phase.
2. Start a **new** Claude Code session in the repo root.
3. Paste the phase's **kickoff prompt** (below). It tells Claude to read `CLAUDE.md`, this roadmap, and the relevant docs.
4. Let Claude **plan first** (plan mode), review the plan, then implement.
5. Definition of Done is verified by running things (tests, `docker compose up`, curl/k6), not just by reading code.
6. At the end of the session Claude must:
   - tick the phase in [§13](#13-progress-tracker),
   - add ADRs for any new decision,
   - write `team-learning/phase-XX-<name>.md` and commit it — plain language: *what was built, why, how to see it working yourself, what to look for when reviewing the PR, and how you would prompt an AI to build something similar*,
   - if the phase prepares a team track (Phases 4, 5, 8a), finalize that brief in `docs/team-tasks/` with exact file paths and function names,
   - commit with Conventional Commits and open a PR.

**Generic kickoff template:**

```text
We are working on the BookShop microservices project. Read CLAUDE.md and ROADMAP.md
(especially §3–§5, §12 and "Phase N"). Implement Phase N exactly as specified. Plan
first and show me the plan. Verify the Definition of Done by actually running the
commands. At the end: update §13 in ROADMAP.md, write
team-learning/phase-N-<name>.md for non-developer teammates, and make Conventional
Commits.
```

---

## 9. Phase Plan

### Dependency graph

```mermaid
flowchart LR
    P0[0 Foundation] --> P1[1 Design & Contracts]
    P1 --> P2[2 User]
    P1 --> P3[3 Product]
    P1 --> P4[4 Payment core - Go]
    P2 & P3 & P4 --> P5[5 Order + gRPC + resilience]
    P5 --> M1{{M1 initial version<br/>v0.5.0-services}}
    M1 --> P8a[8a Web foundation + admin shell]
    M1 --> TM[Track M - Mahdieh<br/>Payment simulation & API]
    P8a --> TP[Track P - Parisa<br/>Admin: Books & Orders]
    M1 --> P6[6 Notification + RabbitMQ]
    P6 --> P7[7 Gateway, Compose E2E, Chaos]
    P7 --> P8b[8b Storefront]
    P8b --> P8c[8c Account + remaining admin]
    TM --> P8c
    P7 --> P9[9a Minikube / 9b Online server]
    P9 --> P10[10 CI/CD]
    P9 --> P11[11 Monitoring & Alerts]
    P8c & TP & P10 & P11 --> P12[12 Testing & Load]
    P12 --> P13[13 Docs, Report, Video, Submission]
    P13 -.optional.-> P14[14 Bonus]
```

**Execution order (Hossein):** 0 → 1 → 2 → 3 → 4 (core) → 5 → **M1** → 8a → 6 → 7 → 8b → 9a → 10 → 11 → 8c (all done) → 9b (public demo in a Codespace) → 12 → **13 (next)**.

**Team tracks:** Mahdieh starts Track M at M1. Parisa starts Track P when 8a is merged. Both run in parallel with Hossein's Phases 6–9. Hossein reviews their PRs between his own sessions.

| Waits for | What | Why |
|---|---|---|
| Track M tasks M1–M2 | Hossein's Phase 8c payment simulator panel | the panel calls Mahdieh's admin simulation API |
| Track M task M4 | Phase 7 chaos scripts that use simulator modes | Phase 7 first demonstrates the breaker by stopping the container; Mahdieh adds the simulator-mode scripts |
| Track P | Phase 12 (web checks) and Phase 13 (demo video) | the demo shows the admin books and orders pages |

If a track slips, Hossein takes over the remaining tasks after Phase 11; nothing graded is blocked before then.

**Parallelism:** after Phase 1, Phases 2, 3, 4 are independent (separate branches/sessions).

Size: **S** short session · **M** one full session · **L** split into a/b sessions.

---

### Phase 0 — Foundation & Repository Setup · S

**Goal:** a clean monorepo where any later session can start immediately.

**Tasks**

- [x] `git init`; create the **private** GitHub repo; add Parisa and Mahdieh.
- [ ] Protect `main` (free since the repo is public: the ruleset "main protected" exists but is still disabled and names no branch).
- [x] Directory skeleton from [§6](#6-repository-layout); keep `.gitignore`, `.editorconfig`, `.gitattributes`.
- [x] Toolchain pinning: `packageManager` (pnpm), `.nvmrc`, Go version in `services/payment-service/go.mod`; `docs/runbooks/setup.md` (Docker Desktop, Node LTS, pnpm, Go, buf, kubectl, minikube, helm, k6) for macOS/Windows/Linux.
- [x] `pnpm-workspace.yaml` (apps/web + TS services).
- [x] Root `Makefile` stubs: `help`, `up`, `down`, `logs`, `seed`, `test`, `lint`, `proto`, `e2e`, `k8s-up`, `k8s-deploy`, `load-test`, `docs-pdf`.
- [x] `docker-compose.yml` with **infrastructure only**: one `postgres` (init script creates `user_db`, `order_db`, `payment_db`, each with its own role and no cross-grants), one `mongo` (init script creates `product_db`, `notification_db` with per-DB users), `redis`, `rabbitmq` (management + prometheus plugins), `mailpit`. Healthchecks + named volumes. `.env.example`.
- [x] `CLAUDE.md`: project summary, stack, conventions (naming, ports, error format RFC 9457 `application/problem+json`, money in minor units, UUIDs, UTC ISO-8601 timestamps, logging fields, health/metrics endpoints), "how to verify", commit rules, the simplicity rule (§1), and "always update ROADMAP §13 + team-learning note".
- [x] Commit tooling: commitlint + husky, PR template (with a "how to test this" section for reviewers), CODEOWNERS.
- [x] Minimal CI: `.github/workflows/ci.yml` (markdown/YAML lint, gitleaks), Dependabot config.
- [x] ADRs: `0001-record-architecture-decisions`, `0002-tech-stack` (reasons + alternatives from §3), `0003-monorepo`.
- [x] `README.md` skeleton; `docs/references.md` with the AI-usage disclosure section.

**DoD:** `docker compose up -d` → all infra healthy, and each service DB user can access only its own DB (verified); `make help` works; CI green on the first PR.

**Kickoff prompt**

```text
Read ROADMAP.md fully. Implement Phase 0 (Foundation). Pin current stable/LTS versions
of all tools and record them in docs/adr/0002-tech-stack.md. Create CLAUDE.md with all
conventions listed in Phase 0. Verify that the infra starts healthy and that each DB
user is isolated to its own database. Write team-learning/phase-00-foundation.md
explaining monorepos, Git/PR workflow, and Docker Compose in plain language.
```

---

### Phase 1 — Architecture, Contracts & Data Design (Part 1 – 10%) · M

**Goal:** every interface is designed *before* implementation. This is the complete Part 1 deliverable.

**Tasks**

- [x] `docs/architecture/`: C4 Level 1 (context) + Level 2 (containers) in Mermaid; deployment views (Minikube & cloud); sequence diagrams: register/login, browse/search, checkout success, checkout payment failure, circuit breaker open, notification retry/DLQ. PNG/SVG exports via mermaid-cli.
- [x] `docs/architecture/services.md`: responsibilities, owned data, published/consumed events, dependencies per service.
- [x] `docs/api/openapi/{user,product,order,payment,notification}.yaml` — OpenAPI 3.1 design specs (schemas, examples, `problem+json` errors, bearer JWT, pagination). Lint with Redocly.
- [x] `proto/product/v1/product.proto`, `proto/payment/v1/payment.proto`; `buf.yaml`, `proto/buf.gen.{order,product,payment}.yaml` (ts-proto + Go targets, one per consumer); `buf lint` passing.
- [x] `docs/api/asyncapi.yaml` — events, envelope, routing keys, queues, retry/DLQ.
- [x] `docs/database/`: ER diagrams (Mermaid `erDiagram`) for the 3 Postgres DBs; document schemas + indexes for the 2 Mongo DBs; **justification per DB choice** (SQL vs NoSQL) and the shared-server/separate-DB decision.
- [x] ADRs: `0004-database-per-service` (logical separation on shared servers), `0005-grpc-for-internal-sync`, `0006-rabbitmq-over-kafka`, `0007-kong-gateway`, `0008-saga-orchestration-and-outbox`, `0009-jwt-rs256`, `0010-design-first-then-code-first-openapi`, plus `0011-persian-ui-and-localization-boundaries` (added in Phase 1).
- [x] Swagger UI container in compose showing all 5 specs (`http://localhost:8081`).
- [x] CI: OpenAPI/AsyncAPI lint, `buf lint`, `buf breaking` against `main` (`.github/workflows/contracts.yml`).
- [x] Tag `v0.1.0-design` (freezes the Part 1 design).

**DoD:** specs lint clean; Swagger UI shows 5 services; diagrams render on GitHub; every Part 1 bullet maps to a file.

**Kickoff prompt**

```text
Implement Phase 1 of ROADMAP.md (design-first). Use §2, §4 and §5 as the source of
truth; refine details where needed but keep endpoints/events consistent and record any
change. Produce OpenAPI 3.1 specs for all 5 services, proto files with buf, AsyncAPI
for events, ER/Mongo schema docs, C4 + sequence diagrams in Mermaid (plus PNG exports),
and the ADRs listed. Add CI linting. Write team-learning/phase-01-design.md explaining
APIs, contracts, REST vs gRPC vs messaging, and SQL vs NoSQL with bookshop examples.
```

---

### Phase 2 — User Service (NestJS + PostgreSQL) · M

Also establishes the **NestJS service blueprint** reused by Product, Order and Notification.

**Tasks**

- [x] Scaffold NestJS; config validation, `nestjs-pino` JSON logs with request-id, `@nestjs/terminus` health, Prometheus metrics (HTTP RED metrics), global `problem+json` exception filter, `helmet`, validation pipe, graceful shutdown.
- [x] Prisma schema + migrations per §4.1; seed an admin user from env.
- [x] Auth: argon2id; RS256 key pair (dev keys generated by `scripts/gen-jwt-keys.sh`, never committed); access token + refresh token (hashed, revocable); logout; login rate limiting (`@nestjs/throttler`); reusable `JwtAuthGuard` + `RolesGuard` verifying with the public key.
- [x] Profile, password change, addresses; admin endpoints.
- [x] Publish `user.registered` directly to RabbitMQ with publisher confirms; if the broker is down, log + metric and continue (registration must not fail because of a welcome email).
- [x] `@nestjs/swagger` at `/docs`; `pnpm openapi:export` writes `docs/api/openapi/user.yaml`.
- [x] Tests: unit (services, guards), integration with Testcontainers Postgres (register → login → refresh → profile).
- [x] Multi-stage, multi-arch-ready Dockerfile (non-root); add to compose with healthcheck.
- [x] CI job `ci-user-service` (lint, test, build) with path filters — written as a reusable workflow for other Node services.
- [x] `services/user-service/README.md` documents the blueprint.

**DoD:** register/login/me via curl through compose; coverage ≥ 70%; CI green.

**Result:** done, see [#5](https://github.com/hosseinzare1/book-shop/pull/5). Design details and deviations: [ADR-0012](docs/adr/0012-nestjs-service-blueprint.md).

**Kickoff prompt**

```text
Implement Phase 2 (User Service) from ROADMAP.md, following the Phase 1 design in
docs/api/openapi/user.yaml. Build it as the reusable NestJS blueprint (logging, health,
metrics, errors, config, auth guards, CI workflow) and document the blueprint in
services/user-service/README.md. Verify via docker compose and curl. Write
team-learning/phase-02-user-service.md (auth, JWT, password hashing, what a "service" is).
```

---

### Phase 3 — Product Service (NestJS + MongoDB + Redis) · M

**Tasks**

- [x] Copy the NestJS blueprint; Mongoose models + indexes per §4.2.
- [x] REST: CRUD (admin), soft delete, text search + filters + sort + pagination, categories.
- [x] Redis cache-aside for `GET /books/:id` and first search pages; invalidation on writes; cockatiel breaker → bypass cache when Redis fails; cache hit/miss metrics.
- [x] gRPC server (`@nestjs/microservices`, ts-proto types): `GetBooks`, `ReserveStock`, `CommitStock`, `ReleaseStock` with atomic conditional updates + local compensation + idempotency by `order_id`; scheduled sweeper releasing expired reservations.
- [x] `scripts/seed/fetch-openlibrary.ts`: fetch ~300 books once (several subjects) via the Open Library API (rate-limited, polite User-Agent without personal data) → committed `scripts/seed/books.json` (title, authors, ISBN, year, subjects, cover URL) + generated prices/stock; `make seed` loads it. Cite Open Library in `docs/references.md`.
- [x] Tests: unit (query builder, reservation logic), integration with Testcontainers Mongo + Redis, **concurrency test proving no overselling**, gRPC tests.
- [x] Dockerfile, compose entry, CI job (reusing the Node workflow); export OpenAPI.

**DoD:** search/filter works via curl; seeded catalog visible; concurrency test green; CI green.

**Result:** done, see [#6](https://github.com/hosseinzare1/book-shop/pull/6). Stock, cache and deviations from the design: [ADR-0013](docs/adr/0013-product-service-stock-and-cache.md).

**Kickoff prompt**

```text
Implement Phase 3 (Product Service, NestJS + MongoDB + Redis) from ROADMAP.md using
the NestJS blueprint from user-service, docs/api/openapi/product.yaml and
proto/product/v1. Include the Open Library seed script and a concurrency test proving
stock can't be oversold. Write team-learning/phase-03-product-service.md (MongoDB
documents, indexes & search, caching, atomic updates).
```

---

### Phase 4 — Payment Service core (Go + PostgreSQL) · M · Hossein

Hossein builds the **core** that Order needs. Mahdieh extends it in [Track M](#track-m--payment-simulation--api--mahdieh) after M1. The core must leave clean **extension points** (a `Simulator` interface, an example REST endpoint, example tests) so her tasks are "follow the pattern" work.

**Tasks (Hossein)**

- [x] Go layout: `cmd/server`, `internal/{api,grpcserver,payment,simulation,store,config,observability}`; `slog` JSON logs; env config; graceful shutdown; health + Prometheus metrics (HTTP + gRPC interceptors).
- [x] pgx + sqlc + goose migrations per §4.4, **including** the `simulation_config` table (used later by Track M).
- [x] gRPC `ProcessPayment` with **idempotency** (same key → same result, no double charge, safe under concurrent duplicates), `RefundPayment` (full refund of a succeeded payment), `GetPayment`; correct gRPC status codes (business vs technical).
- [x] `simulation` package: a `Simulator` interface (input: payment request + config; output: outcome + optional delay) and a `DefaultSimulator` that approves everything except one magic card → `card_declined`. Enough for Order's success and failure paths.
- [x] REST with chi + Huma (OpenAPI 3.1 generated, exported to `docs/api/openapi/payment.yaml`); JWT verification with the public key; admin role check; **one reference endpoint** `GET /payments/:id` with its tests.
- [x] Append-only `payment_events` ledger; never store full card numbers.
- [x] Tests: idempotency race test, refund rules, gRPC integration test with Testcontainers Postgres, one table-driven simulator test as the pattern to copy. Core coverage ≥ 70% (Track M raises the service to ≥ 80%).
- [x] Distroless multi-arch Dockerfile; compose; CI job `ci-payment-service` (golangci-lint, `go test -race`, coverage artifact, build).
- [x] `services/payment-service/README.md`: Go structure walkthrough for a beginner, how to run tests, how to call gRPC with `grpcurl`.
- [x] Finalize [`docs/team-tasks/mahdieh-payment.md`](docs/team-tasks/mahdieh-payment.md) with exact file paths, function names and test file names.

**DoD:** `grpcurl` payment calls succeed and decline as designed; idempotency proven by tests; coverage ≥ 70%; CI green; Mahdieh's brief updated.

**Kickoff prompt**

```text
Implement Phase 4 (Payment Service core in Go) from ROADMAP.md. Contract:
proto/payment/v1 and docs/api/openapi/payment.yaml. Build only the core listed for
Hossein; leave the extension points described there for Mahdieh's Track M (she is a
beginner using Cursor). I have some Go experience, so keep the code idiomatic and
simple and explain non-obvious Go patterns in comments/README. Finish by updating
docs/team-tasks/mahdieh-payment.md with exact paths. Write
team-learning/phase-04-payment-service.md (idempotency, how a TS service talks to a
Go service).
```

---

### Phase 5 — Order Service + gRPC + Resilience (Part 2 & 3) · L (5a / 5b)

**5a — Core**

- [x] Copy the NestJS blueprint; Prisma schema per §4.3.
- [x] Generated gRPC clients (ts-proto) for Product & Payment.
- [x] Saga orchestrator per §2.3 with an explicit state machine (transition table + guard), status history, `Idempotency-Key` handling.
- [x] Endpoints: create, list, get (tracking), pay-retry, cancel (release/refund), admin list & status update.

**5b — Resilience & outbox**

- [x] cockatiel policies per §5.3 (timeout → retry only on transient codes, exp. backoff + jitter → circuit breaker) per downstream client; breaker-state metric + logs on state change.
- [x] Transactional outbox: event rows written in the same Prisma transaction; relay worker (`FOR UPDATE SKIP LOCKED`, safe with multiple replicas) publishes with publisher confirms.
- [x] Tests: state machine & saga branches (mocked clients); resilience tests (fake gRPC server that fails N times / hangs → assert retries, breaker opening, fallback); integration with Testcontainers Postgres + RabbitMQ.
- [x] Dockerfile, compose, CI job; export OpenAPI.

**DoD:** checkout success and failure paths work in compose (events visible in RabbitMQ UI); stopping `payment-service` opens the breaker and orders fail fast with 503; restarting closes it.

**Kickoff prompt**

```text
Implement Phase 5 (Order Service) from ROADMAP.md: saga orchestration over gRPC to the
product (NestJS) and payment (Go) services, state machine, idempotency, cockatiel
retry/timeout/circuit breaker per §5.3, and the transactional outbox to RabbitMQ. If
the session gets long, finish 5a, commit, and stop; 5b continues in a new session.
Prove fault tolerance with automated tests and a manual compose demo. Write
team-learning/phase-05-order-service.md (sagas, compensation, retries, circuit
breakers, the dual-write problem — with everyday analogies).
```

---

### Milestone M1 — Initial version (`v0.5.0-services`) · Hossein

User, Product, Payment (core) and Order work together over gRPC in Docker Compose. This is the base the teammates build on.

- [x] Published `v0.5.0-services` at the [Phase 5 merge](https://github.com/hosseinzare1/book-shop/pull/8). The [quick start](README.md#run-locally-with-docker-compose) runs all four services.
- [x] [Mahdieh’s brief](docs/team-tasks/mahdieh-payment.md) is **Ready**. The [team handoff](docs/team-tasks/m1-handoff.md) covers Track M, Parisa’s P0 warm-up and the walkthrough.
- [x] Hossein notifies Mahdieh to start Track M (finished in [#18](https://github.com/hosseinzare1/book-shop/pull/18) to [#21](https://github.com/hosseinzare1/book-shop/pull/21)).
- [ ] Hossein shares the handoff with Parisa.
- [ ] Short walkthrough with both teammates (30–45 min): run the stack, place an order with `curl`/Swagger, show where their code will go.

---

### Phase 6 — Notification Service + RabbitMQ (Part 2 & 3) · M

**Tasks**

- [x] Copy the NestJS blueprint; Mongoose model per §4.5.
- [x] RabbitMQ topology declared in code (exchange, main queue, one retry queue with TTL, DLQ).
- [x] Consumer: manual ack, prefetch limit, dedupe by `(eventId, channel)`, attempt counting via headers, DLQ after 5 attempts.
- [x] `EmailChannel`: Nodemailer over SMTP (config-only switch between Mailpit and a real provider), Handlebars templates per event. `SmsChannel` interface + `MockSmsProvider` (logged + stored).
- [x] REST history endpoints + admin resend; export OpenAPI.
- [x] Metrics: consumed/failed/retried, send latency (DLQ depth comes from RabbitMQ's exporter).
- [x] Tests: unit (templates, dedupe, retry routing), integration with Testcontainers RabbitMQ + Mongo + Mailpit (assert email arrived via Mailpit API).
- [x] Dockerfile, compose, CI job.

**DoD:** placing an order in compose produces a confirmation email in Mailpit (`http://localhost:8025`) and an SMS log entry; a poisoned message ends in the DLQ; a duplicate event sends one email.

**Kickoff prompt**

```text
Implement Phase 6 (Notification Service) from ROADMAP.md: RabbitMQ consumer with one
retry queue + DLQ, idempotent processing, email via SMTP (Mailpit locally), mock SMS.
Verify end to end with a real order in docker compose. Write
team-learning/phase-06-notifications.md (message queues, at-least-once delivery,
idempotency, dead-letter queues).
```

---

### Phase 7 — API Gateway, Full Compose, E2E & Chaos Demo · M

**Tasks**

- [x] Kong DB-less `deploy/compose/kong.yml`: routes per §2.2, JWT plugin (RS256 public key), rate limiting, CORS, correlation-id, request-size limiting, Prometheus plugin. Service ports not published except in a `debug` profile.
- [x] Final `docker-compose.yml`: all services, migration one-shot containers, seed job, `depends_on` with healthchecks, resource limits, `monitoring` profile placeholder.
- [x] `tests/e2e/`: automated API scenario through the gateway — register → login → search → order → poll status → assert Mailpit email → cancel → refund. `make e2e`.
- [x] `scripts/chaos/`: stop/start `payment-service`, poison a notification message — each with the expected observable result (breaker open, retries in logs, DLQ). Simulator-mode scripts (`flaky`, `down` mode) are added by Mahdieh in Track M task M4; link them in the report when merged.
- [x] `docs/reports/communication-strategies.md` — **Part 3 brief report**: sync vs async choices, gRPC contracts across TS/Go, retry/breaker/timeout parameters and why, outbox + idempotency, evidence (log excerpts, metrics, test names).
- [x] README "Run locally with Docker Compose" (prerequisites, `.env`, `make up`, URL table, default accounts, troubleshooting). Reproducibility checked in a fresh clone.
- [ ] **Parisa or Mahdieh follows the README on their own machine.**
- [x] CI: compose stack + e2e on PRs to `main` (path-filtered).

**DoD:** fresh clone → `make up && make seed && make e2e` passes; chaos scripts demonstrate the breaker; report written; a teammate ran it from the README alone.

**Kickoff prompt**

```text
Implement Phase 7 from ROADMAP.md: Kong gateway (DB-less) in compose, the complete
docker-compose stack, an automated e2e test through the gateway, chaos scripts, the
Part 3 communication report, and README run instructions written for a non-developer.
Verify from a clean state (docker compose down -v). Write
team-learning/phase-07-gateway-and-compose.md.
```

---

### Phase 8 — Web Frontend (Next.js) · L (8a / 8b / 8c) · Hossein

Not graded directly, but it makes the demo video convincing and the system real. Hossein builds all UI with Claude Code, **except** the admin Books and Orders sections (Parisa, [Track P](#track-p--admin-panel-books--orders--parisa)).

**8a — Web foundation + admin shell** (runs right after M1, before Phase 6, so Parisa can start early)

- [x] Next.js App Router, TypeScript, Tailwind + shadcn/ui, TanStack Query; typed API client generated from the exported OpenAPI specs (`openapi-typescript`).
- [x] BFF auth: Route Handlers call User Service, store tokens in httpOnly `Secure` `SameSite=Lax` cookies, silent refresh; `proxy.ts` (Next.js 16's middleware) protects routes; admin-only guard for `/admin/**`. Until Phase 7 adds Kong, the BFF calls services directly via env URLs.
- [x] Design system: theme, and shared components — `DataTable` (sorting, pagination), form fields with react-hook-form + zod, `StatusBadge`, `ConfirmDialog`, toasts, empty/loading/error states, a `problem+json` error helper.
- [x] Admin shell: layout with sidebar navigation (Books, Orders, Users, Notifications, Payments), placeholder pages for Parisa's sections.
- [x] **Reference page: Admin → Users** (list with search and pagination, change role) built with the shared components — the pattern Parisa copies.
- [x] `apps/web/README.md` section "How to add an admin page" (folder layout, data fetching, forms, errors, naming).
- [x] `output: 'standalone'` multi-arch Dockerfile; compose entry.
- [x] Finalize [`docs/team-tasks/parisa-admin-panel.md`](docs/team-tasks/parisa-admin-panel.md) with exact paths, component names and API client functions; mark it **Ready**.

**8b — Storefront** (after Phase 7)

- [x] Home, catalog with search/filters/pagination (URL state), book detail with Open Library covers, cart (zustand + localStorage), checkout with address + test-card picker, order confirmation.
- [x] Customer registration page (added in 8b: without it a visitor cannot buy anything).
- [x] Served through Kong at `/`; Playwright smoke test (browse → login → checkout); CI job.

**8c — Account + remaining admin** (after 8b and Track M tasks M1–M2)

- [x] Customer: orders + tracking timeline, cancel / retry payment, profile & addresses, notifications page.
- [x] Admin: Notifications log (resend), **Payments & simulator control panel** (calls Mahdieh's admin simulation API).
- [x] Visual consistency pass over all admin pages, including Parisa's sections.

**8d — Redesign** (before Phase 13, plan: [`docs/ui-redesign-plan.md`](docs/ui-redesign-plan.md), [ADR-0021](docs/adr/0021-website-redesign.md))

- [x] Step 1: colours, fonts, base components, covers from our own server, header, footer, home page, login.
- [x] Step 2: best-seller and low-stock sorting (Product), order statistics (Order).
- [x] Step 3: catalog, book page and best-seller shelf.
- [x] Step 4: cart drawer, checkout, confirmation, account.
- [x] Step 5: admin dashboard and all admin sections.
- [x] Step 6: accessibility, phones, speed, screenshots, learning note.

**DoD:** full purchase journey works in the browser via Kong; admin can manage books and orders (Track P), switch payment to failure mode and see failed orders.

**Kickoff prompts**

```text
Implement Phase 8a (web foundation + admin shell) of ROADMAP.md in apps/web: typed
API client from docs/api/openapi, BFF cookie auth with an admin guard, the shared
component kit, the admin layout, and the Admin → Users reference page. Parisa will
build the Books and Orders admin sections with Cursor by copying this pattern, so keep
it simple and consistent, write "How to add an admin page" in apps/web/README.md, and
finalize docs/team-tasks/parisa-admin-panel.md. Write team-learning/phase-08-frontend.md
(how a web app talks to microservices, BFF, cookies).
```

```text
Implement Phase 8b (storefront) of ROADMAP.md in apps/web using the 8a foundation. Run
it through Kong in compose and verify the purchase journey in the browser.
```

```text
Implement Phase 8c of ROADMAP.md: customer account pages and the remaining admin
sections (notifications, payments + simulator panel), then a consistency pass over all
admin pages.
```

---

### Track M — Payment simulation & API · Mahdieh

**Starts:** at M1 (Phase 5 done). **Brief:** [`docs/team-tasks/mahdieh-payment.md`](docs/team-tasks/mahdieh-payment.md). **Language:** Go, inside Hossein's Phase 4 core. **Review:** Hossein.

| Task | What | Graded under |
|---|---|---|
| M0 | Warm-up: setup, run the stack, first small PR (anytime before M1) | — |
| M1 | Simulation engine: modes `normal / always_fail / timeout / flaky / down`, `failureRate`, latency + jitter, the full magic-card table, correct gRPC code per outcome; table-driven tests | Part 2 "simulate payment errors" |
| M2 | Admin simulation API: `GET/PUT /admin/simulation` (admin-only, validated, stored in `simulation_config`, applied without restart); integration tests; exported OpenAPI | Part 2, Part 3 demo |
| M3 | Payment queries & metrics: `GET /payments?orderId=`; metrics `payments_total{status}`, `payment_simulated_failures_total{mode}`, processing-time histogram; tests | Part 2, Part 5 |
| M4 | Hardening: service coverage ≥ 80%, README "Simulation" section, chaos scripts `scripts/chaos/payment-flaky.sh` and `payment-down-mode.sh` with expected results | Part 3, Part 6 |

**Not in scope for Mahdieh:** gRPC server wiring, idempotency, refunds, DB migrations of the core tables, proto changes, CI pipelines. Ask Hossein if a task seems to need them.

**DoD:** all four tasks merged; simulator modes switchable at runtime from the admin API; Order's circuit breaker opens when mode is `down` or `timeout`; payment-service coverage ≥ 80% in CI.

---

### Track P — Admin panel: Books & Orders · Parisa

**Starts:** when Phase 8a is merged. **Brief:** [`docs/team-tasks/parisa-admin-panel.md`](docs/team-tasks/parisa-admin-panel.md). **Language:** TypeScript/React inside Hossein's Next.js foundation. **Review:** Hossein.

| Task | What |
|---|---|
| P0 | Warm-up: setup, run the stack and the web app, first small PR (anytime before 8a) |
| P1 | Books list: table with search, category filter, pagination, stock column, link to edit |
| P2 | Book create / edit form (validation matching the API), soft delete with confirmation |
| P3 | Stock adjustment dialog on the books list and edit page |
| P4 | Orders list: status filter, date sort, pagination, customer and total columns |
| P5 | Order detail: items, totals, customer, shipping address, tracking timeline; actions "Mark shipped", "Mark delivered", "Cancel" showing only valid transitions; API errors shown as toasts |
| P6 | Polish: loading / empty / error states everywhere, responsive check, before/after screenshots for the docs |

**Not in scope for Parisa:** auth/BFF code, the API client generator, shared components (ask Hossein to add or change one), backend code, storefront or other admin sections, automated browser tests.

**DoD:** an admin can create, edit, delete and restock books and move an order through shipped → delivered (or cancel it) entirely from the UI, against the real services in compose.

---

### Phase 9 — Deployment: Minikube and online server (Part 4 – 20%) · L (9a / 9b)

**9a — Minikube (local)**

- [x] `scripts/k8s/minikube-up.sh`: `minikube start --cpus=4 --memory=6g --cni=calico` (NetworkPolicy support), `metrics-server` addon; namespaces `bookshop`, `kong`, `monitoring`.
- [x] `deploy/k8s/base/<service>/`: Deployment (2 replicas, the web app 1; probes on `/health/*`, requests/limits, non-root + read-only rootfs, rolling updates), Service, ConfigMap, Secret (`secretGenerator` from gitignored env files), HPA (CPU 70% for product/order; web stays at one replica, see [ADR-0016](docs/adr/0016-web-foundation-and-bff.md)), PDB.
- [x] Data tier: one Postgres StatefulSet + init Job (3 DBs/roles), one Mongo StatefulSet + init (2 DBs/users), Redis, RabbitMQ (official images), Mailpit (minikube overlay only).
- [x] Migration Jobs; product seed Job.
- [x] NetworkPolicies: default-deny; gateway → web/services; backend services → their DB server, RabbitMQ, Redis (product only); order → product/payment gRPC; monitoring → `/metrics`. Kong and web cannot reach any DB.
- [x] Kong Ingress Controller (Helm `kong/ingress`), `Ingress` + `KongPlugin`s (jwt, rate-limiting, cors, correlation-id, prometheus); access via `minikube tunnel` on `http://localhost:8088` (the `Secure` login cookies need `localhost`).
- [x] Overlays `minikube` and `ci` (kind, 1 replica, small resources).
- [x] `make k8s-up`, `make k8s-deploy`, `make k8s-e2e` (Phase 7 e2e against the ingress); HPA demo script.
- [x] `docs/runbooks/kubernetes.md`.

**9b — Online demo server** ([ADR-0019](docs/adr/0019-compose-online-kubernetes-on-minikube.md): Compose online, no cloud Kubernetes)

- [x] Production Compose override for one server (2 vCPU / 4 GB RAM / 40 GB disk): Caddy with Let's Encrypt in front of Kong, images pulled from GHCR, only 80/443 public, no example passwords or keys, no Mailpit, RabbitMQ UI or Swagger UI in public.
- [x] Configurable SMTP provider (free tier), hostname (a domain or `sslip.io`).
- [x] Backup and restore note; `docs/runbooks/server.md`.
- [x] Rehearse locally over HTTPS with the e2e tests.
- [x] Public demo in a GitHub Codespace instead of a rented server ([ADR-0023](docs/adr/0023-public-demo-in-codespaces.md)): `make codespace`, e2e tests in the codespace, smoke test against the public URL.

**DoD (9a):** all pods Ready in Minikube; e2e passes through the ingress; HPA scales under load; deleting a pod self-heals; a test pod proves Kong cannot reach Postgres.
**DoD (9b)**, changed by [ADR-0023](docs/adr/0023-public-demo-in-codespaces.md): BookShop reachable over HTTPS at a public URL; the smoke test passes against that URL and e2e passes in the codespace; confirmation emails arrive in Mailpit (no real inbox).

**Kickoff prompts**

```text
Implement Phase 9a (Kubernetes on Minikube) from ROADMAP.md with Kustomize base and
minikube/ci overlays, Kong Ingress Controller, StatefulSets for data, NetworkPolicies,
HPA and PDBs. Deploy to minikube and verify with the e2e test through the ingress.
Explain each manifest briefly as you create it, and write
team-learning/phase-09-kubernetes.md (pods, deployments, services, ingress, scaling,
self-healing) with a hands-on exercise list.
```

```text
Implement Phase 9b (online demo server) from ROADMAP.md: a production Compose override with
Caddy and images from GHCR, secrets generated on the server, backups and a runbook. Rehearse
it locally over HTTPS, then tell me exactly what to provide (server, SSH key, domain, SMTP).
I do all sign-ups and type all secrets myself.
```

---

### Phase 10 — CI/CD with GitHub Actions (Part 5) · M

**Tasks**

- [x] Reusable workflows `_node-service.yml`, `_go-service.yml`: lint → unit → integration (Testcontainers) → build image → Trivy scan; called per service with `paths` filters.
- [x] `contracts.yml`: OpenAPI/AsyncAPI lint, `buf lint` + `buf breaking`.
- [x] **PR pipeline** (`pr.yml`): affected service jobs + compose e2e + **deploy to a throwaway kind cluster** (`overlays/ci`), wait for rollouts, run e2e + k6 smoke.
- [x] **Main pipeline, images** (`deploy.yml`): build **multi-arch** images tagged `sha-<short>` → push to GHCR.
- [ ] **Main pipeline, server** (written, waits for the real server): deploy to the **online server** over SSH (key and host in the `production` **GitHub Environment**) → wait for healthy containers → smoke test against the public URL → go back to the previous tag on failure.
- [x] Manual `workflow_dispatch` to redeploy a given tag (rollback button).
- [x] Budget controls from §7.3 (caching, concurrency groups, GHCR cleanup workflow); status badges in README.
- [ ] Required checks in branch protection (see Phase 0).
- [x] `docs/runbooks/cicd.md` with a pipeline diagram (Mermaid) and how to read a failed run.

**DoD:** a PR shows all checks including the kind deploy; merging to `main` deploys to the server automatically and the smoke test passes; a deliberately broken deploy is rolled back (screenshots in `docs/reports/assets/cicd/`).

**Kickoff prompt**

```text
Implement Phase 10 (CI/CD) from ROADMAP.md: reusable GitHub Actions workflows per
service, contract checks, PR pipeline with a throwaway kind cluster, and main-branch
deployment to the online server over SSH with smoke test and automatic rollback. Respect the
Actions budget rules in §7.3. Explain each workflow step as you write it. Write
team-learning/phase-10-cicd.md (what CI/CD is, how to read a failing pipeline).
```

---

### Phase 11 — Monitoring & Alerting (Part 5) · M

**Tasks**

Scope: one monitoring setup, in Docker Compose ([ADR-0020](docs/adr/0020-monitoring-in-compose.md)).

- [x] Prometheus, Grafana and Alertmanager in `docker-compose.yml` under `--profile monitoring`, configured from `deploy/monitoring/`; Prometheus reads all 5 services, Kong and RabbitMQ; ports bound to `127.0.0.1`; alert emails → Mailpit.
- [x] payment-service: register the standard Go and process collectors, so its CPU and memory appear in `/metrics` like the NestJS services.
- [x] Two dashboards as code (`deploy/monitoring/dashboards/*.json`): **Service health and resources** (up/down, RPS, error %, p95, CPU, memory per service) and **Orders, payments and queues** (orders and payments by result, breaker state, queue depth, DLQ).
- [x] Six alert rules: `ServiceDown`, `HighErrorRate`, `HighCPUUsage`, `HighMemoryUsage`, `CircuitBreakerOpen`, `DLQNotEmpty`.
- [x] Trigger alerts deliberately (chaos scripts) and capture **screenshots** → `docs/reports/assets/monitoring/`.
- [x] `docs/runbooks/monitoring.md`: how to start it, what each alert means and how to respond.

**DoD:** both dashboards show live data from all 5 services; stopping payment-service and placing orders fires `ServiceDown` + `CircuitBreakerOpen`, and the alert emails arrive in Mailpit; a high-resource alert has fired once; screenshots committed.

**Kickoff prompt**

```text
Implement Phase 11 (Monitoring & Alerting) from ROADMAP.md: Prometheus, Grafana and
Alertmanager in the compose monitoring profile, with the two dashboards and six alert
rules from ADR-0020. No monitoring on Minikube and no Grafana Cloud. Fire the alerts on
purpose and capture screenshots. Write team-learning/phase-11-monitoring.md (metrics,
dashboards, alerts, the RED method).
```

---

### Phase 12 — Testing Consolidation & Load Testing (Part 6) · M

**Tasks**

- [x] Coverage audit; fill gaps (payment ≥ 80%, order ≥ 75%, others ≥ 65%); summary table in `docs/reports/testing.md`.
- [x] Test pyramid doc: unit, integration (Testcontainers), e2e (API + Playwright), resilience (chaos), load.
- [x] k6 scripts in `tests/load/`: `smoke.js`, `browse-search.js`, `checkout.js`, `spike.js`; thresholds (`p(95)<500ms`, `http_req_failed<1%`); shared helper `shop.js`.
- [x] Run on compose and Minikube; export HTML reports + JSON summaries to `tests/load/results/<date>/`.
- [x] Experiments with numbers: (1) Redis cache off vs on, (2) 1 replica vs HPA, (3) payment `flaky` under load (breaker protects latency).
- [x] `docs/reports/load-testing.md`: setup, scenarios, result tables/graphs, bottlenecks, fixes.
- [ ] A light load run on the online server (after 9b/10).

**DoD:** all suites green in CI; load results + analysis committed; at least one measured improvement documented.

**Kickoff prompt**

```text
Implement Phase 12 (Testing & Load testing) from ROADMAP.md. Audit and raise coverage,
write the k6 scenarios, run them on compose and minikube, run the three experiments,
and write docs/reports/testing.md and docs/reports/load-testing.md with real numbers.
Write team-learning/phase-12-testing.md including how to read k6 output.
```

---

### Phase 13 — Documentation, Final Report, Demo Video & Submission · M

**Tasks**

- [ ] README final: overview, architecture image, stack table, **public URL**, quick start (compose), Minikube & server guides, URLs & demo credentials, repo map, team, badges.
- [ ] `docs/reports/final-report.md` (**≤ 2000 words**, `scripts/docs/wordcount.sh`): introduction; architecture & design decisions (incl. alternatives); implementation highlights; communication & fault tolerance; deployment (Minikube + online server); CI/CD & monitoring; testing & load results; **challenges faced**; **future improvements** (monitoring on Kubernetes and Grafana Cloud, Kafka, Istio/mTLS, DB instance per service / managed DBs, search engine, real payment & SMS providers, tracing, multi-region, secret management); AI-usage statement; references.
- [ ] API docs PDF: Redocly `build-docs` per spec → HTML → PDF (headless Chrome), merged into `docs/api/api-documentation.pdf`.
- [ ] Report PDF via `scripts/docs/build-pdfs.sh` (Mermaid pre-rendered, then Pandoc or md-to-pdf) → `docs/reports/final-report.pdf`; also the Part 3 report and Part 1 design docs.
- [ ] Demo video (5–8 min) following `docs/runbooks/demo-script.md`: pods/HPA/ingress on Minikube, the public URL, UI purchase, real email received, Grafana dashboards, payment failure → breaker open → alert, HPA scaling under k6, a merge triggering an automatic deploy. Upload unlisted; link in README.
- [ ] `docs/references.md`: all sources, libraries, Open Library data, AI-usage disclosure.
- [ ] Report includes a short **team contributions** line (Hossein: architecture, services, UI, platform; Mahdieh: payment simulation & API; Parisa: admin Books & Orders UI). Parisa and Mahdieh proofread the report; one of them re-runs the README quick start on their own machine.
- [ ] Final traceability check against [§10](#10-requirements-traceability-matrix); tag `v1.0.0-submission`; GitHub Release with PDFs attached.

**DoD:** a grader can clone, read the README, run compose, open the public URL, and find every deliverable in under 5 minutes.

**Kickoff prompt**

```text
Implement Phase 13 from ROADMAP.md. Write the final report (≤2000 words, verify with
the word-count script), build all PDFs, write the demo script, finalize README and
references (including the AI-usage disclosure), and run the full traceability check in
§10, listing any missing item.
```

---

### Phase 14 — Optional Bonus · M

Only after `v1.0.0-submission` is safe:

- [ ] OpenTelemetry distributed tracing (Jaeger, local).
- [ ] Contract testing (Pact) between Order and Payment/Product.
- [ ] Istio/Linkerd experiment: mesh-level retries/breakers vs library-level (Minikube only).

---

## 10. Requirements Traceability Matrix

| # | Assignment requirement | Phase | Evidence (file / artifact) |
|---|---|---|---|
| 1.1 | Architecture diagram | 1 | `docs/architecture/*.md`, `docs/architecture/*.png` |
| 1.2 | Service responsibilities & interfaces | 1 | `docs/architecture/services.md`, `docs/api/openapi/*.yaml`, `proto/` |
| 1.3 | Database choice per service (SQL/NoSQL) | 1 | `docs/database/*.md`, ADR-0004 |
| 1.4 | Tech stack selection | 0–1 | ROADMAP §3, ADR-0002 |
| 1.5 | OpenAPI/Swagger for each service | 1–6 | `docs/api/openapi/*` (design at tag `v0.1.0-design`, generated afterwards), `/docs` per service, Swagger UI container |
| 2.1 | User: register/login with JWT | 2 | `services/user-service/src/auth` + tests |
| 2.2 | User: profile management | 2 | `/users/me`, addresses |
| 2.3 | User: store data securely | 2, 9 | argon2id, per-DB credentials, no secrets in git, NetworkPolicies, non-root containers, TLS online |
| 2.4 | Product: CRUD | 3 | `services/product-service/src/books` |
| 2.5 | Product: search | 3 | `GET /books?q=…` + text index |
| 2.6 | Order: creation and updates | 5 | saga, state machine, admin status updates |
| 2.7 | Order: integrate Payment | 5 | gRPC client (TS → Go) + resilience |
| 2.8 | Payment: success/failure response | 4 | gRPC `ProcessPayment` |
| 2.9 | Payment: simulate errors | 4, Track M | simulation engine + admin endpoint |
| 2.10 | Notification via MQ; email/SMS on order placed | 6 | RabbitMQ consumer, email (Mailpit / real provider), SMS mock |
| 2.D | Source code + Swagger docs | 2–6 | `services/*`, `docs/api` |
| 3.1 | Sync REST/gRPC between services | 5 | Order → Product/Payment gRPC |
| 3.2 | MQ async Order → Notification | 5–6 | outbox + RabbitMQ |
| 3.3 | Retries & circuit breakers | 5 | cockatiel policies + resilience tests |
| 3.D | Fault-tolerance code + brief comms report | 7, Track M | `scripts/chaos/`, `docs/reports/communication-strategies.md` |
| 4.1 | Docker for all services | 2–8 | `services/*/Dockerfile`, `apps/web/Dockerfile` |
| 4.2 | docker-compose | 0, 7 | `docker-compose.yml` |
| 4.3 | Kubernetes deployment | 9 | `deploy/k8s/**` (Minikube + CI overlays) |
| 4.4 | Ingress / API gateway | 7, 9 | Kong (`deploy/compose/kong.yml`, K8s Ingress + KongPlugins) |
| 4.D | Demo video on Kubernetes | 13 | link in README |
| 5.1 | CI/CD build, test, deploy | 10 | `.github/workflows/*` (kind test deploy + server deploy) |
| 5.2 | Prometheus + Grafana | 11 | `deploy/monitoring/**` |
| 5.3 | Alerts (failures, high resource usage) | 11 | alert rules + Alertmanager |
| 5.D | Dashboard screenshot | 11 | `docs/reports/assets/monitoring/*.png` |
| 6.1 | Unit + integration tests (critical services) | 2–6, 12 | `*_test.go`, `*.spec.ts`, Testcontainers, coverage reports |
| 6.2 | Load testing (k6/JMeter) | 12 | `tests/load/*`, `docs/reports/load-testing.md` |
| 6.3 | Final report ≤ 2000 words (challenges, decisions, future) | 13 | `docs/reports/final-report.md/.pdf` |
| S.1 | GitHub repo with everything | 0–13 | public repo |
| S.2 | Compose run instructions | 7 | README |
| S.3 | Report + API docs as PDFs | 13 | `docs/reports/final-report.pdf`, `docs/api/api-documentation.pdf` |
| S.4 | (Optional) deployed link | 9b | README (public HTTPS URL) |
| A.1 | Meaningful commits | all | Conventional Commits, PR history |
| A.2 | Reproducibility docs | all | `docs/runbooks/*`, README, teammate clean-machine runs |
| A.3 | Security & scalability best practices | all | §3.3, HPA, NetworkPolicies, TLS, scans, rate limiting, caching |
| A.4 | Cite external sources | 13 | `docs/references.md` |

---

## 11. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| 16 GB laptops can't run everything in Minikube | Pods pending / OOM | Shared DB servers, small requests/limits, 6 GB Minikube, monitoring only in Compose, `ci` overlay with 1 replica |
| The demo server is one machine | Downtime or lost data | Backups, automatic restart, rollback in the pipeline; Minikube remains a complete fallback for the video |
| ARM server | Images don't start | Multi-arch builds from Phase 2 onward |
| GitHub Actions cache is full (10 GB) | Slower builds | Rules in §7.3; old entries are removed by GitHub |
| Email provider limits / spam folder | Demo email missing | Verified sender domain or provider sandbox; Mailpit fallback; check spam before recording |
| Open Library API rate limits / availability | Seed fails | Fetch once, commit `books.json`; seeding never calls the API |
| Scope creep (full frontend, bonus) | Core unfinished | Frontend after Phase 7; bonus only after `v1.0.0`; services (40%) first |
| Moderate Go experience | Slow review of Payment code | Only one Go service, kept small and idiomatic, with README walkthrough and high test coverage |
| Teammates can't follow the system | Weak learning outcome / defence | Learning note per phase, M1 walkthrough, clean-machine runs in Phases 7 and 13 |
| Teammate code from a different AI agent (Cursor) is inconsistent | Mixed style, bugs | Working reference code to copy (Phase 4 `GET /payments/:id`, Phase 8a Admin → Users), `AGENTS.md` rules, allowed-files list per task, small PRs, Hossein reviews with `/code-review` |
| A team track slips | Simulator panel / chaos demo / demo video blocked | Tracks start right after M1/8a; dependencies listed in §9; Hossein takes over leftover tasks after Phase 11 |
| Teammate needs a change outside their files | Blocked or risky edits | They ask in the PR; Hossein makes shared changes (components, protos, migrations) |
| Long Claude sessions lose context | Inconsistent code | CLAUDE.md conventions, blueprints, one phase per session, a/b splits |
| Secrets leaking | Security | `.env.example` only, secretGenerator from ignored files, GitHub Environment secrets, gitleaks |
| Academic integrity | Penalty | AI-usage disclosure and citations in `docs/references.md` and the report |

---

## 12. Decision Log

Decisions agreed with the lead (2026-12-08); later sessions must respect these unless the lead changes them.

| Topic | Decision |
|---|---|
| Timeline | Flexible → core requirements first, extras after `v1.0.0` |
| Languages | NestJS for User, Product, Order, Notification; **Go for Payment only**; Next.js web |
| Lead's Go level | Some experience → keep Go code simple, idiomatic, well-explained |
| Hardware | 16 GB laptops → shared DB servers, tuned resources |
| Database layout | One PostgreSQL server (3 DBs) + one MongoDB server (2 DBs), separate credentials per service |
| Frontend | Full scope (storefront, account, admin incl. payment simulator panel); Hossein builds all UI with Claude Code except admin Books & Orders (Parisa) |
| Deployment (updated 2026-12-31) | Kubernetes on Minikube ([ADR-0019](docs/adr/0019-compose-online-kubernetes-on-minikube.md)); the public demo runs Docker Compose in a GitHub Codespace, switched on when we present ([ADR-0023](docs/adr/0023-public-demo-in-codespaces.md)) |
| CD | PRs → throwaway kind cluster + smoke tests; `main` → automatic deploy to the server over SSH; no Argo CD |
| Monitoring (updated 2026-12-25) | One setup: Prometheus, Grafana and Alertmanager in Compose, two dashboards, six alerts, emails to Mailpit; no monitoring on Minikube, no Grafana Cloud ([ADR-0020](docs/adr/0020-monitoring-in-compose.md)) |
| Email/SMS | Mailpit locally, real free-tier email provider on the online server; SMS mocked |
| Book data | Open Library (fetched once, committed, cited) |
| Simplifications | Outbox only in Order; JWT access + simple refresh token; one retry queue + DLQ; design-first specs in Phase 1, code-first afterwards (no drift tooling) |
| Team (updated 2026-12-13) | Hossein (lead) builds most of the system; **Mahdieh** owns Track M (Go payment simulation & API) inside Hossein's Payment core; **Parisa** owns Track P (admin Books & Orders UI) inside Hossein's web foundation. Teammates start after M1 (`v0.5.0-services`; Parisa after Phase 8a), use Cursor with `AGENTS.md`, follow briefs in `docs/team-tasks/`. Hossein reviews and merges all their PRs; they don't review his. |
| Repo & AI (updated 2026-12-26) | Public repo; ROADMAP.md and CLAUDE.md committed; AI use disclosed |
| Team size | 3 members, approved by the instructor |
| Learning notes | English, committed with each phase in [team-learning/](team-learning/README.md) from M1 onward |
| Website language (2026-12-14) | Persian, right-to-left; Jalali dates (Asia/Tehran); prices shown in Toman. APIs, gRPC, events, logs stay English; clients translate stable error codes ([ADR-0011](docs/adr/0011-persian-ui-and-localization-boundaries.md)) |
| Currency (2026-12-14) | Iranian rial only (`IRR`); `amountMinor` holds whole rials; Iranian phone/postal formats |
| Test payments (2026-12-14) | Checkout sends the test card number; Order passes it to Payment over gRPC and never stores it; Payment stores last 4 only |
| Browser sessions (2026-12-22) | The browser calls only the web app's `/bff/*` routes, which hold the tokens in cookies ([ADR-0016](docs/adr/0016-web-foundation-and-bff.md)) |
| Website look (2026-12-31) | Redesign before Phase 13: bright colour blocks on a neutral page, light theme only, shop and admin to the same depth, small API additions allowed ([ADR-0021](docs/adr/0021-website-redesign.md)) |
| Gateway (2026-12-23) | Only Kong is published. It believes the customer address only from the web app, on an internal port ([ADR-0018](docs/adr/0018-gateway-in-compose.md)) |
| gRPC stubs (2026-12-14) | Generated per consumer service and committed (no buf needed by teammates or Docker builds) |

---

## 13. Progress Tracker

**State on 2026-12-31:** the services, gateway, the whole website (shop, account, admin), Kubernetes, CI, monitoring and the load tests work. Both team tracks are finished. Open, in this order:

1. **13** report, PDFs, video and submission.

No server is rented: the public demo runs in a GitHub Codespace when we present ([ADR-0023](docs/adr/0023-public-demo-in-codespaces.md)), so the server deploy job of Phase 10 stays off.

Smaller open points: `main` protection (Phase 0), the walkthrough with both teammates (M1), a teammate following the README (Phase 7).

Rows are roughly in execution order.

| Phase | Title | Owner | Status | PR / Tag |
|---|---|---|---|---|
| 0 | Foundation | Hossein | ✅ infra healthy, DB isolation 38/38, CI green (open: turn on `main` protection) | [#1](https://github.com/hosseinzare1/book-shop/pull/1) |
| 1 | Design & Contracts | Hossein | ✅ specs/protos lint clean, Swagger UI shows 5 specs, 15 diagrams exported, CI green | [#3](https://github.com/hosseinzare1/book-shop/pull/3) · `v0.1.0-design` |
| 2 | User Service | Hossein | ✅ register/login/me via compose + curl, 51 tests, coverage 97.9% lines, `make verify` 48/48 | [#5](https://github.com/hosseinzare1/book-shop/pull/5) |
| 3 | Product Service | Hossein | ✅ catalog seeded from Open Library, search/filter via curl, gRPC via grpcurl, concurrency test (50 orders / 10 copies) green, 77 tests, coverage 96.9% lines, `make verify` 55/55 | [#6](https://github.com/hosseinzare1/book-shop/pull/6) |
| 4 | Payment Service core (Go) | Hossein | ✅ gRPC replay, decline and refunds, race tests, 92.8% core coverage, `make verify` 61/61, Track M brief ready | [#7](https://github.com/hosseinzare1/book-shop/pull/7) |
| 5 | Order Service + resilience | Hossein | ✅ 37 tests, 97.02% line coverage, `make verify` 65/65, live decline, breaker recovery and 11 confirmed RabbitMQ publishes | [#8](https://github.com/hosseinzare1/book-shop/pull/8) |
| M1 | Initial version | Hossein | 🟨 Services tagged, 65/65 checks and checkout demo passed. Mahdieh finished Track M and Parisa finished Track P. Walkthrough pending | [`v0.5.0-services`](https://github.com/hosseinzare1/book-shop/tree/v0.5.0-services) |
| 8a | Web foundation + admin shell | Hossein | ✅ admin login, search, paging and role change checked in the browser, customers and visitors blocked, 88 tests, `make verify` 70/70, Track P brief ready | [#29](https://github.com/hosseinzare1/book-shop/pull/29) |
| 6 | Notification Service | Hossein | ✅ 77 tests, 96.29% line coverage, `make verify` 75/75, live Persian emails for all six events, duplicates sent once, delivery after a Mailpit outage, DLQ and admin resend | [#31](https://github.com/hosseinzare1/book-shop/pull/31) |
| 7 | Gateway, Compose, E2E, Chaos | Hossein | ✅ fresh clone passes `make up`, `make seed`, `make e2e` (19 tests) and `make verify` 85/85; admin login through Kong in the browser; breaker and DLQ chaos scripts, Part 3 report (open: teammate follows the README) | [#32](https://github.com/hosseinzare1/book-shop/pull/32) |
| 8b | Storefront | Hossein | ✅ registration, catalog, cart and checkout checked in the browser through Kong; declined card, payment outage and good card gave one confirmed order and its emails; 121 web tests, Playwright test, `make e2e` 19/19, `make verify` 85/85 | [#33](https://github.com/hosseinzare1/book-shop/pull/33) |
| 8c | Account + remaining admin | Hossein | ✅ checked in the browser through Kong: declined order paid again from its email link, still one order; cancel in the timeline; simulator "always fail" → failed order in Admin → back to normal → paid; two failed emails resent; 192 web tests, `make e2e` 19/19, `make verify` 85/85 | [#59](https://github.com/hosseinzare1/book-shop/pull/59) · [#60](https://github.com/hosseinzare1/book-shop/pull/60) |
| 8d | Website redesign | Hossein | ✅ new look for shop, account and admin, sales dashboard, best sellers, covers from our own server (20 ms instead of 1 to 5 s); no accessibility rule broken on 23 pages, 240 web tests, `make e2e` 19/19 ([before and after](docs/reports/ui-redesign.md)) | in review |
| 9 | Deployment (9a Minikube, 9b Online demo) | Hossein | ✅ 9a: on Minikube all pods Ready, e2e 19/19 through the Kong ingress, NetworkPolicies 12/12, product-service scaled 2 → 4 → 2 under load, a deleted pod was replaced; also runs on kind in CI. 9b rehearsed on a laptop over HTTPS, backup restored, deploy script rolled back a broken release; the public demo runs in a GitHub Codespace, e2e 19/19 there, smoke test 4/4 on the public URL, also after a stop and restart (open: sign in once through the public link) | [#35](https://github.com/hosseinzare1/book-shop/pull/35) · [#36](https://github.com/hosseinzare1/book-shop/pull/36) · [#37](https://github.com/hosseinzare1/book-shop/pull/37) · [`v0.8.0-k8s`](https://github.com/hosseinzare1/book-shop/tree/v0.8.0-k8s) |
| 10 | CI/CD | Hossein | 🟨 PR pipeline with kind, Trivy, multi-arch publish; the deploy job for a real server is written but off (no server is rented) | [#36](https://github.com/hosseinzare1/book-shop/pull/36) |
| 11 | Monitoring & Alerts | Hossein | ✅ two dashboards with live data from all 5 services; payment outage fired `ServiceDown` and `CircuitBreakerOpen` with emails in Mailpit; `HighErrorRate`, `HighCPUUsage` and `DLQNotEmpty` fired too; screenshots saved; hanging gRPC reconnect in Order fixed; `make e2e` 19/19, `make verify` 90/90 | [#40](https://github.com/hosseinzare1/book-shop/pull/40) |
| 12 | Testing & Load | Hossein | ✅ coverage: payment 93.2%, order 97.3%, others 91% or more, higher limits in CI; k6 runs on Compose and Minikube with three experiments (cache, autoscaling, failing payments); shared database reads cut p95 without Redis from 225 to 28 ms; `make e2e` 19/19, `make verify` 90/90 (open: a light run on the real server) | [#61](https://github.com/hosseinzare1/book-shop/pull/61) · [#62](https://github.com/hosseinzare1/book-shop/pull/62) |
| 13 | Docs, Report, Video, Submission | Hossein | ⬜ | `v1.0.0-submission` |
| 14 | Bonus (optional) | Hossein | ⬜ | |

**Team tracks**

| Task | Title | Owner | Status | PR |
|---|---|---|---|---|
| M0 | Warm-up | Mahdieh | ✅ finished, confirmed by Hossein (open: the setup row for this machine) | |
| M1 | Simulation engine | Mahdieh | ✅ five modes, magic cards, latency/jitter, validated env config; CI race tests green, coverage 93.3%; live orders: decline 402, technical 503, `down` 503 fast | [#18](https://github.com/hosseinzare1/book-shop/pull/18) |
| M2 | Admin simulation API | Mahdieh | ✅ `GET/PUT /admin/simulation`, admin only; live: `down` → order 503, survives restart, `normal` → 201 without a restart | [#19](https://github.com/hosseinzare1/book-shop/pull/19) |
| M3 | Payment queries & metrics | Mahdieh | ✅ `GET /payments?orderId=` for owner and admin, 404 for others; three payment metrics checked on `/metrics` | [#20](https://github.com/hosseinzare1/book-shop/pull/20) |
| M4 | Coverage, docs, chaos scripts | Mahdieh | ✅ 93.4% coverage in CI, README Simulation section; both chaos scripts run live on the service ports, breaker opened and recovered ; run through Kong in Phase 7 | [#21](https://github.com/hosseinzare1/book-shop/pull/21) |
| P0 | Warm-up | Parisa | ✅ setup on Windows 10 added to the verified setups | [#51](https://github.com/hosseinzare1/book-shop/pull/51) |
| P1 | Admin books list | Parisa | ✅ search, category filter, sorting and paging kept in the URL; checked in the browser | [#52](https://github.com/hosseinzare1/book-shop/pull/52) |
| P2 | Book create / edit / delete | Parisa | ✅ one form with field errors in Persian; create, edit, duplicate ISBN and delete checked in the browser | [#53](https://github.com/hosseinzare1/book-shop/pull/53) |
| P3 | Stock adjustment | Parisa | ✅ dialog on the list and edit page; +5 shown at once, too many removed gives the Persian error | [#54](https://github.com/hosseinzare1/book-shop/pull/54) |
| P4 | Admin orders list | Parisa | ✅ status filter and page kept in the URL; failed payments filtered in the browser | [#55](https://github.com/hosseinzare1/book-shop/pull/55) |
| P5 | Order detail & status actions | Parisa | ✅ live: confirmed → shipped → delivered and cancel, with the emails in Mailpit; only valid buttons shown | [#56](https://github.com/hosseinzare1/book-shop/pull/56) |
| P6 | Admin polish | Parisa | ✅ loading, empty and error states, 375 px and wide windows, keyboard; stock column visible on a laptop screen | [#57](https://github.com/hosseinzare1/book-shop/pull/57) |

Legend: ⬜ not started · 🟨 in progress · ✅ done
