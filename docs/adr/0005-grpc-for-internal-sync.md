# ADR-0005: Use gRPC for internal synchronous calls

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

During checkout Order Service needs immediate answers from two services: current prices and a stock reservation from Product, and a payment result from Payment. The customer is waiting, so these calls are synchronous. Order is TypeScript (NestJS) and Payment is Go, so the contract must be language-neutral. The brief asks for REST or gRPC plus a message queue, with timeouts, retries and circuit breakers.

## Decision

- Internal synchronous calls use **gRPC with Protocol Buffers**: `product.v1.ProductService` (`GetBooks`, `ReserveStock`, `CommitStock`, `ReleaseStock`) and `payment.v1.PaymentService` (`ProcessPayment`, `RefundPayment`, `GetPayment`), in [`proto/`](../../proto/).
- Contracts are managed with **Buf**: `buf lint` (STANDARD + COMMENTS), `buf format`, and `buf breaking` against `main` in CI.
- Stubs are generated per consumer (ts-proto for NestJS, protoc-gen-go for Go) and committed inside each service, so services share the contract and never each other's code.
- Every call has a **deadline** (Product 1 s, Payment 2 s). Error codes separate **business** failures (`FAILED_PRECONDITION`, `INVALID_ARGUMENT`, `NOT_FOUND`: never retried) from **technical** ones (`UNAVAILABLE`, `DEADLINE_EXCEEDED`: retried, counted by the circuit breaker). Business errors carry an `error-reason` in trailing metadata.
- All mutating RPCs are **idempotent** (by `order_id` for stock, by `idempotency_key` for payments), so retries are safe.
- External clients (browser, web app) use REST/JSON through Kong; gRPC ports are never exposed outside the cluster.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **REST/JSON** between services | Familiar, but no generated typed clients across TS and Go without extra tooling, no built-in deadlines, and error semantics are looser. |
| **Messaging (request/reply over RabbitMQ)** for checkout | The customer waits for the answer anyway; request/reply over a broker adds latency and complexity. |
| **GraphQL federation** | Aimed at client-facing aggregation, not service-to-service commands. |

## Consequences

- One `.proto` file is the single source of truth for a TypeScript client and a Go server: a clear demonstration of language independence.
- Breaking changes are caught in CI; new fields must be added compatibly (new field numbers, no renames).
- gRPC is harder to call by hand than REST: we document `grpcurl` examples in the service READMEs.
- Kubernetes load balancing of long-lived HTTP/2 connections is per connection; acceptable at our scale (a mesh or client-side balancing is future work).
