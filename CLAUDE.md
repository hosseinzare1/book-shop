# CLAUDE.md — BookShop session context

Read this file and [`ROADMAP.md`](ROADMAP.md) (§1–§5, §12, and the phase you are working on) before doing anything.

## Project in one paragraph

BookShop is an online book shop built as microservices for the MSc course *Scalable Systems*. Five services: User, Product, Order, Notification (NestJS/TypeScript) and Payment (Go). There is also a Next.js web app. They talk over REST (external, through the Kong gateway), gRPC (Order → Product/Payment) and RabbitMQ (events → Notification). It runs on Docker Compose (locally and on one online server) and on Minikube ([ADR-0019](docs/adr/0019-compose-online-kubernetes-on-minikube.md)), with GitHub Actions CI/CD and Prometheus/Grafana monitoring. Hossein (lead) builds most of it with Claude Code. Two teammates use Cursor on bounded tracks inside his code: Mahdieh owns Track M (payment simulation & admin API, Go), Parisa owns Track P (admin Books & Orders UI). They follow `AGENTS.md` and the briefs in `docs/team-tasks/`. Hossein reviews and merges their PRs.

## Stack (details + versions: [ADR-0002](docs/adr/0002-tech-stack.md))

| Service | Stack | Data | HTTP | gRPC |
|---|---|---|---|---|
| user-service | NestJS + Prisma | Postgres `user_db` | 4001 | — |
| product-service | NestJS + Mongoose + Redis | Mongo `product_db` | 4002 | 5002 |
| order-service | NestJS + Prisma | Postgres `order_db` | 4003 | — |
| payment-service | Go (chi + Huma, pgx + sqlc + goose) | Postgres `payment_db` | 4004 | 5004 |
| notification-service | NestJS + Mongoose | Mongo `notification_db` | 4005 | — |
| web | Next.js App Router | — | 3000 | — |

Entry point: Kong on 8000 (`GATEWAY_PORT`): `/` is the web app, `/api/*` the services. Service and web ports above are published only after `make debug-ports`; the web app calls Kong on the internal port 8010 ([ADR-0018](docs/adr/0018-gateway-in-compose.md)).

Local infra ports (bound to `127.0.0.1`): Postgres 5432, Mongo 27017, Redis 6379, RabbitMQ 5672 (AMQP) / 15672 (UI) / 15692 (metrics), Mailpit 1025 (SMTP) / 8025 (UI), Swagger UI 8081. After `make monitoring`: Grafana 3001, Prometheus 9090, Alertmanager 9093.

