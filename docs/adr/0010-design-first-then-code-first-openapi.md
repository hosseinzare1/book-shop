# ADR-0010: Write OpenAPI specs design-first in Phase 1, then generate them from code

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

Part 1 of the assignment (10%) grades the design: architecture, **API contracts** and schemas, before implementation. Later, graders and teammates need API docs that match the running code. Keeping hand-written specs and code in sync by hand drifts; drift-checking tools add setup we want to avoid ([ROADMAP §1 simplicity rule](../../ROADMAP.md#1-goals--grading-strategy)).

## Decision

- **Phase 1 (design-first):** hand-written OpenAPI 3.1 specs for all five services in [`docs/api/openapi/`](../api/openapi/), plus the AsyncAPI event contract and the `.proto` files. Linted with Redocly (`recommended-strict`) and the AsyncAPI CLI. Frozen at tag **`v0.1.0-design`** as the Part 1 deliverable.
- **Phase 2 on (code-first):** each service generates its spec from code (`@nestjs/swagger` in NestJS, Huma in Go) and commits it to the same path, replacing the design file. Teammates' tasks regenerate the file with the documented export command instead of editing it.
- Differences between the frozen design and the generated specs are explained in the final report. No automated drift check.
- `.proto` and AsyncAPI files stay hand-written (they *are* the source of truth); `buf breaking` protects the protos.
- Swagger UI (`http://localhost:8081`) always shows the specs in `docs/api/openapi/`.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Design-first forever** (generate server stubs from specs) | Generated NestJS/Go server code is awkward to customise; the spec would have to be kept perfect by hand. |
| **Code-first only** | Nothing to hand in for Part 1 before implementation. |
| **Design-first + contract tests / drift checks** (e.g. Schemathesis, oasdiff in CI) | Valuable at scale; extra tooling and CI minutes for a course project. Listed as future work. |

## Consequences

- Part 1 is graded on a clean, complete design; later docs always match the code.
- The frozen design and the final API may differ in small details; the report explains them.
- The typed web API client (Phase 8) is generated from the code-first specs.
