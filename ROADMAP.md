# BookShop — Microservices Implementation Roadmap

> Course: **Scalable Systems** (MSc Computer Science) · Practical Assignment: *Design, Develop, and Deploy a Microservice-based Application*
> Domain: **Online Book Shop** · Team: 3 people (team size approved by the instructor) · Repository: one private Git monorepo (code + docs), shared with the instructor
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
| 4. Containerization & Deployment | 20% | Docker, compose, K8s, ingress/gateway | Phases 7, 9: Dockerfiles, `docker-compose.yml`, Kustomize YAML, Kong Ingress, HPA, Minikube **and** a public cloud cluster, demo video |
| 5. CI/CD & Monitoring | 10% | Working pipelines, monitoring, alerts | Phases 10–11: GitHub Actions build/test/deploy (kind test cluster → cloud), Prometheus + Grafana + alerts, screenshots |
| 6. Testing & Reporting | 5% | Unit/integration tests, load test, report | Phases 12–13: Testcontainers integration tests, k6 load tests with results, final report ≤ 2000 words |

**Submission checklist (from the brief)** — all verified in Phase 13:

- [ ] GitHub repository with all code, configs and documentation (private, instructor added)
- [ ] Instructions to run locally with Docker Compose (README)
- [ ] Final report **as PDF** (≤ 2000 words)
- [ ] API documentation **as PDF**
- [ ] Demo video of services running on Kubernetes
- [ ] Grafana/Prometheus dashboard screenshot
- [ ] Link to the deployed application (cloud — optional in the brief, **primary target for us**)
- [ ] Meaningful commits throughout (Conventional Commits, small PRs)
- [ ] External sources cited + AI-usage disclosure (`docs/references.md`)

