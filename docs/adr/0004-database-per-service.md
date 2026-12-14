# ADR-0004: Give every service its own database on two shared database servers

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

Database-per-service is a core microservice property: a service that shares tables with another cannot change its schema or be deployed on its own, and the two become a distributed monolith. The brief also asks for "appropriate databases" per service.

At the same time the whole stack (5 services, web, Kong, RabbitMQ, Redis, monitoring) must run on 16 GB laptops, on Minikube and on a free-tier cloud cluster. Five separate database servers would need roughly 2–3 GB of RAM and five sets of volumes, backups and probes.

## Decision

- Each service owns **exactly one database** with **its own login**: `user_db`/`user_svc`, `order_db`/`order_svc`, `payment_db`/`payment_svc` (PostgreSQL) and `product_db`/`product_svc`, `notification_db`/`notification_svc` (MongoDB).
- The databases run on **two servers**: one PostgreSQL 18 and one MongoDB 9.
- Isolation is enforced by the servers, not by convention: PostgreSQL `REVOKE CONNECT ... FROM PUBLIC` and one owner role per database; MongoDB users with `readWrite` on their own database only. `make verify` tests it (each login is refused by every other database).
- No cross-database queries, foreign keys or shared tables. A service that needs other data asks the owner (REST, gRPC, events) or keeps a snapshot (Order stores titles, prices, customer email and address).
- Engine per service: PostgreSQL for User, Order, Payment (constraints, multi-table ACID, idempotency keys); MongoDB for Product and Notification (flexible documents, text search, TTL). Justification: [docs/database/README.md](../database/README.md#why-sql-here-and-nosql-there).

## Alternatives considered

| Option | Why not chosen |
|---|---|
| One database server **per service** (5 servers) | Strongest isolation, but too heavy for laptops and free-tier nodes. |
| One shared database with a **schema per service** | Lighter still, but one login and one migration history make accidental coupling easy and isolation hard to prove. |
| **Managed databases** in the cloud | Best operations, but not free; would make local and cloud setups differ. |
| PostgreSQL for everything | Simpler operations, but loses the document model and built-in text search that fit the catalog, and the polyglot-persistence story. |

## Consequences

- Services stay independently deployable and their schemas evolve separately.
- Shared failure domain: if the PostgreSQL server stops, User, Order and Payment stop together; one noisy service can slow the others. Acceptable for a course project and documented in the report.
- Readiness probes and alerts cover each database server.
- **Upgrade path:** moving a database to its own instance or a managed service is a connection-string change, because nothing else is shared.
