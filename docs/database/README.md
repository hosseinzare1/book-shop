# Database design

Every service owns exactly one database with its own login ([ADR-0004](../adr/0004-database-per-service.md)). No service can read another service's data; when it needs something, it asks the owning service through its API, gRPC or an event, or it keeps its own copy (Order keeps a snapshot of titles and prices).

| Database | Engine | Owner | Login | Details |
|---|---|---|---|---|
| `user_db` | PostgreSQL 18 | User Service | `user_svc` | [postgres.md](postgres.md#user_db) |
| `order_db` | PostgreSQL 18 | Order Service | `order_svc` | [postgres.md](postgres.md#order_db) |
| `payment_db` | PostgreSQL 18 | Payment Service | `payment_svc` | [postgres.md](postgres.md#payment_db) |
| `product_db` | MongoDB 9 | Product Service | `product_svc` | [mongodb.md](mongodb.md#product_db) |
| `notification_db` | MongoDB 9 | Notification Service | `notification_svc` | [mongodb.md](mongodb.md#notification_db) |
| (cache) | Redis 8 | Product Service | password | [mongodb.md](mongodb.md#redis-cache-keys) |

The isolation is tested: `make verify` checks that each login can use only its own database (38 checks, Phase 0).

## Why SQL here and NoSQL there

We picked the engine per service by asking two questions: *does this data need transactions across several rows or tables?* and *is the shape of a record fixed or does it vary?*

| Service | Choice | Data shape | Why |
|---|---|---|---|
| User | **PostgreSQL** | Fixed: user, addresses, refresh tokens with foreign keys | Strong constraints matter more than flexibility: a **unique** email (`citext`, case-insensitive), addresses and tokens that must disappear with their user (`ON DELETE CASCADE`), at most one default address (partial unique index). |
| Order | **PostgreSQL** | Fixed: order, items, status history, outbox | The **transactional outbox** needs the status change and the event row committed in **one ACID transaction** across tables. Optimistic locking (`version`) and `FOR UPDATE SKIP LOCKED` for the relay are standard SQL. Reporting by status and date is natural SQL. |
| Payment | **PostgreSQL** | Fixed: payments, append-only ledger, one config row | Money needs ACID and a **unique idempotency key** enforced by the database, so two concurrent duplicates can never both charge. The ledger is append-only (the service's login may only `INSERT` into it). |
| Product | **MongoDB** | Varies: books have 1–n authors, categories, optional publisher/pages/description from Open Library | A book is read as **one document** (no joins on the hot path). Built-in **text index** for search over title/authors/description. Stock changes are single-document **atomic conditional updates** (`$inc` with a filter), so no multi-document transactions and no replica set are needed. Reads are cached in Redis. |
| Notification | **MongoDB** | Varies: email vs SMS, many event types with different template data | Append-mostly log of heterogeneous records. A **unique compound index** `(eventId, channel)` makes the consumer idempotent, and a **TTL index** deletes old records automatically. |

In short: the three services with money, identity or multi-table invariants use SQL; the catalog (flexible, read-heavy, searchable) and the notification log (heterogeneous, expiring) use documents. This also gives the polyglot-persistence story the course asks for without adding a third engine.

## Shared servers, separate databases

We run **one PostgreSQL server** (3 databases) and **one MongoDB server** (2 databases) instead of five servers.

- **What stays separate:** each service has its own database, its own login, its own schema migrations, and cannot connect to the others (`REVOKE CONNECT`, MongoDB roles scoped to one database). Schemas evolve independently.
- **What is shared:** the server process, its CPU/memory and its failure domain. If the PostgreSQL server goes down, User, Order and Payment go down together.
- **Why accept that:** 16 GB laptops, Minikube and free-tier cloud nodes cannot comfortably run five database servers plus five services, RabbitMQ, Redis, Kong and monitoring.
- **Upgrade path:** because no service shares tables or logins, moving a database to its own instance (or a managed database) is a connection-string change, not a code change.

Full reasoning: [ADR-0004](../adr/0004-database-per-service.md).

## Common rules

- IDs are UUIDs, preferably **UUIDv7** (time-ordered: good index locality). PostgreSQL 18 generates them with `uuidv7()`; MongoDB documents store the UUID string as `_id`.
- Money: `bigint` `*_minor` columns (whole rials) + `char(3)` currency (`IRR`) in PostgreSQL; `{ amountMinor, currency }` sub-documents in MongoDB. Never floats.
- Timestamps: `timestamptz` (UTC) in PostgreSQL; `Date` (UTC) in MongoDB.
- PostgreSQL tables and columns are `snake_case`, tables plural. MongoDB fields are `camelCase`.
- Migrations: Prisma Migrate (User, Order), goose (Payment). MongoDB indexes are created by the service at startup.
