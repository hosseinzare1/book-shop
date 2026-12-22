# BookShop — Microservices Online Book Shop

> We’re designing, building and deploying BookShop together for our MSc *Scalable Systems* course.
> **M1 services are available** at [`v0.5.0-services`](https://github.com/hosseinzare1/book-shop/tree/v0.5.0-services). Start with the [team handoff](docs/team-tasks/m1-handoff.md), [learning guide](team-learning/README.md) or [progress tracker](ROADMAP.md#13-progress-tracker). The original contracts remain at `v0.1.0-design`.

Customers browse and search books, register, order, pay (simulated) and get an email confirmation. Admins manage the catalog, update order status and can make the payment simulator fail on purpose for demos. The website and emails are in **Persian** (right-to-left); prices are in Iranian rials; APIs and code are in English.

## Architecture

```mermaid
flowchart LR
    U[Browser] --> GW[Kong API Gateway]
    GW --> WEB[Web · Next.js]
    GW --> US[User · NestJS]
    GW --> PS[Product · NestJS]
    GW --> OS[Order · NestJS]
    GW --> PAY[Payment · Go]
    GW --> NS[Notification · NestJS]
    OS -- gRPC --> PS
    OS -- gRPC --> PAY
    OS -- events --> MQ{{RabbitMQ}}
    US -- events --> MQ
    MQ --> NS
    US --- PG[(PostgreSQL<br/>user_db · order_db · payment_db)]
    OS --- PG
    PAY --- PG
    PS --- MG[(MongoDB<br/>product_db · notification_db)]
    NS --- MG
    PS --- R[(Redis)]
```

Full design (Phase 1): [`docs/architecture/`](docs/architecture/README.md) — C4, deployment and sequence diagrams, service catalog. Contracts: [OpenAPI specs](docs/api/openapi/) (browse them in Swagger UI), [gRPC protos](proto/), [AsyncAPI events](docs/api/asyncapi.yaml), [API conventions & error codes](docs/api/README.md). Data: [`docs/database/`](docs/database/README.md). Decisions: [`docs/adr/`](docs/adr/README.md). Plan: [ROADMAP](ROADMAP.md).

## Tech stack

| Area | Choice |
|---|---|
| Services | NestJS (User, Product, Order, Notification), Go (Payment) |
| Web | Next.js |
| Data | PostgreSQL 18 (one server, one DB per service), MongoDB 9 (one server, one DB per service), Redis 8 |
| Communication | REST + OpenAPI (external), gRPC (internal sync), RabbitMQ (async events) |
| Gateway | Kong |
| Deployment | Docker Compose, Kubernetes (Minikube + free-tier cloud), Kustomize |
| CI/CD & ops | GitHub Actions, Prometheus, Grafana, k6 |

Exact versions: [ADR-0002](docs/adr/0002-tech-stack.md).

## Quick start (local, Docker Compose)

Prerequisites: Docker Desktop (≥ 8 GB RAM) and Make. Full setup per OS: [`docs/runbooks/setup.md`](docs/runbooks/setup.md).

```bash
make up       # creates .env and local JWT keys, builds and starts the stack, loads the book catalog
make verify   # checks every container is healthy, each service's database is isolated, and the services answer
make help     # all commands
make lint-api # lint the API specs; make proto lints the gRPC contracts
make down     # stop (keeps data) — `make clean` also deletes the data
```

The stack runs the infrastructure, API docs, the User, Product, Order, Payment and Notification services, and the website with its admin panel. Follow the [checkout and outage demo](services/order-service/README.md) to see a decline, stock restoration and circuit recovery. The [Notification README](services/notification-service/README.md) shows the Persian emails, an email outage and a resend.

| What | URL / port | Login |
|---|---|---|
| [Website](apps/web/README.md) (admin panel; the storefront follows) | <http://localhost:3000> | admin: `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` |
| RabbitMQ management UI | <http://localhost:15672> | `RABBITMQ_USER` / `RABBITMQ_PASSWORD` from `.env` |
| Mailpit (fake email inbox) | <http://localhost:8025> | — |
| Swagger UI (API specs of all 5 services) | <http://localhost:8081> | — |
| User Service API + live docs | <http://localhost:4001/docs> | admin: `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` |
| Product Service API + live docs (gRPC on `localhost:5002`) | <http://localhost:4002/docs> | admin writes need a token from the User Service |
| [Order Service](services/order-service/README.md) | <http://localhost:4003/docs> | customer or admin token from User Service |
| [Payment Service](services/payment-service/README.md) | <http://localhost:4004/health/ready> · gRPC `localhost:5004` | owner or admin token for payment lookup |
| [Notification Service](services/notification-service/README.md) | <http://localhost:4005/docs> | customer or admin token from User Service |
| PostgreSQL | `localhost:5432` | one role per service, see `.env` |
| MongoDB | `localhost:27017` | one user per service, see `.env` |
| Redis | `localhost:6379` | `REDIS_PASSWORD` |

Port already in use on your machine? Change the matching `*_PORT` in `.env`.

## Repository map

| Path | Contents |
|---|---|
| `apps/web/` | Next.js website and [admin panel guide](apps/web/README.md#how-to-add-an-admin-page) |
| `services/` | `user-`, `product-`, `order-`, `notification-service` (NestJS), `payment-service` (Go) |
| `proto/` | gRPC contracts (`make proto` to lint) |
| `docs/` | architecture, ADRs, API specs, database design, reports, runbooks, references |
| `deploy/` | compose configs, Kubernetes manifests, monitoring |
| `tests/` | end-to-end and load tests |
| `scripts/` | dev helpers, seeding, chaos demo, PDF build |
| `ROADMAP.md` | phase plan, requirements traceability, decision log |
| `CLAUDE.md` | conventions (also used as AI-assistant context) |

## Contributing

We branch from `main`, follow [Conventional Commits](https://www.conventionalcommits.org/) and use the pull request template. We include **How to test** instructions so teammates can reproduce our results. All CI checks must pass before we merge.

## Team

We’re three MSc students working together on BookShop. Each of us focuses on a different part of the project.

| Team member | Areas of contribution |
|---|---|
| Hossein | System architecture, backend services, frontend and infrastructure |
| Mahdieh | Payment simulation, payment APIs and resilience testing — [Track M](docs/team-tasks/mahdieh-payment.md) |
| Parisa | Admin panel, book management and order management — [Track P](docs/team-tasks/parisa-admin-panel.md) |

Our [team workflow](ROADMAP.md#7-team-organization--workflow) explains how we coordinate changes. We use [`AGENTS.md`](AGENTS.md) to guide AI coding assistants.

## References & AI usage

External sources and the AI-usage disclosure: [`docs/references.md`](docs/references.md).
