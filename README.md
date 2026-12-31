# BookShop — Microservices Online Book Shop

> We’re designing, building and deploying BookShop together for our MSc *Scalable Systems* course.
> **The shop runs** with Docker Compose and on Minikube, with CI and monitoring, and online in a GitHub Codespace when we present it. Still open: the report and the video ([progress tracker](ROADMAP.md#13-progress-tracker)). Teammates start with the [team handoff](docs/team-tasks/m1-handoff.md) and the [learning guide](team-learning/README.md).
> Milestones: [`v0.1.0-design`](https://github.com/hosseinzare1/book-shop/tree/v0.1.0-design), [`v0.5.0-services`](https://github.com/hosseinzare1/book-shop/tree/v0.5.0-services), [`v0.8.0-k8s`](https://github.com/hosseinzare1/book-shop/tree/v0.8.0-k8s).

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
| Deployment | Docker Compose, Kubernetes (Minikube), Kustomize; online demo with Compose on one server |
| CI/CD & ops | GitHub Actions, Prometheus, Alertmanager, Grafana, k6 |

Exact versions: [ADR-0002](docs/adr/0002-tech-stack.md).

## Run locally with Docker Compose

You need no programming knowledge for this. Copy each command into a terminal and press Enter.

### 1. Install once

- **Docker Desktop** with at least 8 GB of memory (*Settings → Resources*) and about 15 GB of free disk space.
- **Git** and **Make**. macOS: run `xcode-select --install`. Windows: use WSL 2, see the [setup guide](docs/runbooks/setup.md#windows-1011).

Start Docker Desktop and wait until it says that it is running.

### 2. Start the shop

```bash
git clone https://github.com/hosseinzare1/book-shop.git
cd book-shop
make up
```

The first start downloads and builds everything. This can take 10 minutes or more. Later starts take about a minute. `make up` also creates the file `.env` with local example passwords, creates the login keys and loads 300 books.

### 3. Check it

```bash
make e2e      # a test customer registers, orders, gets emails, cancels and gets the money back
make verify   # health, database isolation, gateway and website
```

With Node.js and `pnpm install`, `make e2e-web` also buys a book in a real browser.

`make e2e` must end with **fail 0** and `make verify` with **0 failed**.

### 4. Open it

| What | Address | Login |
|---|---|---|
| [Website](apps/web/README.md) (shop and admin panel) | <http://localhost:8000> | admin: `admin@bookshop.local` / `local-admin-pw-change-me` |
| All APIs, for example the book list | <http://localhost:8000/api/books> | orders and admin need a token from `POST /api/auth/login` |
| Swagger UI: read and try the APIs | <http://localhost:8081> | paste an `accessToken` under **Authorize** |
| Mailpit: every email the shop sends | <http://localhost:8025> | – |
| Grafana: dashboards, after `make monitoring` | <http://localhost:3001> | `admin` / `local-grafana-pw` |
| RabbitMQ: the message queues | <http://localhost:15672> | `bookshop` / `local-rabbitmq-pw` |

These accounts exist only on your computer. If you changed `.env`, use your own values. Customers register on the website. At checkout, choose one of the test cards: no money moves.

Use Chrome, Edge or Firefox for the website. Safari does not keep the login on `localhost`.

Kubernetes: [runbook](docs/runbooks/kubernetes.md) (`make k8s-up`, `make k8s-deploy`). Pipelines: [CI/CD runbook](docs/runbooks/cicd.md). Dashboards and alerts: [monitoring runbook](docs/runbooks/monitoring.md).

![pr](https://github.com/hosseinzare1/book-shop/actions/workflows/pr.yml/badge.svg) ![deploy](https://github.com/hosseinzare1/book-shop/actions/workflows/deploy.yml/badge.svg)

The public demo runs in a GitHub Codespace that we switch on for presentations: `make codespace` ([runbook](docs/runbooks/codespaces.md)). A setup for a real server is described in the [server runbook](docs/runbooks/server.md) and can be rehearsed with `make server-rehearsal`.

### 5. Stop it

```bash
make down     # stops everything and keeps the data
```

`make clean` also deletes all data. `make help` lists all commands.

### Problems?

| What you see | What to do |
|---|---|
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it is running. |
| `port is already allocated` or `address already in use` | Another program uses that port. Open `.env`, change the matching `*_PORT` (for example `GATEWAY_PORT=8100` for port 8000), and run `make up` again. The address changes too: <http://localhost:8100>. |
| A container is `unhealthy` | `make ps` shows which one. `make logs s=order-service` shows its messages. Then run `make up` again. |
| Login says "too many attempts" | Wait one minute. |
| Something else | More answers: [setup guide](docs/runbooks/setup.md#troubleshooting). Otherwise send Hossein the command and its last 20 lines. |

### For developers

- Only Kong, Swagger UI and the infrastructure publish ports. `make debug-ports` opens the services directly (4001–4005, gRPC 5002 and 5004, web 3000).
- Databases: PostgreSQL `localhost:5432`, MongoDB `localhost:27017`, Redis `localhost:6379`, with one account per service in `.env`.
- Load tests: `make load-test s=browse-search` (or `checkout`, `spike`) needs only Docker and Python 3. Results: [load testing report](docs/reports/load-testing.md). All test levels: [testing report](docs/reports/testing.md).
- Chaos tests: [`payment-outage.sh`](scripts/chaos/payment-outage.sh) and [`poison-notification.sh`](scripts/chaos/poison-notification.sh). What they show: [communication report](docs/reports/communication-strategies.md).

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
