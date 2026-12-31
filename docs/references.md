# References

All external sources, tools, data and AI assistance used in BookShop. Updated in every phase that introduces something new. Final check in Phase 13.

## Assignment

- *Scalable Systems*, MSc Computer Science: Practical Assignment "Design, Develop, and Deploy a Microservice-based Application" (course brief).

## Standards and specifications

- RFC 9457, *Problem Details for HTTP APIs*: <https://www.rfc-editor.org/rfc/rfc9457>
- RFC 9562, *Universally Unique IDentifiers (UUIDs)* (UUIDv7): <https://www.rfc-editor.org/rfc/rfc9562>
- ISO 8601 date/time format; ISO 4217 currency codes
- Conventional Commits 1.0.0: <https://www.conventionalcommits.org/en/v1.0.0/>
- CloudEvents specification (event envelope): <https://cloudevents.io/>
- OpenAPI Specification 3.1: <https://spec.openapis.org/oas/v3.1.0>
- M. Nygard, "Documenting Architecture Decisions" (2011): <https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions>
- AsyncAPI Specification 3.1 (event contract): <https://www.asyncapi.com/docs/reference/specification/v3.1.0>
- Protocol Buffers (proto3) and gRPC status codes: <https://protobuf.dev/programming-guides/proto3/>, <https://grpc.io/docs/guides/status-codes/>
- IETF draft *The Idempotency-Key HTTP Header Field* (replay, 409/422 semantics): <https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/>
- RFC 9110 *HTTP Semantics* (status codes, `Retry-After`): <https://www.rfc-editor.org/rfc/rfc9110>
- RFC 7519 *JSON Web Token* and RFC 7518 (RS256): <https://www.rfc-editor.org/rfc/rfc7519>, <https://www.rfc-editor.org/rfc/rfc7518>
- ITU-T E.164 (phone number format); ISO 4217 (`IRR`); ISO 3166-1 (`IR`); ISO 639-1 (language codes); ISBN-13 (ISO 2108)
- Unicode CLDR, Persian (`fa`) locale data — digits, Solar Hijri calendar, number formats: <https://cldr.unicode.org/>
- Luhn algorithm (ISO/IEC 7812-1), used to validate test card numbers

## Architecture patterns and references (Phase 1)

