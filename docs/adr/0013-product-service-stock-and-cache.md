# ADR-0013: Reserve stock with guarded single-document updates and cache the catalog by generation

- **Status:** Accepted
- **Date:** 2026-12-15
- **Phase:** 3

## Context

Product Service (ROADMAP §4.2) owns the catalog in MongoDB and serves two very different clients:

- the website, through REST: many reads (search, book pages), few admin writes;
- Order Service, through gRPC: `ReserveStock`, `CommitStock` and `ReleaseStock` during checkout. These calls must never oversell a book, must be safe to retry (Order retries on `UNAVAILABLE` / `DEADLINE_EXCEEDED`), and must undo themselves when one item of an order is missing.

MongoDB runs as a **single node** (ADR-0004, ROADMAP §4.2), so multi-document transactions are not available. Redis is the read cache, and a Redis outage must never fail a request (ROADMAP §5.3). The service is built from the NestJS blueprint (ADR-0012). This ADR records how stock and cache work, plus the small deviations from the Phase 1 design.

## Decision

1. **Stock changes are guarded single-document updates.**
   - Taking copies: `updateOne({ _id, deletedAt: null, "stock.available": { $gte: qty } }, { $inc: { available: -qty, reserved: +qty } })`. MongoDB applies the filter and the `$inc` atomically, so two orders can never both take the last copy.
   - All-or-nothing: the items of one order are taken one by one. If one fails, the copies already taken in this call are given back (local compensation), and the call answers `FAILED_PRECONDITION` with `error-reason` `out_of_stock` (plus `book-id` and `available`) or `book_unavailable`.
   - Admin stock adjustment (`PATCH /books/{id}/stock`) uses the same pattern (`available >= -delta` for removals).
2. **Every reservation status change is guarded by the expected status.** A `reservations` document per order (`_id` = order ID) makes the calls idempotent:
   - `ReserveStock` takes the copies first, then inserts the reservation (or turns a `RELEASED` one back into `RESERVED`, for a payment retry). If a duplicate call for the same order won the insert, this call gives its copies back and returns the winner's reservation.
   - `CommitStock` and `ReleaseStock` first switch the status with `findOneAndUpdate({ _id, status: <expected> })`. Only after that do they apply the stock `$inc`. Of two concurrent calls, only one sees the old status, so stock is changed once.
   - The **sweeper** (every 60 s, in every replica) releases `RESERVED` reservations past `expiresAt` (5 min) through the same guarded switch.
3. **Cache-aside with a catalog generation.** Redis (ioredis, behind a cockatiel 100 ms timeout + circuit breaker that opens after 5 failures in a row and retries after 10 s) caches:
   - `book:<id>` for 5 min. It is deleted on every admin write **and** every stock change, because the book page shows stock.
   - search pages 1–3 (`books:<generation>:<hash of the query>`) and category counts (`categories:<generation>`) for 30 s. Admin catalog writes run `INCR catalog:gen`, which makes all of them unreachable at once without scanning keys.
   - Stock changes from orders do **not** bump the generation. Otherwise checkout traffic would empty the search cache all the time. Search results may show a stock up to 30 s old; the book page and `ReserveStock` are always exact.
   - Any Redis error counts as a miss (`cache_requests_total{result="error"}`). `circuit_breaker_state{target="redis"}` is exported for Grafana (Phase 11).
4. **MongoDB schema at startup, no migration job.** The service creates missing collections with a JSON Schema validator (price > 0, `IRR`, stock never negative) and ensures the indexes (idempotent). The `product_svc` user (role `readWrite`) is allowed to do this. The text index sets `language_override: "textLanguage"`, because books have a `language` field that MongoDB would otherwise read as the stemming language.
5. **gRPC in the same process** (`@nestjs/microservices` hybrid app). The `.proto` is loaded at runtime. The committed ts-proto stubs (Decision Log, 2026-12-14) give the TypeScript types. The gRPC controller is `@Public()`: it is internal, not routed through Kong, and protected by the network (NetworkPolicy in Phase 9).
6. **Seed data through the service code.** `scripts/seed/fetch-openlibrary.ts` was run once. `scripts/seed/books.json` (≈300 books) and `categories.json` are committed. `make seed` (also run by `make up`) executes `node dist/seed/seed.cli.js` in the container. The command upserts by ISBN and sets ID, slug and stock only on insert, so running it again never undoes sales.