Layout: see [ROADMAP §6](ROADMAP.md#6-repository-layout). Contracts (Phase 1): REST [`docs/api/openapi/`](docs/api/openapi/) + conventions and error catalogue in [`docs/api/README.md`](docs/api/README.md), gRPC [`proto/`](proto/), events [`docs/api/asyncapi.yaml`](docs/api/asyncapi.yaml), design in [`docs/architecture/`](docs/architecture/README.md) and [`docs/database/`](docs/database/README.md). TS packages are pnpm workspaces (`apps/*`, `services/*`). Payment is its own Go module. NestJS services copy the blueprint of `services/user-service` ([README](services/user-service/README.md#the-nestjs-blueprint), [ADR-0012](docs/adr/0012-nestjs-service-blueprint.md)). **Services never import each other's code.** They share contracts only (`proto/`, `docs/api/`).

## Golden rules

1. **Simplicity rule (ROADMAP §1):** build what the brief asks for, done well, and stop. Anything extra must make the demo convincing or produce a measurable result for the report. Everything else goes to "future improvements".
2. **Respect the Decision Log (ROADMAP §12)** and accepted ADRs. To change a decision, ask the lead and write a new ADR.
3. **Plan first**, show the plan, then implement.
4. **Verify by running** (tests, `make up`, `make verify`, curl, k6). If it wasn't run, it isn't done. Report failures honestly.
5. **Never commit secrets.** Only `.env.example` with placeholder values. Real values go in `.env` (gitignored), K8s `secretGenerator` files (gitignored) or GitHub Environment secrets.
6. **Commit the phase note** in [team-learning/](team-learning/README.md) with its phase PR. Keep credentials and personal information out of examples.

## Conventions

### Naming

- Service directories and container names: `kebab-case` + `-service` (`order-service`). Web app: `apps/web`.
- Databases `<domain>_db`; DB login roles/users `<domain>_svc` (e.g. `order_db` / `order_svc`).
- Env vars `UPPER_SNAKE_CASE`, prefixed by concern (`ORDER_DB_URL`, `RABBITMQ_URL`, `JWT_PUBLIC_KEY`).
- REST paths: plural nouns, kebab-case (`/books`, `/admin/orders/:id/status`). JSON fields: `camelCase`. Postgres tables and columns: `snake_case`, plural tables.
- Events / routing keys: `<aggregate>.<past-tense-event>` (`order.confirmed`, `user.registered`) on the topic exchange `bookshop.events`.
- Protobuf packages: `<service>.v1` (`payment.v1.PaymentService`).
- Branches: `feat/…`, `fix/…`, `docs/…`, `ci/…`, `chore/…`.

### Errors — RFC 9457 Problem Details

Every non-2xx REST response uses `Content-Type: application/problem+json`:

```json
{
  "type": "https://bookshop.example/problems/out-of-stock",
  "title": "Out of stock",
  "status": 409,
  "detail": "Only 1 copy of 'Dune' is available.",
  "instance": "/orders",
  "requestId": "4b1f…",
  "errors": [{ "field": "items[0].quantity", "code": "too_large", "message": "must be ≤ 1" }]
}
```

`400` = the request could not be read (bad JSON, missing header); `422` = invalid fields, with `errors`. Each field error has a stable `code` (`required`, `invalid_format`, `too_large`, …) and an English `message`. Problem `type` slugs and codes are listed in [`docs/api/README.md`](docs/api/README.md#errors-rfc-9457-problem-details); clients translate them, so never change an existing one. Never leak stack traces or SQL. gRPC errors use proper status codes. **Business** failures (`FAILED_PRECONDITION`, `INVALID_ARGUMENT`, `NOT_FOUND`) are never retried. **Technical** failures (`UNAVAILABLE`, `DEADLINE_EXCEEDED`) may be retried.

### Data

- **Money:** integer amount plus an ISO 4217 currency. The shop uses **Iranian rials only** and `amountMinor` holds **whole rials**, e.g. `{ "amountMinor": 4500000, "currency": "IRR" }`. Never floats. Postgres `bigint` (`*_minor` columns) + `char(3)` currency.
- **IDs:** UUIDs (lowercase canonical string) for every entity exposed in APIs or events. Prefer UUIDv7 (time-ordered): Postgres 18 `uuidv7()` default, or generated in the app. Mongo documents store the UUID string as `_id`.
- **Timestamps:** UTC, ISO-8601 with `Z` in APIs/events (`2026-12-08T14:03:00.123Z`). Postgres `timestamptz`. Never local time.
- **Customer data (Iran):** mobile phones in E.164 (`^\+989\d{9}$`), postal codes 10 digits, `country` default `IR`.
- Every DB is owned by exactly one service with its own credentials. No cross-service DB access, ever. Ask the owning service through its API, gRPC or events.

### Language and locale ([ADR-0011](docs/adr/0011-persian-ui-and-localization-boundaries.md))

- **English:** code, APIs, gRPC, events, logs, database values, docs.
- **Persian (RTL):** the website and the emails/SMS only. Dates shown in the **Jalali** calendar (Asia/Tehran), prices in **Toman** (rials ÷ 10), Persian digits. Localization happens only at these edges (web app, Notification templates); events carry data, never display text.

### Logging (structured JSON: pino / slog)

Every log line has: `time` (ISO-8601 UTC), `level`, `service`, `msg`, `requestId`. Add when known: `correlationId` (event chains), `userId`, `orderId`, `method`, `path`, `status`, `durationMs`, `err` (message + type; stack only at debug). Never log passwords, tokens, full card numbers or full emails at info level. Propagate the `X-Request-ID` header (generate one if missing) to downstream HTTP/gRPC calls and event envelopes.

### Health and metrics (every service)

- `GET /health/live`: process is up (no dependency checks).
- `GET /health/ready`: dependencies (DB, broker, cache where critical) are reachable.
- `GET /metrics`: Prometheus format. Not routed through the gateway.
- Graceful shutdown on `SIGTERM`: stop accepting, drain, close DB/broker connections.

### Events

CloudEvents-style envelope `{ id, type, source, time, correlationId, data }`, documented in `docs/api/asyncapi.yaml`. At-least-once delivery, so consumers are idempotent (dedupe by `id`).

## How to verify (current state)

```bash
make up        # creates .env + JWT keys if missing, builds services, starts everything, waits for healthchecks, seeds the catalog
make seed      # (re)load the book catalog into product_db; idempotent, never resets stock
make warm-covers  # download all book covers into the web app once (about 2 minutes)
make e2e       # customer story + gateway rules through Kong (runs in a container)
make e2e-web   # Playwright: browse, login, declined card, checkout through Kong (needs pnpm install)
make verify    # health + per-service DB isolation + Redis auth + RabbitMQ/Mailpit/Swagger UI + service endpoints + Kong + web
make monitoring   # Prometheus, Alertmanager, Grafana (docs/runbooks/monitoring.md); make monitoring-off stops them
make lint-monitoring  # check the monitoring config and test the alert rules (Docker)
make debug-ports  # open the service ports on this computer; make debug-ports-off closes them
./scripts/chaos/payment-outage.sh; ./scripts/chaos/poison-notification.sh   # breaker and DLQ demos
make test      # every service's unit + Testcontainers integration tests with coverage (needs Docker)
make load-test s=browse-search  # k6 (or checkout, spike); make k8s-load-test on Minikube. Results: docs/reports/load-testing.md
make lint-api  # Redocly (OpenAPI) + AsyncAPI validation (Docker)
make proto     # buf lint + format check (Docker or local buf); make proto-breaking vs main
make diagrams  # export Mermaid diagrams in docs/ to SVG + PNG (Docker)
make help      # all targets (later phases fill in the stubs)
make clean     # wipe volumes (needed after changing DB init scripts)
pnpm exec markdownlint-cli2   # docs lint (same as CI)
```

Web app: <http://localhost:8000> through Kong. Run, folder layout and "How to add an admin page": [`apps/web/README.md`](apps/web/README.md). The browser calls `/bff/*` on the web app, never a service; the web app calls `API_URL` ([ADR-0016](docs/adr/0016-web-foundation-and-bff.md)).

UIs: RabbitMQ <http://localhost:15672>, Mailpit <http://localhost:8025>, Swagger UI <http://localhost:8081>, Grafana <http://localhost:3001>. Credentials are in `.env`.

## Commits and PRs

- **Conventional Commits**, enforced by commitlint: `type(scope): subject` in the imperative, lower-case, no trailing period, e.g. `feat(order): add outbox relay`.
  - Types: `feat fix docs refactor test build ci chore perf style revert`.
  - Scopes (see `commitlint.config.mjs`): `user product order payment notification web proto api infra compose gateway k8s cloud monitoring repo ci deps deps-dev docs adr roadmap scripts tests load`.
- Each commit is one meaningful, working step. No "wip" commits on PR branches.
- One phase ≈ one or a few PRs from a short-lived branch. Fill in the PR template's **How to test** section with copy-pasteable steps for a non-developer reviewer.
- `main` is protected: PR + green CI.

## End-of-session checklist (every phase)

1. Definition of Done verified by **running** it. Paste the evidence in the PR.
2. Tick the phase's tasks and update **ROADMAP §13 Progress Tracker**.
3. Add ADRs for any new decision and update `docs/adr/README.md`.
4. Update README / runbooks if setup or behaviour changed. Cite new external sources in `docs/references.md`.
5. Write **`team-learning/phase-XX-<name>.md`** in plain English for non-developers: what was built, why, how to see it working, what to check when reviewing the PR, and how you would prompt an AI to build something similar. Include it in the phase commit.
6. If the phase prepares a team track (Phase 4 → Track M, Phase 8a → Track P), finalize that brief in `docs/team-tasks/` with exact paths, names and commands, keep the reference example (`GET /payments/:id`, Admin → Users) simple to copy, and mark the brief **Ready**.
7. Commit with Conventional Commits and open the PR.

## Working with teammates' code

- Parisa and Mahdieh only edit the "allowed files" of their current task. Shared code (protos, core migrations, shared UI components, the API client, auth/BFF, CI, compose, deploy) stays Hossein's. When their task needs a shared change, Hossein makes it in his own PR.
- When reviewing their PRs, check that the code stays in scope, copies the reference pattern, has tests, and actually ran (evidence in the PR).
