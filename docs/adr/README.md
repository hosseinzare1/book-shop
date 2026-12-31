# Architecture Decision Records

We record every significant architecture decision as a short Markdown file (format: [ADR-0001](0001-record-architecture-decisions.md)).
New ADRs copy [`template.md`](template.md) and take the next number. An accepted ADR is never rewritten. If a decision changes, a new ADR supersedes the old one.

| # | Title | Status | Phase |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | 0 |
| [0002](0002-tech-stack.md) | Technology stack and pinned versions | Accepted | 0 |
| [0003](0003-monorepo.md) | One monorepo with independently buildable services | Accepted | 0 |
| [0004](0004-database-per-service.md) | Give every service its own database on two shared database servers | Accepted | 1 |
| [0005](0005-grpc-for-internal-sync.md) | Use gRPC for internal synchronous calls | Accepted | 1 |
| [0006](0006-rabbitmq-over-kafka.md) | Use RabbitMQ for asynchronous events | Accepted | 1 |
| [0007](0007-kong-gateway.md) | Use Kong (DB-less) as API gateway and Kubernetes ingress | Accepted | 1 |
| [0008](0008-saga-orchestration-and-outbox.md) | Orchestrate checkout as a saga and publish order events with a transactional outbox | Accepted | 1 |
| [0009](0009-jwt-rs256.md) | Authenticate with RS256 JWT access tokens and rotating refresh tokens | Accepted | 1 |
| [0010](0010-design-first-then-code-first-openapi.md) | Write OpenAPI specs design-first in Phase 1, then generate them from code | Accepted | 1 |
| [0011](0011-persian-ui-and-localization-boundaries.md) | Build a Persian website and keep all contracts in English | Accepted | 1 |
| [0012](0012-nestjs-service-blueprint.md) | Build every NestJS service from the user-service blueprint | Accepted | 2 |
| [0013](0013-product-service-stock-and-cache.md) | Reserve stock with guarded single-document updates and cache the catalog by generation | Accepted | 3 |
| [0014](0014-payment-core.md) | Serialize simulated payment attempts in PostgreSQL | Accepted | 4 |
| [0015](0015-order-checkout.md) | Guard checkout attempts and compensate failed stock commits | Accepted | 5 |
| [0016](0016-web-foundation-and-bff.md) | Keep browser sessions in a small Next.js BFF under `/bff` | Accepted | 8a |
| [0017](0017-notification-delivery.md) | Claim each notification before sending and store its event until it is sent | Accepted | 6 |
| [0018](0018-gateway-in-compose.md) | Trust the customer address only on an internal gateway port | Accepted | 7 |
| [0019](0019-compose-online-kubernetes-on-minikube.md) | Run the public demo with Compose on one server and show Kubernetes on Minikube | Accepted | 9 |
| [0020](0020-monitoring-in-compose.md) | Run monitoring once, in Docker Compose | Accepted | 11 |
| [0021](0021-website-redesign.md) | Redesign the website with colour blocks and serve the covers ourselves | Accepted | 8d |
| [0022](0022-sold-count-and-order-statistics.md) | Count sold copies in Product and compute order statistics on request | Accepted | 8d |
| [0023](0023-public-demo-in-codespaces.md) | Show the public demo from a GitHub Codespace | Accepted | 9b |
