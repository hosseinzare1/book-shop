# ADR-0007: Use Kong (DB-less) as API gateway and Kubernetes ingress

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

Browsers and the web app need one entry point for five services. Cross-cutting concerns (routing, JWT checks, rate limiting on login, CORS, request IDs, metrics) should not be re-implemented in every service. The brief names an API gateway/ingress, and Kong is one of the tools it suggests. The gateway should behave the same in Docker Compose and Kubernetes.

## Decision

- **Kong Gateway in DB-less mode** with a declarative `deploy/compose/kong.yml` locally, and the **Kong Ingress Controller** (Helm chart) in Minikube and the cloud.
- Public paths are prefixed with `/api` and routed by prefix to each service; Kong removes the prefix (`/api/books` → product-service `/books`). Route table: [services.md](../architecture/services.md#gateway-routes). Everything else goes to the web app.
- Plugins: **JWT** (RS256 public key) on protected routes, **rate limiting** (login), **CORS**, **correlation-id** (`X-Request-ID`), **request-size limiting**, **Prometheus**.
- Services **also** verify the JWT themselves (defence in depth; and they must work before Kong exists in Phase 7).
- `/health/*`, `/metrics` and gRPC ports are not routed.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **NGINX Ingress** | Simple and common, but JWT validation and rate limiting need extra modules or annotations; not the same tool locally. |
| **Traefik** | Good Kubernetes integration, but JWT validation requires the enterprise version or plugins. |
| **Spring Cloud Gateway / custom Node gateway** | Another service to write and maintain. |
| **Next.js BFF as the only gateway** | Would hide the APIs from Swagger/e2e tests and couple every service to the web app. |

## Consequences

- Same routing and plugins in all environments; declarative config lives in Git.
- Kong adds a hop (~1 ms) and one more component to monitor.
- The public key must be distributed to Kong as configuration (ConfigMap/Secret); key rotation is manual (future work: JWKS).
