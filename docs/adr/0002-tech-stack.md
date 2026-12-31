# ADR-0002: Technology stack and pinned versions

- **Status:** Accepted
- **Date:** 2026-12-08
- **Phase:** 0

## Context

The brief requires microservices with appropriate databases, REST/gRPC plus a message queue, Docker, Docker Compose, Kubernetes with an ingress/gateway, CI/CD, monitoring and tests. Constraints that shaped the choices:

- One full-stack lead builds everything. Strong TypeScript, some Go.
- 16 GB laptops, a Minikube cluster and a **free-tier** cloud cluster (possibly ARM nodes) must run the whole stack.
- The design must *demonstrate* microservice properties: language independence through contracts, database per service, sync and async communication, fault tolerance.
- Two non-developer teammates must be able to follow and review the work.

The full reasoning per service lives in [ROADMAP §3](../../ROADMAP.md#3-tech-stack-decisions-with-reasons). This ADR records the decision and the **exact versions** pinned on 2026-12-08.

## Decision

### Languages and frameworks per service

| Service | Language / framework | Database | Main reason |
|---|---|---|---|
| User | NestJS (TypeScript) | PostgreSQL `user_db` | Relational identity data with unique constraints and ACID. Mature auth building blocks. |
| Product | NestJS | MongoDB `product_db` + Redis | Semi-structured book metadata, text search, read-heavy (cache + HPA). |
| Order | NestJS | PostgreSQL `order_db` | Saga + transactional outbox need multi-table ACID transactions. |
| Payment | **Go** | PostgreSQL `payment_db` | Idempotency keys and audit trail need a relational DB. Go is the reference gRPC ecosystem and proves language independence (TS client → Go server through protobuf only). |
| Notification | NestJS | MongoDB `notification_db` | Async consumer with heterogeneous payloads; TTL index; Nodemailer. |
| Web | Next.js (App Router) | — | SSR + Route Handlers as a small BFF that keeps JWTs in httpOnly cookies. |

Platform choices (gRPC + Buf, RabbitMQ, Kong, cockatiel, Prisma/Mongoose, pgx/sqlc/goose, chi + Huma, Kustomize, GitHub Actions + GHCR, Prometheus/Grafana, k6, Testcontainers) are listed with reasons in [ROADMAP §3.3](../../ROADMAP.md#33-platform--infrastructure).

### Version policy

1. Use the **current stable / LTS** release at the time of pinning.
2. **Exception:** skip a brand-new `.0` major release of a stateful component (database) until it has had patch releases and our ORM supports it.
3. Pin **exact** versions everywhere they are installed (image tags, `packageManager`, `go.mod`, action tags, devDependencies). No `latest` and no floating majors.
4. Dependabot proposes upgrades weekly. Major upgrades need a short note in the PR (and a new ADR if they change behaviour).

### Pinned toolchain

| Tool | Version | Where it is pinned | Notes |
|---|---|---|---|
| Node.js | **26.x LTS** (26.14.0 at pinning) | `.nvmrc` (`26`), `package.json` `engines` | Node 26 "Lithium" is the Active LTS line. |
| pnpm | **12.26.0** | `package.json` `packageManager` | Install with `npm i -g pnpm@12.26.0` (Corepack is no longer bundled with Node ≥ 25). |
| Go | **1.27.4** | `services/payment-service/go.mod` | Latest stable. |
| Docker Engine / Compose | ≥ 29 / ≥ v5 (tested 29.7.2 / v5.3.1) | `docs/runbooks/setup.md` | Docker Desktop on macOS/Windows. |
| buf | **1.76.0** | setup runbook, CI (Phase 1) | Protobuf lint, breaking-change check, codegen. |
| kubectl | **1.37.3** | setup runbook | Within ±1 minor of the cluster version. |
| minikube | **1.39.0** | setup runbook | |
| kind | **0.33.0** | CI (Phase 10) | Throwaway PR test cluster. |
| kustomize | **5.8.3** (also built into kubectl) | CI (Phase 10) | |
| Helm | **4.3.3** | setup runbook | Only for third-party charts (Kong, monitoring). |
| k6 | **2.4.0** | setup runbook | Load tests (Phase 12). |
| gitleaks | **8.30.1** | `.github/workflows/ci.yml` (Docker image) | Secret scanning. |
| yamllint | **1.38.0** | `.github/workflows/ci.yml` | |
| markdownlint-cli2 | **0.25.0** (CI action v25.1.0) | `package.json`, `ci.yml` | |
| commitlint | **21.3.0** | `package.json` | Conventional Commits. |
| husky | **9.1.7** | `package.json` | Git hooks (`commit-msg`). |

### Pinned infrastructure images (`docker-compose.yml`)

| Component | Image | Notes |
|---|---|---|
| PostgreSQL | `postgres:18.7-alpine` | 19.0 was released recently; we wait for its first patch releases and Prisma support (policy rule 2). PG 18 has native `uuidv7()`. |
| MongoDB | `mongo:9.0.9` | Single node, no replica set ([ROADMAP §4.2](../../ROADMAP.md#42-product-service-books--nestjs--mongodb-product_db--redis--4002--grpc-5002)). |
| Redis | `redis:8.12.2-alpine` | Password required, AOF persistence. |
| RabbitMQ | `rabbitmq:4.4.1-management-alpine` | Plugins: `rabbitmq_management`, `rabbitmq_prometheus`. |
| Mailpit | `axllent/mailpit:v1.35.1` | Local fake SMTP inbox. |
| Kong | `kong:3.9.5` | API gateway, DB-less (Phase 7). The last open-source line with ready-made images; newer versions are `kong/kong-gateway` (Enterprise). |
| socat | `alpine/socat:1.8.1.3` | Opens the service ports on request (`make debug-ports`). |
| Prometheus | `prom/prometheus:v3.17.0` | Monitoring profile (Phase 11). |
| Alertmanager | `prom/alertmanager:v0.35.1` | Monitoring profile, sends alert emails to Mailpit. |
| Grafana | `grafana/grafana:13.4.1` | Monitoring profile, dashboards from files. |

### Contract and docs tooling (added in Phase 1)

Run through Docker by `make lint-api`, `make proto`, `make diagrams` and CI, so nobody installs them (a locally installed `buf` is used if present).

| Tool | Pinned as | Use |
|---|---|---|
| Redocly CLI | `redocly/cli:2.92.0` | OpenAPI lint (`redocly.yaml`) |
| AsyncAPI CLI | `asyncapi/cli:6.3.0` | AsyncAPI validation |
| buf | `bufbuild/buf:1.76.0`, CI `bufbuild/buf-action@v1.7.0` | proto lint, format, breaking check, codegen |
| protoc-gen-go / protoc-gen-go-grpc | `v1.36.12` / `v1.6.2` (`go run`) | Go stubs for payment-service |
| ts-proto | `2.25.0` (`npx`) | TypeScript stubs for order- and product-service |
| mermaid-cli | `minlag/mermaid-cli:12.0.1` | SVG/PNG diagram exports |
| Swagger UI | `swaggerapi/swagger-ui:v5.36.0` | API docs on `:8081` (compose) |

### GitHub Actions (pinned by release tag)

`actions/checkout@v7.0.1`, `actions/setup-node@v7.2.0`, `pnpm/action-setup@v6.1.1`, `DavidAnson/markdownlint-cli2-action@v25.1.0`.

### Library baselines (re-checked when each service is scaffolded)

These were the current releases on 2026-12-08. Each phase pins the exact versions in its own `package.json`/`go.mod` and updates this table if they differ.

| Area | Library | Current release |
|---|---|---|
| NestJS | `@nestjs/core` / `@nestjs/cli` | 12.7.6 / 12.0.15 |
| Web | `next` | 16.5.1 |
| Language | `typescript` | 7.0.2 → **6.0.3 used** (Phase 2: `ts-jest` and the Nest CLI don't support 7.x yet, see [ADR-0012](0012-nestjs-service-blueprint.md)) |
| Postgres ORM (TS) | `prisma` | 7.10.1 stable (8.0 is still a release candidate, so we don't use it) |
| Mongo ODM | `mongoose` | 9.13.6 |
| Resilience | `cockatiel` | 4.0.0 |
| RabbitMQ client | `amqplib` | 2.4.3 |
| Redis client | `ioredis` | 6.1.1 |
| Email | `nodemailer` | 10.6.4 |
| gRPC codegen (TS) | `ts-proto` | 2.25.0 (pinned in Phase 1: `proto/buf.gen.*.yaml`) |
| Tests (TS) | `jest` / `@playwright/test` | 30.5.2 / 1.65.2 |
| API docs | `@redocly/cli` / `@asyncapi/cli` / `openapi-typescript` | 2.92.0 / 6.3.0 (Docker images, pinned in Phase 1) / 7.13.0 |
| Go HTTP | `go-chi/chi/v5` + `danielgtaylor/huma/v2` | v5.5.0 + v2.41.0 |
| Go DB | `jackc/pgx/v5`, `sqlc`, `pressly/goose/v3` | v5.13.0, v1.31.1, v3.30.2 |
| Go gRPC | `google.golang.org/grpc` | v1.86.0 |
| Go lint | `golangci-lint` v2 | v2.15.0 |

### Pinned in Phase 2 (user-service, the NestJS blueprint)

Exact versions in [`services/user-service/package.json`](../../services/user-service/package.json). Reasons for the choices: [ADR-0012](0012-nestjs-service-blueprint.md).

| Area | Library | Version |
|---|---|---|
| Framework | `@nestjs/{core,common,platform-express,testing}` / `@nestjs/swagger` / `@nestjs/throttler` / `@nestjs/schedule` | 12.7.6 / 12.1.3 / 6.8.0 / 12.0.4 |
| ORM | `prisma`, `@prisma/client`, `@prisma/adapter-pg` | 7.10.1 |
| Logs | `nestjs-pino` / `pino` / `pino-http` | 5.3.2 / 10.4.0 / 11.0.0 |
| Metrics | `@prometheus-io/client` (successor of the deprecated `prom-client`) | 0.16.1 |
| Auth | `jose` / `argon2` | 6.3.1 / 0.45.3 |
| Broker | `amqplib` (ships its own types) | 2.4.4 |
| Validation / config | `class-validator` / `class-transformer` / `zod` | 0.15.1 / 0.5.1 / 4.6.7 |
| Security headers | `helmet` | 9.0.0 |
| Tests | `jest` / `ts-jest` / `supertest` / `@testcontainers/postgresql` | 30.5.2 / 29.4.15 / 7.3.2 / 12.2.3 |
| Lint | `eslint` / `typescript-eslint` | 10.17.0 / 8.77.0 |
| CI actions | `docker/setup-buildx-action` / `docker/build-push-action` / `actions/upload-artifact` | v4.4.1 / v7.4.0 / v7.0.2 |

### Pinned in Phase 6 (notification-service)

Exact versions in [`services/notification-service/package.json`](../../services/notification-service/package.json). Everything not listed is the same as in the Phase 2 blueprint.

| Area | Library | Version |
|---|---|---|
| Email | `nodemailer` | 10.6.7 (11.x came out during this phase, so we stay on the proven line) |
| Templates | `handlebars` | 4.7.10 |
| Mongo ODM / resilience | `mongoose` / `cockatiel` | 9.13.6 / 4.0.0 |

### Pinned in Phase 8a (web)

Exact versions in [`apps/web/package.json`](../../apps/web/package.json). Reasons for the choices: [ADR-0016](0016-web-foundation-and-bff.md).

| Area | Library | Version |
|---|---|---|
| Framework | `next` / `react`, `react-dom` | 16.5.2 / 19.3.1 |
| Styles | `tailwindcss` / shadcn/ui code (CLI 4.24.1) / `radix-ui` / `lucide-react` | 4.3.5 / copied into `components/ui` / 1.8.4 / 1.92.0 |
| Cart, browser test (Phase 8b) | `zustand` / `@playwright/test` | 5.1.1 / 1.66.1 |
| Data | `@tanstack/react-query` / `openapi-typescript` / `openapi-fetch` | 5.108.7 / 7.13.0 / 0.17.0 |
| Forms | `react-hook-form` / `@hookform/resolvers` / `zod` | 7.93.0 / 7.0.20 / 4.6.7 |
| Other | `jose` / `sonner` / `@fontsource-variable/vazirmatn` / `@fontsource-variable/estedad` | 6.3.1 / 2.0.8 / 5.3.1 / 5.3.1 |
| Tests | `vitest` / `@testing-library/react` / `jsdom` | 5.1.2 / 16.3.3 / 31.3.0 |
| Language | `typescript` (`openapi-typescript` declares support for 5.x only; it works with 6.0.3) | 6.0.3 |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **All NestJS** | Simplest, but loses the cross-language contract demonstration that is central to microservices. |
| **Go for Product + Payment** | A second Go service doubles Go maintenance for a lead with moderate Go experience. Catalog performance is covered by Redis + HPA, which we can measure. |
| **Java/Kotlin + Spring Boot** | Resilience4j is named in the brief, but 300–500 MB per JVM pod is too heavy for 16 GB laptops and free-tier nodes. cockatiel provides the same patterns in TypeScript. |
| **Python FastAPI** | Readable and auto-documents OpenAPI, but weaker gRPC/async tooling and lower throughput for load tests. |
| **Kafka instead of RabbitMQ** | Built for high-throughput streaming and replay. Heavier to run. We need task routing with retries/DLQ. Listed as future work. |
| **Istio instead of library-level resilience** | Mesh-level retries/breakers/mTLS, but too heavy for Minikube/free tier. Listed as future work. |
| **PostgreSQL 19.0** | Newest major, but a `.0` release without ORM support confirmed yet (policy rule 2). Revisit with Dependabot. |
| **npm or Yarn instead of pnpm** | pnpm's strict `node_modules` catches undeclared dependencies, and its shared store saves disk on 16 GB laptops. Workspaces are first-class. |

## Consequences

- One main blueprint (NestJS) keeps the learning curve small. The one Go service keeps the polyglot/gRPC story real.
- Exact pins make every laptop and CI run reproducible. Dependabot keeps them fresh with reviewable PRs.
- Version bumps of databases require care: Postgres major upgrades need a dump/restore (`make clean` locally), and Mongo needs feature-compatibility-version steps.
