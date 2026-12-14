# ADR-0012: Build every NestJS service from the user-service blueprint

- **Status:** Accepted
- **Date:** 2026-12-15
- **Phase:** 2

## Context

Four services are written in NestJS (User, Product, Order, Notification). They must behave the same way at the edges: the same error format, logs, health probes, metrics, auth checks, config handling and CI. ROADMAP Phase 2 asks the User Service to set that blueprint. Services must not share runtime code ([ADR-0003](0003-monorepo.md)), and the team is small, so the blueprint must be easy to copy and explain.

While building it, some library choices and a few details of the Phase 1 design had to be settled. This ADR records them.

## Decision

1. **Copy, don't share.** Every NestJS service has the same `src/common/` folder (problem, logging, metrics, health, auth) and the same layout as `services/user-service` ([README](../../services/user-service/README.md#the-nestjs-blueprint)). No shared npm package.
2. **Libraries:**

   | Concern | Choice | Instead of (roadmap) |
   |---|---|---|
   | Config | `zod` schema in `src/config/config.ts`, one global `APP_CONFIG` provider | `@nestjs/config`: an extra layer that adds nothing once the env is validated by zod |
   | Health | small `HealthController` returning the contract's `{ status, checks }` shape, 1 s timeout per check | `@nestjs/terminus`: its response shape differs from our OpenAPI `Health` schema |
   | Metrics | `@prometheus-io/client` 0.16 (the official successor of `prom-client`, same maintainers) + an Express middleware | `prom-client` (deprecated on npm) |
   | JWT | `jose` (sign RS256 with the private key in user-service; verify with the public key everywhere) | `@nestjs/jwt` / Passport: unnecessary layers for one algorithm |
   | Logs | `nestjs-pino` | (as planned) |
   | Rate limit | `@nestjs/throttler`, in-memory, key = client IP + email, on `/auth/login` only | (as planned) |
   | TypeScript | **6.0.3** | 7.0.2: `ts-jest` and the Nest CLI do not support TypeScript 7 yet |
   | Prisma | 7.10.1 with the `pg` driver adapter. The client is generated into `src/generated/` (gitignored) | (as planned) |

3. **Errors:** a global `ProblemFilter` turns every exception into RFC 9457. Validation errors map class-validator constraint names to the stable field codes. Unknown JSON properties are stripped (whitelist), not rejected.
4. **Migrations run as a separate one-shot step.** The Dockerfile has a `migrate` target (Prisma CLI) and a default runtime target (production deps only, 178 MB `node_modules` instead of 413 MB). Compose runs `user-service-migrate` before `user-service`. Kubernetes will use the same image as an init container (Phase 9).
5. **JWT keys are mounted files** (`JWT_PRIVATE_KEY_FILE`, `JWT_PUBLIC_KEY_FILE`), created locally by `scripts/gen-jwt-keys.sh` into the gitignored `.secrets/jwt/`. Files avoid multi-line PEM values in `.env` and map directly to Kubernetes Secret volumes.
6. **Tests:** Jest runs with `NODE_OPTIONS=--experimental-vm-modules`, because NestJS 12 is published as ES modules only. Integration tests start the whole app against Testcontainers PostgreSQL. CI uses one reusable workflow (`.github/workflows/node-service.yml`) called by a small path-filtered workflow per service.

### Deviations from the Phase 1 design (`v0.1.0-design`)

| Design | Implementation | Why |
|---|---|---|
| `/health/ready` checks PostgreSQL **and RabbitMQ** | Ready needs PostgreSQL only; RabbitMQ is reported in `checks` but does not cause `503` | User Service works without the broker (only the welcome email is lost). A broker outage must not take every user-service pod out of rotation |
| `additionalProperties: false` on request bodies | Unknown properties are removed, not rejected | Simpler for clients (the web BFF can send a superset). No unknown field ever reaches the code |
| (not specified) | 11th address → `422 validation-error`, `errors: [{ field: "addresses", code: "too_long" }]` | Reuses an existing code; no new problem slug |
| (not specified) | `PATCH …/addresses/{id}` with `isDefault: false` → `422`, code `invalid_value` | Keeps the rule "exactly one default while addresses exist" simple |
| (not specified) | malformed path UUID → `422`, field = the parameter name, code `invalid_format` | Consistent with other field errors |
| hand-written `user.yaml` | generated `user.yaml` (`pnpm openapi:export`): schema names end in `Dto`/`Request`, fewer examples, same paths, operation IDs, status codes and problem slugs | [ADR-0010](0010-design-first-then-code-first-openapi.md) |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| A shared `@bookshop/common` package | Couples the services' release cycles and breaks "services never import each other's code" (ADR-0003). Copying the ~900 lines of `src/common/` (tests included) is cheaper |
| Run migrations at app start (`prisma migrate deploy && node …`) | Needs the Prisma CLI in the runtime image (+235 MB). Every replica would race for the migration lock |
| Vitest or SWC instead of Jest + ts-jest | Jest is the documented choice (ROADMAP §3.3). The ESM flag is one environment variable |
| Rate limiting in Redis | Global counters, but adds Redis to User Service. Kong adds a gateway-wide limit in Phase 7 |

## Consequences

- New NestJS services start by copying `src/common/`, `test/helpers/`, `jest.config.js`, `eslint.config.mjs`, `tsconfig*.json` and the Dockerfile. A fix to the blueprint must be copied to each service by hand. The services are few, so this is acceptable.
- Login rate limiting is per pod. With N replicas an attacker gets N × 5 attempts per minute until Kong's limit exists (Phase 7).
- `--experimental-vm-modules` prints a warning in test output. It can be dropped when Jest loads ESM without the flag.
- Future improvements: refresh-token reuse detection (revoke the whole family when a revoked token is presented), JWKS endpoint and key rotation (ADR-0009), and trimming `@prisma/client`'s 71 MB of WASM engines for other databases.