**Principle:** every bullet in the assignment maps to a concrete file in the repo (see [§10](#10-requirements-traceability-matrix)). Graders should never have to search.

**Simplicity rule:** we build what the brief asks for, done well, and stop there. Anything beyond the brief must either make the demo convincing (frontend) or produce a measurable result for the report (cache, HPA). Everything else is listed as "future improvement" in the report instead of being built.

---

## 2. System Overview

### 2.1 Context

A customer browses and searches books, registers/logs in, places an order, pays (simulated), and receives an email confirmation (plus a mocked SMS). An admin manages the catalog, updates order status (shipped/delivered), and can switch the payment simulator into failure modes for demos.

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
    NS -->|SMTP| MAIL[Mailpit local /<br/>email provider in cloud]
    NS -->|SMS adapter| SMS[SMS mock]

    subgraph Observability
      PROM[Prometheus / Grafana Alloy] --> GRAF[Grafana / Grafana Cloud]
      PROM --> AM[Alerting]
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

    C->>G: POST /api/orders (JWT, Idempotency-Key)
    G->>O: forward (JWT verified)
    O->>P: gRPC GetBooks(ids) — current prices
    O->>O: INSERT order (PENDING) + items
    O->>P: gRPC ReserveStock(orderId, items)
    alt out of stock
        O->>O: status = REJECTED
        O-->>C: 409 Conflict
    end
    O->>Pay: gRPC ProcessPayment(orderId, amount, idempotencyKey)  [timeout + retry + circuit breaker]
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
| Email | **Mailpit** locally (fake inbox) · **free-tier transactional email provider** over SMTP in the cloud (e.g. Brevo/Resend — chosen in Phase 9b) | Same Nodemailer code, different SMTP config. SMS: provider interface + mock adapter (logged + stored). |
| Containers | Docker multi-stage; Go → distroless non-root; Node → slim non-root; **multi-arch** (amd64 + arm64) builds | Small, secure images that also run on ARM free-tier nodes. |
| Local orchestration | **Docker Compose** (profiles: default, `monitoring`) | Required by the brief. |
| Kubernetes | **Kustomize** base + overlays: `minikube`, `ci` (kind), `cloud` | Plain YAML deliverables; Helm only for 3rd-party charts (Kong, monitoring). |
| Cloud | **Free-tier managed Kubernetes, provider chosen in Phase 9b** (candidates: Oracle Cloud Always Free OKE — $0, ARM nodes; DigitalOcean DOKS via GitHub Student Pack credit) | Public demo link without cost; manifests stay provider-neutral. |
| K8s scalability & security | Probes, requests/limits, **HPA**, **PDBs**, **NetworkPolicies** (DB servers reachable only from backend services; gateway/web can't reach DBs), non-root securityContext, TLS via cert-manager + Let's Encrypt in cloud | "Best practices for security and scalability". |
| CI/CD | **GitHub Actions** + **GHCR**: PRs → tests + deploy to throwaway **kind** cluster + smoke tests; merge to `main` → build & push images → **deploy to the cloud cluster** + smoke test + rollback on failure | Fully automated build/test/deploy with no extra CD tool. Budgeted for private-repo Actions minutes (path filters, caching). |
| Security scanning | **Trivy** (images), **Dependabot**, **gitleaks** | Cheap, visible security practice. |
| Monitoring | **Minikube/compose:** kube-prometheus-stack (Prometheus, Grafana, Alertmanager → Mailpit). **Cloud:** Grafana Alloy agent → **Grafana Cloud free tier** (metrics, dashboards, alerting → email) | Full stack where resources allow; lightweight agent on small free nodes. Same dashboard JSON and alert rules in both. |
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
| POST | `/auth/register` | public | validates, argon2id hash, publishes `user.registered` |
| POST | `/auth/login` | public | access + refresh token; rate-limited |
| POST | `/auth/refresh` | refresh token | issues new access token |
| POST | `/auth/logout` | user | revokes refresh token |
| GET / PATCH | `/users/me` | user | profile management |
| PUT | `/users/me/password` | user | requires current password; revokes refresh tokens |
| GET/POST/PATCH/DELETE | `/users/me/addresses[/:id]` | user | shipping addresses |
| GET | `/admin/users` | admin | paginated list |
| PATCH | `/admin/users/:id/role` | admin | promote/demote |

**Schema:** `users(id uuid pk, email citext unique, password_hash, full_name, phone, role, created_at, updated_at)`, `addresses(id, user_id fk, line1, line2, city, postal_code, country, is_default)`, `refresh_tokens(id, user_id fk, token_hash, expires_at, revoked_at)`.

### 4.2 Product Service (Books) — NestJS · MongoDB `product_db` · Redis · `:4002` / gRPC `:5002`

**Responsibilities:** book catalog CRUD, categories, search/filter/sort/paginate, stock & reservations, caching.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/books` | public | `q` (full-text), `category`, `author`, `minPrice`, `maxPrice`, `inStock`, `sort`, `page`, `limit` |
| GET | `/books/:id` | public | cached |
| POST | `/books` | admin | create |
| PUT / PATCH | `/books/:id` | admin | update (invalidates cache) |
| DELETE | `/books/:id` | admin | soft delete |
| PATCH | `/books/:id/stock` | admin | adjust inventory |
| GET | `/categories` | public | |

**gRPC `product.v1.ProductService`:** `GetBooks(ids)`, `ReserveStock(order_id, items)`, `CommitStock(order_id)`, `ReleaseStock(order_id)` — all **idempotent by `order_id`**.

**Stock without multi-document transactions:** each item is reserved with an atomic conditional update (`findOneAndUpdate({_id, 'stock.available': {$gte: qty}}, {$inc: {...}})`). If any item fails, the items already reserved in that call are released (local compensation). A `reservations` document per order makes the calls idempotent. A scheduled sweeper (every minute) releases reservations past `expiresAt` — safety net if Order never commits/releases. This keeps MongoDB single-node (no replica set needed).

**Schema:**
`books { _id, isbn (unique), openLibraryId, title, slug (unique), authors[], description, categories[], publisher, publishedYear, language, pages, price{amountMinor, currency}, stock{available, reserved}, coverUrl, deletedAt, createdAt, updatedAt }` — text index on `title, authors, description`; indexes for filters.
`reservations { _id: orderId, items[{bookId, qty}], status: RESERVED|COMMITTED|RELEASED, expiresAt }`.

### 4.3 Order Service — NestJS · PostgreSQL `order_db` · `:4003`

**Responsibilities:** order creation (saga orchestrator), state machine, tracking history, cancellation (+refund), payment retry, admin status updates, events via outbox.

**State machine:** `PENDING → STOCK_RESERVED → CONFIRMED → SHIPPED → DELIVERED`; failure branches `REJECTED` (no stock), `PAYMENT_FAILED` (retryable), `CANCELLED` (refund if paid).

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/orders` | user | header `Idempotency-Key`; runs saga |
| GET | `/orders` | user | my orders, paginated |
| GET | `/orders/:id` | owner/admin | includes status history (tracking) |
| POST | `/orders/:id/pay` | owner | retry a `PAYMENT_FAILED` order |
| POST | `/orders/:id/cancel` | owner/admin | releases stock / refunds |
| GET | `/admin/orders` | admin | filter by status |
| PATCH | `/admin/orders/:id/status` | admin | SHIPPED / DELIVERED (validated transitions) |

**Schema:** `orders(id, user_id, customer_email, customer_phone, status, total_minor, currency, shipping_address jsonb, idempotency_key, unique(user_id, idempotency_key), payment_id, created_at, updated_at, version)`, `order_items(id, order_id fk, book_id, title_snapshot, unit_price_minor, qty)`, `order_status_history(id, order_id, from_status, to_status, reason, at)`, `outbox_events(id uuid, aggregate_id, type, payload jsonb, created_at, published_at, attempts)`.

### 4.4 Payment Service — Go · PostgreSQL `payment_db` · `:4004` / gRPC `:5004`

**Responsibilities:** simulate payment processing, success/failure responses, **error simulation**, idempotency, refunds, audit trail.

**gRPC `payment.v1.PaymentService`:** `ProcessPayment(order_id, amount, currency, method, idempotency_key)`, `RefundPayment(payment_id)`, `GetPayment(id)`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/payments/:id` | owner/admin | |
| GET | `/payments?orderId=` | owner/admin | |
| GET / PUT | `/admin/simulation` | admin | runtime failure config |

**Error simulation (runtime + env configurable):**

- Magic test card numbers → `success`, `card_declined`, `insufficient_funds`, `processing_error`, `timeout` (only last4 stored, never full numbers).
- Global `failureRate` (0–1), `latencyMs` + jitter, `mode` (`normal | always_fail | timeout | flaky | down`) → drives the circuit-breaker demo.
- **Business failures** (declined → `FAILED_PRECONDITION`, don't retry) vs **technical failures** (`UNAVAILABLE` / `DEADLINE_EXCEEDED` → retry).

**Schema:** `payments(id, order_id, idempotency_key unique, amount_minor, currency, status, method, card_last4, failure_code, failure_reason, created_at, updated_at)`, `payment_events(id, payment_id, type, data jsonb, at)` (append-only ledger), `simulation_config(single row)`.

### 4.5 Notification Service — NestJS · MongoDB `notification_db` · `:4005`

**Responsibilities:** consume events, render templates, send email (SMTP: Mailpit locally, email provider in cloud) and SMS (mock adapter), idempotent processing, retry & DLQ, notification history.

**Consumes:** `user.registered` (welcome), `order.confirmed` (order placed — the brief's core requirement), `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/notifications/me` | user | my notification history |
| GET | `/admin/notifications` | admin | filter by status/channel |
| POST | `/admin/notifications/:id/resend` | admin | manual retry |

**Schema:** `notifications { _id, eventId, eventType, userId, channel (email|sms), recipient, template, subject, status (SENT|FAILED|RETRYING), attempts, error, sentAt, createdAt }` (unique `(eventId, channel)`, TTL index on `createdAt`).

### 4.6 Web — Next.js · `:3000`

Pages: home/featured, catalog with search & filters, book detail, cart (client state), checkout (address + test-card picker), order list & tracking timeline, profile & addresses, notifications; admin: books CRUD + stock, orders status, **payment simulator switch** (for the live demo).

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
- **One retry queue** `notification.retry` (message TTL 30 s, dead-letters back to `notification.q`); after **5 attempts** → `notification.dlq`.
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
│   ├── runbooks/                    # setup, run, kubernetes, cloud, cicd, monitoring, demo script
│   └── references.md                # citations + AI-usage disclosure
├── deploy/
│   ├── compose/                     # kong.yml, db init scripts, prometheus/grafana provisioning
│   ├── k8s/
│   │   ├── base/                    # per-service Deployment/Service/ConfigMap/HPA/PDB/NetPol
│   │   └── overlays/{minikube,ci,cloud}/
│   └── monitoring/                  # dashboards JSON, alert rules, Helm values, Alloy config
├── tests/
│   ├── e2e/                         # API-level end-to-end checkout test
│   └── load/                        # k6 scripts + results/
├── scripts/                         # dev, seeding (Open Library fetch), chaos demo, pdf build
├── .github/workflows/
├── docker-compose.yml
├── Makefile
├── CLAUDE.md                        # AI session context & conventions (committed)
├── ROADMAP.md                       # this file (committed)
├── README.md
└── team-learning/                   # ⚠️ gitignored — onboarding notes for teammates
```

---

## 7. Team Organization & Workflow

### 7.1 Roles

| Person | Role | Responsibilities |
|---|---|---|
| **Lead (full-stack)** | Builds everything | Drives every Claude Code session, owns all commits and merges |
| **Teammate A** | Learner & reviewer — platform track | Reviews PRs for Phases 7, 9, 10, 11 with the non-developer review checklist (`team-learning/README.md`); runs the system locally from the runbooks; follows the K8s/CI/monitoring learning notes |
| **Teammate B** | Learner & reviewer — quality track | Reviews PRs for Phases 1, 12, 13; runs the e2e and load tests from the runbooks; proofreads the report and the demo script |

Teammates have GitHub access only (no Claude Code). Their learning happens through the `team-learning/` notes, reviewing PRs, and running the system themselves. If they want to practise building with AI, free tools are enough for the exercises in the learning notes.

A side benefit: **if a teammate can run the system from the README and runbooks alone, our reproducibility requirement is proven.**

### 7.2 Git workflow

- `main` is protected: PR + passing CI required (review by a teammate encouraged, not blocking).
- Short-lived branches: `feat/order-saga`, `fix/payment-timeout`, `docs/adr-gateway`, `ci/kind-deploy`.
- **Conventional Commits** (`feat(order): add outbox relay`) enforced by commitlint — the brief requires *each commit to reflect meaningful progress*.
- One phase ≈ one or a few PRs. Milestone tags: `v0.1.0-design`, `v0.5.0-services`, `v0.8.0-k8s`, `v1.0.0-submission`.
- Never commit secrets: `.env.example` only; gitleaks in CI.

### 7.3 GitHub Actions budget (private repo)

Free plan: ~2,000 Actions minutes/month and 500 MB package storage (GitHub Pro via Student Pack: ~3,000 min / 2 GB — check current limits). Rules:

- Per-service jobs run only when that service's files change (`paths` filters).
- kind deploy test runs only on PRs targeting `main` that touch `services/`, `apps/`, `deploy/` or `proto/`.
- Dependency + Docker layer caching everywhere; `concurrency` cancels superseded runs.
- GHCR retention: keep the last ~5 images per service (cleanup workflow).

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
   - write `team-learning/phase-XX-<name>.md` (gitignored) — plain language: *what was built, why, how to see it working yourself, what to look for when reviewing the PR, and how you would prompt an AI to build something similar*,
   - commit with Conventional Commits and open a PR, asking the assigned teammate to review.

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
    P1 --> P4[4 Payment - Go]
    P2 & P3 & P4 --> P5[5 Order + gRPC + resilience]
    P5 --> P6[6 Notification + RabbitMQ]
    P6 --> P7[7 Gateway, Compose E2E, Chaos]
    P7 --> P8[8 Web Frontend]
    P7 --> P9[9a Minikube / 9b Cloud]
    P9 --> P10[10 CI/CD]
    P9 --> P11[11 Monitoring & Alerts]
    P8 & P10 & P11 --> P12[12 Testing & Load]
    P12 --> P13[13 Docs, Report, Video, Submission]
    P13 -.optional.-> P14[14 Bonus]
```

**Parallelism:** after Phase 1, Phases 2, 3, 4 are independent (separate branches/sessions). Phase 8 can run in parallel with 9–11.

Size: **S** short session · **M** one full session · **L** split into a/b sessions.

---

### Phase 0 — Foundation & Repository Setup · S

**Goal:** a clean monorepo where any later session can start immediately.

**Tasks**

- [ ] `git init` ✅; create the **private** GitHub repo, protect `main`, add teammates and instructor. *(GitHub repo: pending — lead creates it)*
- [x] Directory skeleton from [§6](#6-repository-layout); keep `.gitignore` (`team-learning/` stays ignored), `.editorconfig`, `.gitattributes`.
- [x] Toolchain pinning: `packageManager` (pnpm), `.nvmrc`, Go version in `services/payment-service/go.mod`; `docs/runbooks/setup.md` (Docker Desktop, Node LTS, pnpm, Go, buf, kubectl, minikube, helm, k6) for macOS/Windows/Linux.
- [x] `pnpm-workspace.yaml` (apps/web + TS services).
- [x] Root `Makefile` stubs: `help`, `up`, `down`, `logs`, `seed`, `test`, `lint`, `proto`, `e2e`, `k8s-up`, `k8s-deploy`, `load-test`, `docs-pdf`.
- [x] `docker-compose.yml` with **infrastructure only**: one `postgres` (init script creates `user_db`, `order_db`, `payment_db`, each with its own role and no cross-grants), one `mongo` (init script creates `product_db`, `notification_db` with per-DB users), `redis`, `rabbitmq` (management + prometheus plugins), `mailpit`. Healthchecks + named volumes. `.env.example`.
- [x] `CLAUDE.md`: project summary, stack, conventions (naming, ports, error format RFC 9457 `application/problem+json`, money in minor units, UUIDs, UTC ISO-8601 timestamps, logging fields, health/metrics endpoints), "how to verify", commit rules, the simplicity rule (§1), and "always update ROADMAP §13 + team-learning note".
- [x] Commit tooling: commitlint + husky, PR template (with a "how to test this" section for reviewers), CODEOWNERS. *(hook file `.husky/commit-msg` still to be added by the lead; CODEOWNERS owner placeholder until the repo exists)*
- [x] Minimal CI: `.github/workflows/ci.yml` (markdown/YAML lint, gitleaks), Dependabot config. *(green on the first PR still to be confirmed)*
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

- [ ] `docs/architecture/`: C4 Level 1 (context) + Level 2 (containers) in Mermaid; deployment views (Minikube & cloud); sequence diagrams: register/login, browse/search, checkout success, checkout payment failure, circuit breaker open, notification retry/DLQ. PNG/SVG exports via mermaid-cli.
- [ ] `docs/architecture/services.md`: responsibilities, owned data, published/consumed events, dependencies per service.
- [ ] `docs/api/openapi/{user,product,order,payment,notification}.yaml` — OpenAPI 3.1 design specs (schemas, examples, `problem+json` errors, bearer JWT, pagination). Lint with Redocly.
- [ ] `proto/product/v1/product.proto`, `proto/payment/v1/payment.proto`; `buf.yaml`, `buf.gen.yaml` (ts-proto + Go targets); `buf lint` passing.
- [ ] `docs/api/asyncapi.yaml` — events, envelope, routing keys, queues, retry/DLQ.
- [ ] `docs/database/`: ER diagrams (Mermaid `erDiagram`) for the 3 Postgres DBs; document schemas + indexes for the 2 Mongo DBs; **justification per DB choice** (SQL vs NoSQL) and the shared-server/separate-DB decision.
- [ ] ADRs: `0004-database-per-service` (logical separation on shared servers), `0005-grpc-for-internal-sync`, `0006-rabbitmq-over-kafka`, `0007-kong-gateway`, `0008-saga-orchestration-and-outbox`, `0009-jwt-rs256`, `0010-design-first-then-code-first-openapi`.
- [ ] Swagger UI container in compose showing all 5 specs (`http://localhost:8081`).
- [ ] CI: OpenAPI/AsyncAPI lint, `buf lint`, `buf breaking` against `main`.
- [ ] Tag `v0.1.0-design` (freezes the Part 1 design).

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

- [ ] Scaffold NestJS; config validation, `nestjs-pino` JSON logs with request-id, `@nestjs/terminus` health, Prometheus metrics (HTTP RED metrics), global `problem+json` exception filter, `helmet`, validation pipe, graceful shutdown.
- [ ] Prisma schema + migrations per §4.1; seed an admin user from env.
- [ ] Auth: argon2id; RS256 key pair (dev keys generated by `scripts/gen-jwt-keys.sh`, never committed); access token + refresh token (hashed, revocable); logout; login rate limiting (`@nestjs/throttler`); reusable `JwtAuthGuard` + `RolesGuard` verifying with the public key.
- [ ] Profile, password change, addresses; admin endpoints.
- [ ] Publish `user.registered` directly to RabbitMQ with publisher confirms; if the broker is down, log + metric and continue (registration must not fail because of a welcome email).
- [ ] `@nestjs/swagger` at `/docs`; `pnpm openapi:export` writes `docs/api/openapi/user.yaml`.
- [ ] Tests: unit (services, guards), integration with Testcontainers Postgres (register → login → refresh → profile).
- [ ] Multi-stage, multi-arch-ready Dockerfile (non-root); add to compose with healthcheck.
- [ ] CI job `ci-user-service` (lint, test, build) with path filters — written as a reusable workflow for other Node services.
- [ ] `services/user-service/README.md` documents the blueprint.

**DoD:** register/login/me via curl through compose; coverage ≥ 70%; CI green.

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

- [ ] Copy the NestJS blueprint; Mongoose models + indexes per §4.2.
- [ ] REST: CRUD (admin), soft delete, text search + filters + sort + pagination, categories.
- [ ] Redis cache-aside for `GET /books/:id` and first search pages; invalidation on writes; cockatiel breaker → bypass cache when Redis fails; cache hit/miss metrics.
- [ ] gRPC server (`@nestjs/microservices`, ts-proto types): `GetBooks`, `ReserveStock`, `CommitStock`, `ReleaseStock` with atomic conditional updates + local compensation + idempotency by `order_id`; scheduled sweeper releasing expired reservations.
- [ ] `scripts/seed/fetch-openlibrary.ts`: fetch ~300 books once (several subjects) via the Open Library API (rate-limited, polite User-Agent without personal data) → committed `scripts/seed/books.json` (title, authors, ISBN, year, subjects, cover URL) + generated prices/stock; `make seed` loads it. Cite Open Library in `docs/references.md`.
- [ ] Tests: unit (query builder, reservation logic), integration with Testcontainers Mongo + Redis, **concurrency test proving no overselling**, gRPC tests.
- [ ] Dockerfile, compose entry, CI job (reusing the Node workflow); export OpenAPI.

**DoD:** search/filter works via curl; seeded catalog visible; concurrency test green; CI green.

**Kickoff prompt**

```text
Implement Phase 3 (Product Service, NestJS + MongoDB + Redis) from ROADMAP.md using
the NestJS blueprint from user-service, docs/api/openapi/product.yaml and
proto/product/v1. Include the Open Library seed script and a concurrency test proving
stock can't be oversold. Write team-learning/phase-03-product-service.md (MongoDB
documents, indexes & search, caching, atomic updates).
```

---

### Phase 4 — Payment Service (Go + PostgreSQL) · M

**Tasks**

- [ ] Go layout: `cmd/server`, `internal/{api,grpcserver,payment,simulation,store,config,observability}`; `slog` JSON logs; env config; graceful shutdown; health + Prometheus metrics (HTTP + gRPC interceptors).
- [ ] pgx + sqlc + goose migrations per §4.4.
- [ ] gRPC `ProcessPayment` with **idempotency** (same key → same result, no double charge, safe under concurrent duplicates), `RefundPayment`, `GetPayment`; correct gRPC status codes (business vs technical).
- [ ] Simulation engine: magic cards, failure rate, latency/jitter, modes, runtime admin endpoint, env defaults.
- [ ] REST with chi + Huma (OpenAPI 3.1 generated, exported to `docs/api/openapi/payment.yaml`); JWT verification with the public key; admin role check.
- [ ] Append-only `payment_events` ledger; never store full card numbers.
- [ ] **Most thorough tests** (critical service): table-driven unit tests for every simulation outcome, idempotency race test, refund rules; integration tests with Testcontainers Postgres + real gRPC server; **coverage ≥ 80%**.
- [ ] Distroless multi-arch Dockerfile; compose; CI job `ci-payment-service` (golangci-lint, `go test -race`, coverage artifact, build).
- [ ] `services/payment-service/README.md` explaining the Go structure for reviewers.

**DoD:** `grpcurl` calls succeed/fail as configured; idempotency proven by tests; coverage ≥ 80% in CI.

**Kickoff prompt**

```text
Implement Phase 4 (Payment Service in Go) from ROADMAP.md. Contract: proto/payment/v1
and docs/api/openapi/payment.yaml. I have some Go experience, so keep the code idiomatic
and simple and explain non-obvious Go patterns in comments/README. Error simulation and
idempotency are graded — test them exhaustively (≥80% coverage). Write
team-learning/phase-04-payment-service.md (idempotency, simulating failures, why tests
matter most here, how a TS service talks to a Go service).
```

---

### Phase 5 — Order Service + gRPC + Resilience (Part 2 & 3) · L (5a / 5b)

**5a — Core**

- [ ] Copy the NestJS blueprint; Prisma schema per §4.3.
- [ ] Generated gRPC clients (ts-proto) for Product & Payment.
- [ ] Saga orchestrator per §2.3 with an explicit state machine (transition table + guard), status history, `Idempotency-Key` handling.
- [ ] Endpoints: create, list, get (tracking), pay-retry, cancel (release/refund), admin list & status update.

**5b — Resilience & outbox**

- [ ] cockatiel policies per §5.3 (timeout → retry only on transient codes, exp. backoff + jitter → circuit breaker) per downstream client; breaker-state metric + logs on state change.
- [ ] Transactional outbox: event rows written in the same Prisma transaction; relay worker (`FOR UPDATE SKIP LOCKED`, safe with multiple replicas) publishes with publisher confirms.
- [ ] Tests: state machine & saga branches (mocked clients); resilience tests (fake gRPC server that fails N times / hangs → assert retries, breaker opening, fallback); integration with Testcontainers Postgres + RabbitMQ.
- [ ] Dockerfile, compose, CI job; export OpenAPI.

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

### Phase 6 — Notification Service + RabbitMQ (Part 2 & 3) · M

**Tasks**

- [ ] Copy the NestJS blueprint; Mongoose model per §4.5.
- [ ] RabbitMQ topology declared in code (exchange, main queue, one retry queue with TTL, DLQ).
- [ ] Consumer: manual ack, prefetch limit, dedupe by `(eventId, channel)`, attempt counting via headers, DLQ after 5 attempts.
- [ ] `EmailChannel`: Nodemailer over SMTP (config-only switch between Mailpit and a real provider), Handlebars templates per event. `SmsChannel` interface + `MockSmsProvider` (logged + stored).
- [ ] REST history endpoints + admin resend; export OpenAPI.
- [ ] Metrics: consumed/failed/retried, send latency (DLQ depth comes from RabbitMQ's exporter).
- [ ] Tests: unit (templates, dedupe, retry routing), integration with Testcontainers RabbitMQ + Mongo + Mailpit (assert email arrived via Mailpit API).
- [ ] Dockerfile, compose, CI job.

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

- [ ] Kong DB-less `deploy/compose/kong.yml`: routes per §2.2, JWT plugin (RS256 public key), rate limiting, CORS, correlation-id, request-size limiting, Prometheus plugin. Service ports not published except in a `debug` profile.
- [ ] Final `docker-compose.yml`: all services, migration one-shot containers, seed job, `depends_on` with healthchecks, resource limits, `monitoring` profile placeholder.
- [ ] `tests/e2e/`: automated API scenario through the gateway — register → login → search → order → poll status → assert Mailpit email → cancel → refund. `make e2e`.
- [ ] `scripts/chaos/`: set payment simulator to `flaky`/`down`, stop `payment-service`, restore — each with the expected observable result (breaker open, retries in logs, DLQ).
- [ ] `docs/reports/communication-strategies.md` — **Part 3 brief report**: sync vs async choices, gRPC contracts across TS/Go, retry/breaker/timeout parameters and why, outbox + idempotency, evidence (log excerpts, metrics, test names).
- [ ] README "Run locally with Docker Compose" (prerequisites, `.env`, `make up`, URL table, default accounts, troubleshooting). **Teammate A follows it on a clean machine** — reproducibility check.
- [ ] CI: compose stack + e2e on PRs to `main` (path-filtered).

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

### Phase 8 — Web Frontend (Next.js) · L (8a storefront / 8b account + admin)

Not graded directly, but it makes the demo video convincing and the system real.

**Tasks**

- [ ] Next.js App Router, TypeScript, Tailwind + shadcn/ui, TanStack Query; typed API client generated from the exported OpenAPI specs (`openapi-typescript`).
- [ ] BFF auth: Route Handlers call User Service, store tokens in httpOnly `Secure` `SameSite=Lax` cookies, silent refresh; middleware protects routes.
- [ ] **8a Storefront:** home, catalog with search/filters/pagination (URL state), book detail with Open Library covers, cart (zustand + localStorage), checkout with address + test-card picker, order confirmation.
- [ ] **8b Account & Admin:** orders + tracking timeline, cancel / retry payment, profile & addresses, notifications page; admin: books CRUD + stock, orders status, **payment simulator control panel**.
- [ ] Loading/empty/error states, accessible, responsive.
- [ ] `output: 'standalone'` multi-arch Dockerfile; served through Kong at `/`.
- [ ] Playwright smoke test (browse → login → checkout); CI job.

**DoD:** full purchase journey works in the browser via Kong; admin can switch payment to failure mode and see failed orders.

**Kickoff prompt**

```text
Implement Phase 8a (storefront) of ROADMAP.md in apps/web, generating a typed client
from docs/api/openapi and using the BFF cookie auth pattern. Run it through Kong in
compose and verify the purchase journey in the browser. Write
team-learning/phase-08-frontend.md (how a web app talks to microservices, BFF, cookies).
```

---

### Phase 9 — Kubernetes: Minikube and Cloud (Part 4 – 20%) · L (9a / 9b)

**9a — Minikube (local)**

- [ ] `scripts/k8s/minikube-up.sh`: `minikube start --cpus=4 --memory=8g --cni=calico` (NetworkPolicy support), `metrics-server` addon; namespaces `bookshop`, `kong`, `monitoring`.
- [ ] `deploy/k8s/base/<service>/`: Deployment (2 replicas, probes on `/health/*`, requests/limits, non-root + read-only rootfs, rolling updates), Service, ConfigMap, Secret (`secretGenerator` from gitignored env files), HPA (CPU 70% for product/order/web), PDB (`minAvailable: 1`).
- [ ] Data tier: one Postgres StatefulSet + init Job (3 DBs/roles), one Mongo StatefulSet + init (2 DBs/users), Redis, RabbitMQ (official images), Mailpit (minikube overlay only).
- [ ] Migration Jobs; product seed Job.
- [ ] NetworkPolicies: default-deny; gateway → web/services; backend services → their DB server, RabbitMQ, Redis (product only); order → product/payment gRPC; monitoring → `/metrics`. Kong and web cannot reach any DB.
- [ ] Kong Ingress Controller (Helm `kong/ingress`), `Ingress` + `KongPlugin`s (jwt, rate-limiting, cors, correlation-id, prometheus); access via `minikube tunnel`, host `bookshop.local`.
- [ ] Overlays `minikube` and `ci` (kind, 1 replica, small resources).
- [ ] `make k8s-up`, `make k8s-deploy`, `make k8s-e2e` (Phase 7 e2e against the ingress); HPA demo script.
- [ ] `docs/runbooks/kubernetes.md`.

**9b — Cloud (primary public deployment)**

- [ ] Choose the provider with a short ADR (`0011-cloud-provider`): compare Oracle Cloud Always Free (OKE + free ARM nodes, $0, card verification, regional capacity limits) vs DigitalOcean DOKS (GitHub Student Pack credit) vs others **at that time**; criteria: $0 for the demo period, enough CPU/RAM for the stack without the monitoring stack, ARM vs x86, setup effort.
- [ ] Provision the cluster (documented step by step in `docs/runbooks/cloud.md`; IaC optional).
- [ ] `overlays/cloud`: provider storage class, LoadBalancer for Kong, cert-manager + Let's Encrypt TLS, hostname (free domain or `sslip.io`/`nip.io`), tighter resources, real email provider SMTP secret (free tier, chosen here), no Mailpit.
- [ ] Multi-arch images confirmed (if ARM nodes).
- [ ] Deploy, run `make k8s-e2e` against the public URL; add the link to the README.

**DoD (9a):** all pods Ready in Minikube; e2e passes through the ingress; HPA scales under load; deleting a pod self-heals; a test pod proves Kong cannot reach Postgres.
**DoD (9b):** BookShop reachable over HTTPS at a public URL; e2e passes against it; a real confirmation email arrives in an inbox; cost confirmed $0.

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
Implement Phase 9b (cloud deployment) from ROADMAP.md. First research the current
free-tier terms of the candidate providers and propose one in an ADR — wait for my
approval before I create any account. Then guide me through provisioning (I do all
sign-ups and billing steps myself), add the cloud overlay with TLS and real email, and
verify the public deployment with the e2e test.
```

---

### Phase 10 — CI/CD with GitHub Actions (Part 5) · M

**Tasks**

- [ ] Reusable workflows `_node-service.yml`, `_go-service.yml`: lint → unit → integration (Testcontainers) → build image → Trivy scan; called per service with `paths` filters.
- [ ] `contracts.yml`: OpenAPI/AsyncAPI lint, `buf lint` + `buf breaking`.
- [ ] **PR pipeline** (`pr.yml`): affected service jobs + compose e2e + **deploy to a throwaway kind cluster** (`overlays/ci`), wait for rollouts, run e2e + k6 smoke.
- [ ] **Main pipeline** (`deploy.yml`): build **multi-arch** images tagged `sha-<short>` → push to GHCR → deploy to the **cloud cluster** (`kustomize edit set image` + `kubectl apply -k overlays/cloud`) using cluster credentials stored as **GitHub Environment** secrets (`production` environment) → wait for rollout → smoke test against the public URL → automatic `kubectl rollout undo` on failure.
- [ ] Manual `workflow_dispatch` to redeploy a given tag (rollback button).
- [ ] Budget controls from §7.3 (caching, concurrency groups, GHCR cleanup workflow); required checks in branch protection; status badges in README.
- [ ] `docs/runbooks/cicd.md` with a pipeline diagram (Mermaid) and how to read a failed run.

**DoD:** a PR shows all checks including the kind deploy; merging to `main` deploys to the cloud automatically and the smoke test passes; a deliberately broken deploy is rolled back (screenshots in `docs/reports/assets/cicd/`).

**Kickoff prompt**

```text
Implement Phase 10 (CI/CD) from ROADMAP.md: reusable GitHub Actions workflows per
service, contract checks, PR pipeline with a throwaway kind cluster, and main-branch
deployment to the cloud cluster with smoke test and automatic rollback. Respect the
Actions budget rules in §7.3. Explain each workflow step as you write it. Write
team-learning/phase-10-cicd.md (what CI/CD is, how to read a failing pipeline).
```

---

### Phase 11 — Monitoring & Alerting (Part 5) · M

**Tasks**

- [ ] **Minikube:** kube-prometheus-stack (Helm values in `deploy/monitoring/values.yaml`), ServiceMonitors for all services, Kong, RabbitMQ; Alertmanager → Mailpit.
- [ ] **Compose:** same Prometheus/Grafana/Alertmanager under `--profile monitoring`, provisioned from the same files.
- [ ] **Cloud:** Grafana Alloy (Helm) scraping the same targets → Grafana Cloud free tier via `remote_write`; keep metric cardinality within free-tier limits (drop unused series); import the same dashboards; Grafana Cloud alerting → email.
- [ ] Dashboards as code (`deploy/monitoring/dashboards/*.json`): **Overview** (up/down, RPS, error %, p95 per service), **Per-service RED**, **Checkout & Payments** (orders by status, payment success rate, breaker state), **Messaging** (queue depth, consume rate, DLQ), **Resources** (CPU/mem vs limits, HPA replicas), **Cache** (hit ratio).
- [ ] Alert rules (one source, used by Prometheus and Grafana Cloud): `ServiceDown`, `HighErrorRate`, `HighLatencyP95`, `PodCrashLooping`, `HighCPUUsage` (> 80% of limit), `HighMemoryUsage`, `CircuitBreakerOpen`, `PaymentFailureRateHigh`, `RabbitMQQueueBacklog`, `DLQNotEmpty`.
- [ ] Trigger alerts deliberately (chaos scripts) and capture **screenshots** → `docs/reports/assets/monitoring/`.
- [ ] `docs/runbooks/monitoring.md`: what each alert means and how to respond.

**DoD:** dashboards show live data from all 5 services in Minikube and in Grafana Cloud; stopping payment-service fires `ServiceDown` + `CircuitBreakerOpen` and an alert email arrives; screenshots committed.

**Kickoff prompt**

```text
Implement Phase 11 (Monitoring & Alerting) from ROADMAP.md: kube-prometheus-stack in
minikube, the compose monitoring profile, and Grafana Alloy → Grafana Cloud free tier
for the cloud cluster, sharing one set of dashboards and alert rules. I will create the
Grafana Cloud account myself. Fire each critical alert on purpose and capture
screenshots. Write team-learning/phase-11-monitoring.md (metrics, dashboards, alerts,
the RED method).
```

---

### Phase 12 — Testing Consolidation & Load Testing (Part 6) · M

**Tasks**

- [ ] Coverage audit; fill gaps (payment ≥ 80%, order ≥ 75%, others ≥ 65%); summary table in `docs/reports/testing.md`.
- [ ] Test pyramid doc: unit, integration (Testcontainers), e2e (API + Playwright), resilience (chaos), load.
- [ ] k6 scripts in `tests/load/`: `smoke.js`, `browse-search.js`, `checkout.js`, `spike.js`; thresholds (`p(95)<500ms`, `http_req_failed<1%`); shared auth helpers.
- [ ] Run on compose and Minikube (cloud only a light run, to stay within free-tier limits); export HTML reports + JSON summaries to `tests/load/results/<date>/`.
- [ ] Experiments with numbers: (1) Redis cache off vs on, (2) 1 replica vs HPA, (3) payment `flaky` under load (breaker protects latency).
- [ ] `docs/reports/load-testing.md`: setup, scenarios, result tables/graphs, bottlenecks, fixes.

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

- [ ] README final: overview, architecture image, stack table, **public URL**, quick start (compose), Minikube & cloud guides, URLs & demo credentials, repo map, team, badges.
- [ ] `docs/reports/final-report.md` (**≤ 2000 words**, `scripts/docs/wordcount.sh`): introduction; architecture & design decisions (incl. alternatives); implementation highlights; communication & fault tolerance; deployment (Minikube + cloud); CI/CD & monitoring; testing & load results; **challenges faced**; **future improvements** (Kafka, Istio/mTLS, DB instance per service / managed DBs, search engine, real payment & SMS providers, tracing, multi-region, secret management); AI-usage statement; references.
- [ ] API docs PDF: Redocly `build-docs` per spec → HTML → PDF (headless Chrome), merged into `docs/api/api-documentation.pdf`.
- [ ] Report PDF via `scripts/docs/build-pdfs.sh` (Mermaid pre-rendered, then Pandoc or md-to-pdf) → `docs/reports/final-report.pdf`; also the Part 3 report and Part 1 design docs.
- [ ] Demo video (5–8 min) following `docs/runbooks/demo-script.md`: pods/HPA/ingress on Minikube, the public cloud URL, UI purchase, real email received, Grafana dashboards, payment failure → breaker open → alert, HPA scaling under k6, a merge triggering an automatic deploy. Upload unlisted; link in README.
- [ ] `docs/references.md`: all sources, libraries, Open Library data, AI-usage disclosure.
- [ ] **Teammate B** proofreads the report; **Teammate A** re-runs the README quick start on a clean machine.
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

- [ ] OpenTelemetry distributed tracing (Jaeger locally / Grafana Cloud Tempo).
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
| 2.3 | User: store data securely | 2, 9 | argon2id, per-DB credentials, no secrets in git, NetworkPolicies, non-root containers, TLS in cloud |
| 2.4 | Product: CRUD | 3 | `services/product-service/src/books` |
| 2.5 | Product: search | 3 | `GET /books?q=…` + text index |
| 2.6 | Order: creation and updates | 5 | saga, state machine, admin status updates |
| 2.7 | Order: integrate Payment | 5 | gRPC client (TS → Go) + resilience |
| 2.8 | Payment: success/failure response | 4 | gRPC `ProcessPayment` |
| 2.9 | Payment: simulate errors | 4 | simulation engine + admin endpoint |
| 2.10 | Notification via MQ; email/SMS on order placed | 6 | RabbitMQ consumer, email (Mailpit / real provider), SMS mock |
| 2.D | Source code + Swagger docs | 2–6 | `services/*`, `docs/api` |
| 3.1 | Sync REST/gRPC between services | 5 | Order → Product/Payment gRPC |
| 3.2 | MQ async Order → Notification | 5–6 | outbox + RabbitMQ |
| 3.3 | Retries & circuit breakers | 5 | cockatiel policies + resilience tests |
| 3.D | Fault-tolerance code + brief comms report | 7 | `scripts/chaos/`, `docs/reports/communication-strategies.md` |
| 4.1 | Docker for all services | 2–8 | `services/*/Dockerfile`, `apps/web/Dockerfile` |
| 4.2 | docker-compose | 0, 7 | `docker-compose.yml` |
| 4.3 | Kubernetes deployment | 9 | `deploy/k8s/**` (Minikube + cloud overlays) |
| 4.4 | Ingress / API gateway | 7, 9 | Kong (`deploy/compose/kong.yml`, K8s Ingress + KongPlugins) |
| 4.D | Demo video on Kubernetes | 13 | link in README |
| 5.1 | CI/CD build, test, deploy | 10 | `.github/workflows/*` (kind test deploy + cloud deploy) |
| 5.2 | Prometheus + Grafana | 11 | `deploy/monitoring/**` |
| 5.3 | Alerts (failures, high resource usage) | 11 | alert rules + Alertmanager / Grafana Cloud alerting |
| 5.D | Dashboard screenshot | 11 | `docs/reports/assets/monitoring/*.png` |
| 6.1 | Unit + integration tests (critical services) | 2–6, 12 | `*_test.go`, `*.spec.ts`, Testcontainers, coverage reports |
| 6.2 | Load testing (k6/JMeter) | 12 | `tests/load/*`, `docs/reports/load-testing.md` |
| 6.3 | Final report ≤ 2000 words (challenges, decisions, future) | 13 | `docs/reports/final-report.md/.pdf` |
| S.1 | GitHub repo with everything | 0–13 | private repo, instructor added |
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
| 16 GB laptops can't run everything in Minikube | Pods pending / OOM | Shared DB servers, small requests/limits, 8 GB Minikube, monitoring enabled only when needed, `ci` overlay with 1 replica |
| Free-tier cloud capacity or terms change | No public demo | Provider chosen late (9b) with fresh research; provider-neutral overlay; Minikube remains a complete fallback for the video |
| ARM nodes (if Oracle) | Images don't start | Multi-arch builds from Phase 2 onward |
| GitHub Actions minutes / storage (private repo) | CI blocked late in the project | Budget rules §7.3; monitor usage monthly |
| Grafana Cloud free-tier series limits | Metrics dropped | Drop unused series in Alloy; low-cardinality labels |
| Email provider limits / spam folder | Demo email missing | Verified sender domain or provider sandbox; Mailpit fallback; check spam before recording |
| Open Library API rate limits / availability | Seed fails | Fetch once, commit `books.json`; seeding never calls the API |
| Scope creep (full frontend, bonus) | Core unfinished | Frontend after Phase 7; bonus only after `v1.0.0`; services (40%) first |
| Moderate Go experience | Slow review of Payment code | Only one Go service, kept small and idiomatic, with README walkthrough and high test coverage |
| Teammates can't follow the system | Weak learning outcome / defence | Learning note per phase, review checklist, clean-machine runs in Phases 7 and 13 |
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
| Frontend | Full scope (storefront, account, admin incl. payment simulator panel) |
| Deployment | Cloud is the primary target (free credits only, provider decided in Phase 9b); Minikube also supported |
| CD | PRs → throwaway kind cluster + smoke tests; `main` → automatic cloud deploy; no Argo CD |
| Monitoring | In-cluster Prometheus/Grafana/Alertmanager on Minikube & compose; Grafana Cloud free tier for the cloud cluster |
| Email/SMS | Mailpit locally, real free-tier email provider in cloud; SMS mocked |
| Book data | Open Library (fetched once, committed, cited) |
| Simplifications | Outbox only in Order; JWT access + simple refresh token; one retry queue + DLQ; design-first specs in Phase 1, code-first afterwards (no drift tooling) |
| Team | Lead builds; two teammates learn & review (GitHub access only); commit authorship not a concern |
| Repo & AI | Private repo shared with instructor; ROADMAP.md and CLAUDE.md committed; AI use disclosed |
| Team size | 3 members, approved by the instructor |
| Learning notes | English, in gitignored `team-learning/` |

---

## 13. Progress Tracker

| Phase | Title | Reviewer | Status | PR / Tag |
|---|---|---|---|---|
| 0 | Foundation | A | 🟨 local DoD verified (infra healthy, DB isolation 38/38, `make help`); GitHub repo + first-PR CI pending | branch `chore/phase-0-foundation` |
| 1 | Design & Contracts | B | ⬜ | `v0.1.0-design` |
| 2 | User Service | A | ⬜ | |
| 3 | Product Service | B | ⬜ | |
| 4 | Payment Service (Go) | A | ⬜ | |
| 5 | Order Service + resilience | B | ⬜ | `v0.5.0-services` |
| 6 | Notification Service | A | ⬜ | |
| 7 | Gateway, Compose, E2E, Chaos | A | ⬜ | |
| 8 | Web Frontend | B | ⬜ | |
| 9 | Kubernetes (9a Minikube, 9b Cloud) | A | ⬜ | `v0.8.0-k8s` |
| 10 | CI/CD | A | ⬜ | |
| 11 | Monitoring & Alerts | A | ⬜ | |
| 12 | Testing & Load | B | ⬜ | |
| 13 | Docs, Report, Video, Submission | B | ⬜ | `v1.0.0-submission` |
| 14 | Bonus (optional) | — | ⬜ | |

All phases are implemented by the lead. Legend: ⬜ not started · 🟨 in progress · ✅ done
