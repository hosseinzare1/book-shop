# ADR-0003: One monorepo with independently buildable services

- **Status:** Accepted
- **Date:** 2026-12-08
- **Phase:** 0

## Context

The brief asks for one GitHub repository with all code, configuration and documentation, shared with the instructor. We have five services (four NestJS, one Go), a Next.js web app, shared contracts (`proto/`, OpenAPI, AsyncAPI), deployment manifests and reports. One lead builds everything; two teammates review. Microservices should still be **independently buildable and deployable**. A monorepo must not turn into a distributed monolith.

## Decision

A single Git monorepo with this top-level layout ([ROADMAP §6](../../ROADMAP.md#6-repository-layout)): `apps/`, `services/`, `proto/`, `docs/`, `deploy/`, `tests/`, `scripts/`, `.github/`.

- **pnpm workspaces** (`pnpm-workspace.yaml`: `apps/*`, `services/*`) manage the TypeScript packages with one lockfile and a shared content-addressable store (fast installs, less disk use).
- The **Go payment service** is its own Go module (`services/payment-service/go.mod`), outside pnpm.
- A root **Makefile** is the single entry point for humans and CI (`make help`).
- **Independence rules:**
  1. Each service has its own `package.json`/`go.mod`, `Dockerfile`, config and database credentials.
  2. **No shared runtime library** between services. Services share *contracts* (`proto/`, `docs/api/`), not code. Generated code is generated into each service.
  3. CI jobs are per service with `paths` filters, so a change to one service builds and tests only that service ([ROADMAP §7.3](../../ROADMAP.md#73-github-actions-budget-private-repo)).
  4. Images are versioned and deployed per service.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Polyrepo** (one repo per service) | Truest independence, but 7+ repos to share with the instructor, cross-repo PRs for every contract change, duplicated CI setup. Too much overhead for a 3-person course project. |
| **Nx / Turborepo** | Task caching and dependency graphs are useful at scale; for six packages they add configuration and concepts the reviewers would also have to learn. pnpm filters + `paths` filters in CI are enough. |
| **Shared `libs/` package** (logging, auth, errors) | Less duplication, but couples release cycles and makes every service depend on one package. We copy a small *blueprint* instead (set by User Service in Phase 2). |

## Consequences

- One clone gives graders everything; atomic PRs can change a contract and its consumers together.
- Some small, deliberate code duplication across NestJS services (the blueprint).
- CI must use path filters to stay within the private-repo Actions budget.
- Upgrade path: any service can be extracted into its own repository later without code changes, because none imports another.
