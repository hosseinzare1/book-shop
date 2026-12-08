# Architecture Decision Records

We record every significant architecture decision as a short Markdown file (format: [ADR-0001](0001-record-architecture-decisions.md)).
New ADRs copy [`template.md`](template.md) and take the next number. An accepted ADR is never rewritten. If a decision changes, a new ADR supersedes the old one.

| # | Title | Status | Phase |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | 0 |
| [0002](0002-tech-stack.md) | Technology stack and pinned versions | Accepted | 0 |
| [0003](0003-monorepo.md) | One monorepo with independently buildable services | Accepted | 0 |

Planned (from [ROADMAP](../../ROADMAP.md)): 0004 database-per-service, 0005 gRPC for internal sync calls, 0006 RabbitMQ over Kafka, 0007 Kong gateway, 0008 saga orchestration + outbox, 0009 JWT RS256, 0010 design-first then code-first OpenAPI (Phase 1); 0011 cloud provider (Phase 9b).