### Deviations from the Phase 1 design (`v0.1.0-design`)

| Design | Implementation | Why |
|---|---|---|
| `500` listed on every operation | not listed per operation (still returned as `internal-error`) | same generator behaviour as user-service (ADR-0012) |
| malformed `bookId` (not specified) | `422`, field `bookId`, code `invalid_format` | blueprint rule (ADR-0012) |
| `PATCH /books/{id}` with `{}` → `minProperties: 1` | `422`, field `body`, code `required` | reuses an existing code |
| (not specified) | the slug does **not** change when the title changes | links to the book keep working |
| (not specified) | `minPrice > maxPrice` → `422`, field `maxPrice`, code `too_small` | clearer than an empty page |
| (not specified) | a deleted book still holds its ISBN (`409 isbn-taken`) | the unique index covers deleted books; old orders keep pointing to it |
| `additionalProperties: false` on bodies | unknown properties are removed, not rejected | blueprint rule (ADR-0012) |
| hand-written `product.yaml` | generated (`pnpm openapi:export`): same paths, operation IDs, problem slugs; schema names end in `Dto`/`Request` | ADR-0010 |
| category list cached (design) | cached for 30 s under the catalog generation | as designed; the TTL was not specified |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| MongoDB replica set + multi-document transactions | Correct by construction, but needs a 3-member (or single-member) replica set in compose, Minikube and the cloud. The guarded updates give the same guarantee for our access pattern |
| Claim the reservation first (insert a `RESERVING` document, then take stock) | Removes the race between duplicate calls (see Consequences), but adds a fourth status that Order and the sweeper must understand, and a crashed claim cannot know which items it took |
| Delete cached search pages by pattern (`SCAN books:*`) | Slower as the cache grows, and not atomic. Incrementing one counter is O(1) |
| Bump the generation on every stock change | Exact stock in search results, but checkout traffic would keep the search cache nearly empty, which defeats the load-test goal |
| Seed with `mongoimport` | Would bypass slug generation, the category check and the "never reset stock" rule |

## Consequences

- **No overselling** is proven by an integration test (50 concurrent orders for 10 copies: exactly 10 win, stock `0/10`). Other tests cover multi-book orders racing in opposite orders, 20 parallel duplicates of one order, and commit vs release racing.
- **Known window 1 (crash):** without transactions, a crash between taking the copies and writing the reservation leaves those copies in `reserved` with no reservation to sweep. An admin can fix the stock with `PATCH /books/{id}/stock`. Upgrade path: replica set + transactions.
- **Known window 2 (duplicates on tight stock):** if a duplicate `ReserveStock` arrives while the first call is still taking the last copies, the duplicate may see `out_of_stock` before the first call has recorded its reservation. Order then rejects the order, and the sweeper returns the copies after 5 minutes. Order sends retries one after another, so this needs a retry to overlap a slow first call on the very last copies.
- Search results can show stock up to 30 s old; the book page cannot.
- A cache delete that fails while Redis is down leaves a stale book page for at most its TTL (5 min) after Redis comes back.

## Update 2026-12-26 (Phase 12)

Load tests showed a weakness of plain cache-aside: when Redis is down, or its breaker opens for a moment, every visitor starts the same MongoDB queries, and the service becomes too busy to recover quickly. Requests that miss the same key at the same time now **share one database read** (`CacheService.load`). A write removes the running read from the list, so no request after a write gets, or caches, an older value. This works per copy of the service, without a lock in Redis. Numbers: [load-testing.md](../reports/load-testing.md#improvement-share-one-database-read).
