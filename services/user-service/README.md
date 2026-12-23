# user-service

Registration, login, JWT issuing, refresh/logout, profile, addresses and user administration for BookShop.
NestJS 12 + Prisma 7 + PostgreSQL (`user_db`). HTTP on `:4001`. Publishes `user.registered` to RabbitMQ.

It is also the **NestJS blueprint**: Product, Order and Notification copy its structure and its `src/common/` files (see [Blueprint](#the-nestjs-blueprint)).

| | |
|---|---|
| API contract | [`docs/api/openapi/user.yaml`](../../docs/api/openapi/user.yaml), generated from this code (`pnpm openapi:export`) |
| Live API docs | <http://localhost:4001/docs> (Swagger UI) (after `make debug-ports`) |
| Data | [`docs/database/postgres.md#user_db`](../../docs/database/postgres.md#user_db), schema in [`prisma/`](prisma/) |
| Event | `user.registered` in [`docs/api/asyncapi.yaml`](../../docs/api/asyncapi.yaml) |
| Decisions | [ADR-0009](../../docs/adr/0009-jwt-rs256.md) (JWT), [ADR-0012](../../docs/adr/0012-nestjs-service-blueprint.md) (blueprint) |

## Run it

With Docker Compose (from the repo root):

```bash
make up        # creates .env and the JWT keys, builds and starts everything, runs the migrations
make verify    # includes user-service health, metrics and auth checks
```

On your machine, with the compose infrastructure running (`make up`):

```bash
cd services/user-service
pnpm install
pnpm prisma:generate
export USER_DB_URL="postgresql://user_svc:<USER_DB_PASSWORD>@127.0.0.1:<POSTGRES_PORT>/user_db"
export RABBITMQ_URL="amqp://<RABBITMQ_USER>:<RABBITMQ_PASSWORD>@127.0.0.1:5672"
export JWT_PRIVATE_KEY_FILE=../../.secrets/jwt/private.pem JWT_PUBLIC_KEY_FILE=../../.secrets/jwt/public.pem
pnpm prisma:migrate && pnpm build && pnpm start
```

Port 4001 is free unless `make debug-ports` is active. Kong keeps using the container, so call your copy on `localhost:4001` directly.

## Try it

```bash
# register (also logs in) -> 201 with accessToken, refreshToken, user
curl -s -X POST localhost:8000/api/auth/register -H 'content-type: application/json' \
  -d '{"email":"sara@example.com","password":"correct-horse-battery","fullName":"Sara Ahmadi","phone":"+989121234567"}'

# log in -> 200
TOKEN=$(curl -s -X POST localhost:8000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"sara@example.com","password":"correct-horse-battery"}' | jq -r .accessToken)

# who am I -> 200
curl -s localhost:8000/api/users/me -H "Authorization: Bearer $TOKEN"
```

The first admin is created at startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (`.env`; defaults in `.env.example`).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `USER_DB_URL` | — (required) | PostgreSQL URL of `user_db` (login `user_svc`) |
| `RABBITMQ_URL` | — (required) | AMQP URL. The service starts and works without the broker |
| `JWT_PRIVATE_KEY_FILE` / `JWT_PUBLIC_KEY_FILE` | — (required) | PEM files from `scripts/gen-jwt-keys.sh` |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `bookshop-user-service` / `bookshop` | `iss` / `aud` claims |
| `JWT_ACCESS_TTL_SECONDS` / `REFRESH_TOKEN_TTL_DAYS` | `900` / `7` | token lifetimes |
| `LOGIN_RATE_LIMIT` / `LOGIN_RATE_WINDOW_SECONDS` | `5` / `60` | login attempts per IP + email |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_FULL_NAME` | unset | first admin, created if the email does not exist |
| `PORT`, `LOG_LEVEL`, `SWAGGER_ENABLED` | `4001`, `info`, `true` | |

Config is validated with zod at startup ([`src/config/config.ts`](src/config/config.ts)). A bad value stops the process with a list of every problem.

## Tests

```bash
pnpm test:unit   # fast, no Docker
pnpm test:int    # real PostgreSQL 18 via Testcontainers (needs Docker); RabbitMQ deliberately absent
pnpm test:cov    # both + coverage gate (70%)
pnpm lint && pnpm typecheck
```

NestJS 12 is published as ES modules only. The test scripts run Jest with `NODE_OPTIONS=--experimental-vm-modules` so Jest can load it.

## Behaviour worth knowing

- **Errors** are always `application/problem+json` ([`docs/api/README.md`](../../docs/api/README.md#errors-rfc-9457-problem-details)). Login returns the same `invalid-credentials` for an unknown email and a wrong password, and spends the same argon2 time on both.
- **Refresh tokens** are random 32-byte strings. Only their SHA-256 hash is stored. Every refresh revokes the old token (a conditional update, so two parallel refreshes cannot both succeed). A password change revokes all of the user's tokens. A daily job (03:00 UTC) deletes expired tokens.
- **Role changes** apply at the user's next refresh (≤ 15 min), because roles are read from the access token.
- **Addresses:** at most 10 (the 11th is `422`, field `addresses`, code `too_long`). The first address becomes the default. Deleting the default promotes the newest remaining address. `isDefault: false` is rejected: make another address the default instead. Writes for one user are serialized by locking the user row.
- **`user.registered`** is published after the user row is committed, directly (no outbox) and with publisher confirms. If the broker is down, registration still succeeds: the event is logged (`event not published`) and counted in `events_publish_failed_total`, and the connection is retried in the background (1 s → 30 s backoff).
- **Readiness** (`/health/ready`) needs PostgreSQL only. RabbitMQ is reported in `checks` but does not make the service unready, because nothing but the welcome email depends on it.
- **Unknown JSON fields** are silently removed (whitelist). Only declared fields reach the code.

## The NestJS blueprint

Copy this layout and the `src/common/` folder into a new service, then rename (`user-service` → `<name>-service`, port, DB variables). Services never import each other's code: each one has its own copy.

```text
src/
├── main.ts                    bootstrap: logger, configureApp, Swagger at /docs, listen
├── app.setup.ts               everything main.ts AND the integration tests share (pipes, filter, helmet, OpenAPI)
├── app.module.ts              blueprint modules first, then feature modules
├── config/                    zod-validated env -> typed AppConfig (inject with @Inject(APP_CONFIG))
├── common/
│   ├── problem/               ProblemException + Problems.*, global ProblemFilter, validation pipe -> 422 codes,
│   │                          @ApiProblems() docs helper, UuidParam pipe, shared regexes (Iran mobile, postal code)
│   ├── logging/               nestjs-pino: JSON lines with time, level, service, msg, requestId; X-Request-ID in/out
│   ├── metrics/               /metrics: default Node metrics + http_requests_total + http_request_duration_seconds
│   ├── health/                /health/live (no deps) and /health/ready (critical deps, 1 s timeout each)
│   └── auth/                  JwtVerifier (public key only), global JwtAuthGuard + RolesGuard,
│                              @Public(), @Roles('admin'), @CurrentUser()
├── prisma/  (or mongoose/)    DB client as a global provider, disconnect on shutdown
├── events/                    EventPublisher (confirm channel, never throws, reconnects), uuidv7()
└── <feature>/                 controller (HTTP + OpenAPI decorators) -> service (rules) -> DB; dto/ with class-validator
test/
├── helpers/keys.ts            throwaway RS256 key pair
└── app.int-spec.ts            the whole app against Testcontainers
```

Rules the blueprint enforces:

| Concern | How |
|---|---|
| Secure by default | `JwtAuthGuard` is global. Public routes say `@Public()`. Admin routes say `@Roles('admin')` |
| Errors | throw `ProblemException` / `Problems.*` with a documented slug. Anything else becomes a logged `500 internal-error` with no details |
| Validation | DTO classes with class-validator. Constraint names map to the stable codes (`required`, `invalid_format`, `too_long`, …) in `validation.ts`. Use `@IsOptionalNotNull()` for PATCH fields and `@IsNullable()` for nullable ones |
| Request ID | the first middleware sets `req.id` from `X-Request-ID` (or a new UUID) and echoes it. Every log line and problem body carries it. Pass it as `correlationId` into events |
| Metrics | route labels are templates (`/users/me/addresses/:addressId`), never raw URLs. Add business counters with `MetricsService.counter()` |
| Shutdown | `enableShutdownHooks()`. Providers close connections in `onModuleDestroy`. The container runs `node` as PID 1 |
| OpenAPI | code-first with `@nestjs/swagger`. `pnpm openapi:export` writes `docs/api/openapi/<service>.yaml` without a DB (Nest preview mode). It must pass `make lint-api` |
| Docker | multi-stage, `node:26-slim`, non-root, prod deps only. Prisma services add a `migrate` target run once before the app |
| CI | add `.github/workflows/ci-<service>.yml` calling `node-service.yml` (lint, typecheck, tests + coverage, build, Docker build) |
