# product-service

Book catalog, full-text search, categories and stock reservations for BookShop.
NestJS 12 + Mongoose 9 + MongoDB (`product_db`) + Redis (cache). REST on `:4002`, gRPC `product.v1.ProductService` on `:5002`.
Built from the [NestJS blueprint](../user-service/README.md#the-nestjs-blueprint) ([ADR-0012](../../docs/adr/0012-nestjs-service-blueprint.md)).

| | |
|---|---|
| REST contract | [`docs/api/openapi/product.yaml`](../../docs/api/openapi/product.yaml), generated from this code (`pnpm openapi:export`) |
| gRPC contract | [`proto/product/v1/product.proto`](../../proto/product/v1/product.proto). Stubs in [`src/generated/proto/`](src/generated/proto/) are committed (`make proto-gen`) |
| Live API docs | <http://localhost:4002/docs> (Swagger UI) (after `make debug-ports`) |
| Data | [`docs/database/mongodb.md#product_db`](../../docs/database/mongodb.md#product_db) |
| Decisions | [ADR-0013](../../docs/adr/0013-product-service-stock-and-cache.md) (stock, cache, deviations) |
| Seed data | [`scripts/seed/`](../../scripts/seed/): ≈300 books from Open Library + 10 categories (Persian names) |

## Run it

With Docker Compose (from the repo root):

```bash
make up        # builds and starts everything, then runs `make seed`
make verify    # includes product-service health, catalog, search and a gRPC call
curl -s 'localhost:8000/api/books?q=dune&limit=3' | jq '.items[].title'
```

On your machine, with the compose infrastructure running (`make up`):

```bash
cd services/product-service
pnpm install && pnpm build
export PRODUCT_DB_URL="mongodb://product_svc:<PRODUCT_DB_PASSWORD>@127.0.0.1:27017/product_db?authSource=product_db"
export REDIS_URL="redis://:<REDIS_PASSWORD>@127.0.0.1:6379"
export JWT_PUBLIC_KEY_FILE=../../.secrets/jwt/public.pem
pnpm seed && pnpm start
```

## Try it

```bash
# search, filter, sort, paginate (public)
curl -s 'localhost:8000/api/books?q=harry%20potter&inStock=true&sort=relevance&limit=5'
curl -s 'localhost:8000/api/books?category=fantasy&minPrice=2000000&maxPrice=5000000&sort=price_asc'
curl -s 'localhost:8000/api/categories'

# admin: log in as the seeded admin (user-service), then add a book and change its stock
TOKEN=$(curl -s -X POST localhost:8000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@bookshop.local","password":"local-admin-pw-change-me"}' | jq -r .accessToken)
ID=$(curl -s -X POST localhost:8000/api/books -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"isbn":"9780441172719","title":"Dune","authors":["Frank Herbert"],"categories":["science-fiction"],"price":{"amountMinor":4500000,"currency":"IRR"},"initialStock":3}' | jq -r .id)
curl -s -X PATCH localhost:8000/api/books/$ID/stock -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"delta":-5}'   # 409 insufficient-stock

# gRPC (what Order Service calls), with grpcurl in Docker
docker run --rm --network bookshop_default -v "$PWD/proto:/proto:ro" fullstorydev/grpcurl:v1.9.3 -plaintext \
  -import-path /proto -proto product/v1/product.proto \
  -d "{\"order_id\":\"$(uuidgen | tr A-Z a-z)\",\"items\":[{\"book_id\":\"$ID\",\"quantity\":2}]}" \
  product-service:5002 product.v1.ProductService/ReserveStock
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PRODUCT_DB_URL` | — (required) | MongoDB URL of `product_db` (user `product_svc`, `authSource=product_db`) |
| `REDIS_URL` | — (required) | Redis URL with password. The service starts and works without Redis |
| `JWT_PUBLIC_KEY_FILE` | — (required) | public PEM from `scripts/gen-jwt-keys.sh` (only the public key: this service never signs) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `bookshop-user-service` / `bookshop` | expected `iss` / `aud` |
| `PORT` / `GRPC_PORT` | `4002` / `5002` | REST and gRPC ports |
| `GRPC_PROTO_DIR` | the repo's `proto/` (image: `/app/proto`) | where `product/v1/product.proto` is loaded from |
| `REDIS_TIMEOUT_MS` | `100` | timeout of every Redis call |
| `CACHE_BOOK_TTL_SECONDS` / `CACHE_LIST_TTL_SECONDS` / `CACHE_LIST_MAX_PAGE` | `300` / `30` / `3` | cache lifetimes; search pages up to this number are cached |
| `RESERVATION_TTL_SECONDS` / `SWEEPER_INTERVAL_SECONDS` | `300` / `60` | reservation expiry and sweeper period |
| `SEED_DIR` | the repo's `scripts/seed/` (image: `/app/seed`) | folder of `books.json` + `categories.json` for the seed command |
| `LOG_LEVEL`, `SWAGGER_ENABLED` | `info`, `true` | |

## Tests

```bash
pnpm test:unit   # fast, no Docker: query builder, slugs, DTO validation codes, gRPC error mapping, guards, config
pnpm test:int    # real MongoDB 9 + Redis 8 via Testcontainers (needs Docker): REST, cache, Redis outage, gRPC, concurrency
pnpm test:cov    # both + coverage gate (70%)
pnpm lint && pnpm typecheck
```

The concurrency tests in [`test/stock.int-spec.ts`](test/stock.int-spec.ts) prove that stock cannot be oversold: 50 parallel orders for 10 copies → exactly 10 reservations, stock `available 0 / reserved 10`.

## Behaviour worth knowing

- **Search:** `q` uses a MongoDB text index (weights: title 10, authors 5, description 1, English stemming). `sort=relevance` needs `q`; without `q` the default is `newest`. `author` is an exact match. `sort=bestselling` orders by `soldCount`, `sort=stock_asc` by copies left. Deleted books never appear.
- **Sold copies:** `soldCount` goes up when an order's stock is committed and down when a committed order is cancelled ([ADR-0022](../../docs/adr/0022-sold-count-and-order-statistics.md)).
- **Soft delete:** `DELETE /books/{id}` sets `deletedAt`. The book keeps its ISBN (a new book with that ISBN gets `409 isbn-taken`), and reservations of existing orders still release and commit correctly.
- **Slugs** are made from the title when the book is created (`dune`, then `dune-3fa2c1` on a clash) and never change afterwards.
- **Stock** is changed only by atomic conditional updates: by an admin (`PATCH /books/{id}/stock`) or by Order Service (gRPC). It can never go below zero, even with concurrent requests. Each adjustment is logged with the admin's user ID and `reason`.
- **gRPC** (`ReserveStock`, `CommitStock`, `ReleaseStock`) is idempotent by order ID and all-or-nothing per order. Business errors carry `error-reason` (`out_of_stock`, `book_unavailable`, `reservation_committed`, `reservation_released`), `book-id` and `available` trailers. A sweeper releases reservations not committed within 5 minutes. Details and known limits: [ADR-0013](../../docs/adr/0013-product-service-stock-and-cache.md).
- **Cache:** `GET /books/{id}` (5 min), search pages 1–3 and category counts (30 s) are cached in Redis. A book's cache entry is dropped on every change, including stock. Search pages become stale at once after an admin catalog change, while stock in search results may be up to 30 s old. If Redis is slow or down, every call fails over to MongoDB within 100 ms; after 5 failures in a row a circuit breaker skips Redis for 10 s. Requests that miss the same key at the same moment share one MongoDB read. `/health/ready` reports Redis but stays `200` without it.
- **Metrics** (besides the blueprint's HTTP metrics): `cache_requests_total{cache,result}`, `circuit_breaker_state{target="redis"}`, `stock_operations_total{operation,result}`, `grpc_server_handled_total{method,code}`, `grpc_server_handling_seconds`.
- **Seeding** (`make seed`, run by `make up`) upserts by ISBN and is safe to repeat: details and prices are refreshed, IDs, slugs and **stock are only set for new books**. Books without a `soldCount` get it once from the committed reservations.