- S. Brown, *The C4 model for visualising software architecture*: <https://c4model.com/>
- C. Richardson, *Microservices patterns*: Database per service, Saga, Transactional outbox, API gateway, Circuit breaker, Idempotent consumer — <https://microservices.io/patterns/>
- OWASP Password Storage Cheat Sheet (argon2id): <https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html>
- RabbitMQ docs: dead-lettering and message TTL (retry queue design): <https://www.rabbitmq.com/docs/dlx>, <https://www.rabbitmq.com/docs/ttl>
- MongoDB docs: text indexes, TTL indexes, atomic single-document updates: <https://www.mongodb.com/docs/manual/indexes/>
- Stripe test card numbers (the convention our simulator's magic cards follow): <https://docs.stripe.com/testing>

## Tools and infrastructure (Phase 0)

| Tool | Use | Link |
|---|---|---|
| PostgreSQL (official Docker image) | relational databases | <https://hub.docker.com/_/postgres> |
| MongoDB (official Docker image) | document databases | <https://hub.docker.com/_/mongo> |
| Redis (official Docker image) | cache | <https://hub.docker.com/_/redis> |
| RabbitMQ (official Docker image) | message broker | <https://www.rabbitmq.com/> |
| Mailpit | local fake SMTP inbox | <https://mailpit.axllent.org/> |
| Docker & Docker Compose | containers, local orchestration | <https://docs.docker.com/> |
| pnpm | package manager / workspaces | <https://pnpm.io/> |
| commitlint, husky | commit message linting, git hooks | <https://commitlint.js.org/>, <https://typicode.github.io/husky/> |
| markdownlint-cli2, yamllint | docs/config linting | <https://github.com/DavidAnson/markdownlint-cli2>, <https://yamllint.readthedocs.io/> |
| gitleaks | secret scanning | <https://github.com/gitleaks/gitleaks> |
| GitHub Actions, Dependabot | CI, dependency updates | <https://docs.github.com/actions> |

## Tools (Phase 1)

| Tool | Use | Link |
|---|---|---|
| Redocly CLI | OpenAPI lint | <https://redocly.com/docs/cli/> |
| AsyncAPI CLI | AsyncAPI validation | <https://www.asyncapi.com/tools/cli> |
| Buf | protobuf lint, format, breaking-change check, code generation | <https://buf.build/docs/> |
| ts-proto | TypeScript (NestJS) gRPC stubs | <https://github.com/stephenh/ts-proto> |
| protoc-gen-go, protoc-gen-go-grpc | Go gRPC stubs | <https://pkg.go.dev/google.golang.org/protobuf>, <https://pkg.go.dev/google.golang.org/grpc/cmd/protoc-gen-go-grpc> |
| Mermaid, mermaid-cli | diagrams in Markdown, SVG/PNG export | <https://mermaid.js.org/>, <https://github.com/mermaid-js/mermaid-cli> |
| Swagger UI | interactive API docs | <https://swagger.io/tools/swagger-ui/> |

## Frameworks and libraries (Phase 2, user-service)

| Library | Use | Link |
|---|---|---|
| NestJS (+ `@nestjs/swagger`, `@nestjs/throttler`, `@nestjs/schedule`) | service framework, OpenAPI, login rate limit, cron | <https://docs.nestjs.com/> |
| Prisma ORM 7 (+ `@prisma/adapter-pg`) | PostgreSQL schema, migrations, typed client | <https://www.prisma.io/docs> |
| pino / nestjs-pino | structured JSON logs | <https://getpino.io/>, <https://github.com/iamolegga/nestjs-pino> |
| Prometheus JS client (`@prometheus-io/client`) | metrics | <https://github.com/prometheus/client_js> |
| jose | JWT sign/verify (RS256) | <https://github.com/panva/jose> |
| node-argon2 | argon2id password hashing | <https://github.com/ranisalt/node-argon2> |
| amqplib | RabbitMQ client (publisher confirms) | <https://amqp-node.github.io/amqplib/> |
| class-validator, class-transformer, zod | request validation, config validation | <https://github.com/typestack/class-validator>, <https://zod.dev/> |
| helmet | HTTP security headers | <https://helmetjs.github.io/> |
| Jest, ts-jest, Supertest, Testcontainers | unit and integration tests | <https://jestjs.io/>, <https://node.testcontainers.org/> |
| ESLint, typescript-eslint | code linting | <https://typescript-eslint.io/> |
| Docker Buildx actions | CI image builds | <https://github.com/docker/build-push-action> |

Sources for Phase 2 design details: RabbitMQ publisher confirms <https://www.rabbitmq.com/docs/confirms>; OWASP Authentication Cheat Sheet (same error for unknown user and wrong password, login throttling) <https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html>; Kubernetes liveness/readiness probes <https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/>.

## Frameworks and libraries (Phase 3, product-service)

| Library | Use | Link |
|---|---|---|
| Mongoose 9 | MongoDB models, indexes, atomic updates | <https://mongoosejs.com/docs/> |
| ioredis | Redis client (cache-aside) | <https://github.com/redis/ioredis> |
| cockatiel | Redis timeouts and circuit breaker, Order gRPC retries and circuit breakers | <https://github.com/connor4312/cockatiel> |
| `@nestjs/microservices`, `@grpc/grpc-js`, `@grpc/proto-loader` | gRPC server (`product.v1.ProductService`) | <https://docs.nestjs.com/microservices/grpc>, <https://github.com/grpc/grpc-node> |
| grpcurl (Docker image `fullstorydev/grpcurl`) | calling the gRPC API by hand and in `make verify` | <https://github.com/fullstorydev/grpcurl> |
| Testcontainers (`GenericContainer`) | MongoDB and Redis in integration tests | <https://node.testcontainers.org/> |

Sources for Phase 3 design details: MongoDB atomicity of single-document updates <https://www.mongodb.com/docs/manual/core/write-operations-atomicity/>; text indexes, weights and `language_override` <https://www.mongodb.com/docs/manual/core/indexes/index-types/index-text/>; schema validation <https://www.mongodb.com/docs/manual/core/schema-validation/>; cache-aside pattern <https://learn.microsoft.com/azure/architecture/patterns/cache-aside>; gRPC metadata (trailers) <https://grpc.io/docs/guides/metadata/>.

## Frameworks and libraries (Phase 8a, web)

| Library | Use | Link |
|---|---|---|
| Next.js, React | website and its server side | <https://nextjs.org/docs>, <https://react.dev/> |
| Tailwind CSS, shadcn/ui, Radix UI, Lucide, Sonner | styles, components, icons, toasts | <https://tailwindcss.com/>, <https://ui.shadcn.com/>, <https://www.radix-ui.com/>, <https://lucide.dev/>, <https://sonner.emilkowal.ski/> |
| TanStack Query | loading and refreshing data in the browser | <https://tanstack.com/query/> |
| openapi-typescript, openapi-fetch | typed API client from our OpenAPI files | <https://openapi-ts.dev/> |
| react-hook-form, zod | forms and validation | <https://react-hook-form.com/>, <https://zod.dev/> |
| Vazirmatn (Saber Rastikerdar, SIL Open Font License) through Fontsource | Persian font | <https://github.com/rastikerdar/vazirmatn>, <https://fontsource.org/> |
| Estedad (SIL Open Font License) through Fontsource | Font of the headings | <https://fontsource.org/fonts/estedad> |
| UI/UX Pro Max (MIT) | Design guidelines for the AI assistant: style, density, layout and accessibility rules | <https://github.com/nextlevelbuilder/ui-ux-pro-max-skill> |
| Zustand (Phase 8b) | shopping cart, saved in the browser | <https://zustand.docs.pmnd.rs/> |
| Playwright (Phase 8b) | test in a real browser | <https://playwright.dev/> |
| Open Library Covers API (Phase 8b) | book covers in two sizes | <https://openlibrary.org/dev/docs/api/covers> |
| Vitest, Testing Library | tests | <https://vitest.dev/>, <https://testing-library.com/> |

Sources for Phase 8a design details: Backends for Frontends pattern <https://samnewman.io/patterns/architectural/bff/>; Next.js proxy file convention <https://nextjs.org/docs/app/api-reference/file-conventions/proxy>; OWASP CSRF Prevention Cheat Sheet (Fetch Metadata) <https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html>; `Set-Cookie` attributes <https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Set-Cookie>.

## Tools (Phase 7, gateway and chaos tests)

| Tool | Use | Link |
|---|---|---|
| Kong Gateway 3.9 (plugins: jwt, rate-limiting, cors, correlation-id, request-size-limiting, request-termination, prometheus, pre-/post-function) | API gateway | <https://docs.konghq.com/gateway/3.9.x/>, <https://docs.konghq.com/hub/> |
| socat (Docker image `alpine/socat`) | forwards the service ports on request | <http://www.dest-unreach.org/socat/>, <https://github.com/alpine-docker/socat> |
| Node.js test runner | end-to-end tests | <https://nodejs.org/api/test.html> |

Frameworks and libraries added in later phases (Kubernetes tooling, Prometheus/Grafana, k6, …) are listed here when they are introduced. Versions: [ADR-0002](adr/0002-tech-stack.md).

## Online demo server (Phase 9b)

| Tool | Use | Link |
|---|---|---|
| Caddy 2.11 | HTTPS with Let's Encrypt in front of Kong | <https://caddyserver.com/docs/automatic-https>, <https://caddyserver.com/docs/caddyfile/directives/reverse_proxy> |
| Docker Compose override files (`!reset`, profiles) | the server setup on top of the development file | <https://docs.docker.com/reference/compose-file/merge/> |
| PostgreSQL `pg_dump`, MongoDB `mongodump` | backup and restore | <https://www.postgresql.org/docs/18/app-pgdump.html>, <https://www.mongodb.com/docs/database-tools/mongodump/> |
| sslip.io | a host name for a bare IP address | <https://sslip.io/> |

## Kubernetes and CI/CD (Phases 9a and 10)

| Tool | Use | Link |
|---|---|---|
| Minikube, kind | local and CI clusters | <https://minikube.sigs.k8s.io/docs/>, <https://kind.sigs.k8s.io/> |
| Kustomize, HPA, PDB, NetworkPolicy | manifests and policies | <https://kubectl.docs.kubernetes.io/references/kustomize/>, <https://kubernetes.io/docs/concepts/services-networking/network-policies/> |
| Calico | enforces NetworkPolicies on Minikube | <https://docs.tigera.io/calico/latest/> |
| Kong Ingress Controller (Helm chart `kong/ingress` 0.25.0) | ingress and plugins | <https://docs.konghq.com/kubernetes-ingress-controller/>, <https://github.com/Kong/charts> |
| GitHub Actions: `helm/kind-action`, `docker/bake-action`, `docker/login-action` | pipelines | <https://docs.github.com/actions>, <https://docs.docker.com/build/bake/> |
| Trivy, `aquasecurity/trivy-action` (pinned to a commit after CVE-2026-33634) | image scanning | <https://trivy.dev/>, <https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23> |
| `dataaxiom/ghcr-cleanup-action` | removes old images | <https://github.com/dataaxiom/ghcr-cleanup-action> |
| k6 | load smoke test | <https://grafana.com/docs/k6/latest/> |

## Monitoring (Phase 11)

| Tool | Use | Link |
|---|---|---|
| Prometheus 3, `promtool` | collects metrics, checks and tests the alert rules | <https://prometheus.io/docs/> |
| Alertmanager | alert emails | <https://prometheus.io/docs/alerting/latest/configuration/> |
| Grafana 13 | dashboards from files | <https://grafana.com/docs/grafana/latest/administration/provisioning/> |
| RabbitMQ Prometheus plugin | metrics per queue (`/metrics/detailed`) | <https://www.rabbitmq.com/docs/prometheus> |
| RED method (Tom Wilkie) | choice of the panels | <https://grafana.com/blog/2018/08/02/the-red-method-how-to-instrument-your-services/> |

## Load testing (Phase 12)

| Topic | Use | Link |
|---|---|---|
| Grafana k6: executors, thresholds, web dashboard | the load tests and their HTML reports | <https://grafana.com/docs/k6/latest/> |
| Open and closed load models | why requests arrive at a fixed rate | <https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/> |
| Dropped iterations | how to see that the shop is overloaded | <https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/dropped-iterations/> |
| Kubernetes horizontal pod autoscaling | the autoscaling experiment | <https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/> |
| GitHub Actions and Packages billing, Actions limits | rules for public repositories ([CI/CD runbook](runbooks/cicd.md#minutes-and-storage)) | <https://docs.github.com/en/billing/concepts/product-billing/github-actions> |

## Data sources

- Open Library (book metadata and covers, Phase 3): <https://openlibrary.org/developers/api>. Fetched once with `scripts/seed/fetch-openlibrary.ts` (Search API, Works API, ISBN API; one request at a time with a pause, descriptive User-Agent), committed as `scripts/seed/books.json`, used under their terms. Open Library data is published as open data; cover images are served from <https://covers.openlibrary.org> and credited by the `openLibraryId` of each book. Prices and stock in the seed file are generated, not from Open Library.

## Payment implementation

- [PostgreSQL transaction advisory locks](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS), [pgx](https://pkg.go.dev/github.com/jackc/pgx/v5), [sqlc](https://docs.sqlc.dev/), [goose](https://github.com/pressly/goose)
- [Huma](https://huma.rocks/), [chi](https://github.com/go-chi/chi), [Go JWT](https://pkg.go.dev/github.com/golang-jwt/jwt/v5), [Prometheus Go client](https://github.com/prometheus/client_golang)
- [gRPC Go](https://grpc.io/docs/languages/go/), [grpcurl](https://github.com/fullstorydev/grpcurl), [Testcontainers PostgreSQL](https://golang.testcontainers.org/modules/postgres/), [distroless](https://github.com/GoogleContainerTools/distroless)

## Notification implementation

- RabbitMQ: [consumer acknowledgements and publisher confirms](https://www.rabbitmq.com/docs/confirms), [dead letter exchanges](https://www.rabbitmq.com/docs/dlx), [TTL](https://www.rabbitmq.com/docs/ttl); [amqplib](https://amqp-node.github.io/amqplib/)
- [Nodemailer](https://nodemailer.com/), [Handlebars](https://handlebarsjs.com/), [cockatiel](https://github.com/connor4312/cockatiel), [Mailpit API](https://mailpit.axllent.org/docs/api-v1/)

## AI-usage disclosure

The university allows AI-assisted development for this assignment. We disclose it as follows.

- **Tools:** OpenAI Codex (Phases 4 and 5), Claude Code (Anthropic), used by Hossein (lead) for most of the project; Cursor, used by Mahdieh and Parisa for their team tracks (`docs/team-tasks/`), configured by `AGENTS.md`.
- **How it was used:** planning each phase from `ROADMAP.md`; writing code, tests, configuration (Docker, Kubernetes, CI) and documentation drafts; running commands to verify results; explaining concepts for the team-learning notes.
- **Human responsibility:** the team designed the architecture and agreed on every decision (ROADMAP §12 Decision Log, ADRs). Each member directed their own AI sessions and ran and checked the output. Hossein reviewed and merged every pull request, including the teammates' track work. Teammates also reproduced the system from the documentation. Every result in our reports was produced by running the system, not by asking the AI for it.
- **Traceability:** the prompts used to start each phase are in `ROADMAP.md` (§8, §9). `CLAUDE.md` is the context file given to the assistant. Commits made with AI assistance carry a `Co-Authored-By` trailer.
- **Limits we applied:** no secrets or personal data were shared with the AI service beyond the repository contents. AI-generated text in reports was rewritten and checked by the team.

| Phase | AI-assisted work |
|---|---|
| 0 | Repository skeleton, Docker Compose infrastructure and DB isolation checks, tooling config, CI, ADR drafts, README/runbook/CLAUDE.md drafts, version research |
| 1 | Drafts of the OpenAPI, AsyncAPI and proto contracts, Mermaid diagrams, database design and ADRs 0004–0011 from the lead's decisions (currency, Persian UI, card flow, stub generation); lint/render tooling, Swagger UI, CI workflow; running every check |
| 2 | User Service code and the NestJS blueprint (auth, errors, logs, metrics, health, events), Prisma schema and migration, unit and Testcontainers tests, Dockerfile, compose and CI workflows, ADR-0012 and docs; running the tests, compose stack and curl checks |
| 3 | Product Service code (catalog REST API, Redis cache with circuit breaker, gRPC stock reservations, sweeper), Open Library fetch script and seed command, unit, Testcontainers and concurrency tests, Dockerfile, compose and CI, ADR-0013 and docs; running the tests, compose stack, curl and grpcurl checks |
| 4 | Payment core, Go tests, generated contracts, Compose and CI, ADR-0014, Track M handoff, local race tests, curl and grpcurl verification |
| 5 | Order checkout and tracking, generated gRPC clients, retries, circuit breakers, transactional outbox, tests, Compose demo, CI and ADR-0015 |
| 6 | Notification Service code (RabbitMQ consumer, retry and dead-letter handling, Persian templates, SMTP and mock SMS, history API), unit and Testcontainers tests, Dockerfile, Compose and CI, ADR-0017 and docs; running the tests, the stack and the failure checks |
| 8a | Web foundation (BFF login, token refresh, admin guard, shared components, Admin → Users page), Persian texts, tests, Dockerfile, Compose and CI, ADR-0016, Track P brief; running the tests, the stack and the browser checks |
| 9b | Production Compose override, Caddy, deploy, backup and rehearsal scripts, server runbook; running the rehearsal, restore and end-to-end checks |
| 11 | Monitoring profile, dashboards, alert rules and their tests, chaos script options, the fix for Order's hanging gRPC connection, runbook; firing the alerts and taking the screenshots |
| 12 | Coverage audit and new tests, k6 scripts, experiments and their analysis, shared database reads in Product Service, both test reports; running all tests and load runs |
| 9a, 10 | Kubernetes manifests and scripts, GitHub Actions workflows, runbooks; running them in CI |
| 8b | Storefront (registration, catalog, book page, cart, checkout, confirmation), Persian texts, unit tests, Playwright test and CI steps, docs; running the tests, the stack and the browser checks |
| 8c | Customer account pages (orders, pay again, cancel, profile, addresses, messages), admin notifications and payment simulator, consistency pass, Persian texts, unit tests, Playwright test, docs; running the tests, the stack and the browser checks |
| 8d | Website redesign (theme, home, catalog, book page, cart drawer, checkout, account, admin dashboard), cover cache, sold count and order statistics with tests, ADR-0021 and ADR-0022, docs; measuring covers and layout shift, accessibility audit, running the tests, the stack and the browser checks |
