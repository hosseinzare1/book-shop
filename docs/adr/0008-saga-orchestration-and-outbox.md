# ADR-0008: Orchestrate checkout as a saga and publish order events with a transactional outbox

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

Checkout touches three services with three databases: Order (the order), Product (stock) and Payment (the charge). There is no distributed transaction across them. We still need: no overselling, no charge without an order, stock returned when payment fails, and a confirmation email that is never lost. Writing to the database and then publishing to RabbitMQ in two steps (the "dual write") can lose events if the process crashes in between.

## Decision

**Saga, orchestrated by Order Service** ([sequence diagrams](../architecture/sequences.md)):

1. `GetBooks` (prices from Product, never from the client) → order `PENDING`.
2. `ReserveStock` → `STOCK_RESERVED`, or `REJECTED` if not enough stock.
3. `ProcessPayment` → on success `CommitStock` and `CONFIRMED`; on failure the compensation `ReleaseStock` and `PAYMENT_FAILED` (the customer may pay again).
4. Cancel of a confirmed order: `ReleaseStock` (returns copies) + `RefundPayment`.

The order status machine (transition table + guard, optimistic locking with `version`) is in [order.yaml](../api/openapi/order.yaml). Every step is idempotent, so retries are safe; Product's sweeper releases reservations that were never committed (5 min), as a safety net if Order crashes mid-saga.

**Transactional outbox, in Order Service only:** each status change that emits an event writes the order update, the history row and an `outbox_events` row in **one PostgreSQL transaction**. A relay worker reads unpublished rows with `FOR UPDATE SKIP LOCKED` (safe with several replicas), publishes them with publisher confirms and marks them published.

User Service publishes `user.registered` **directly** (no outbox): a lost welcome email is acceptable, and this keeps User simple.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Choreography** (services react to each other's events) | No central place that knows the order's state; harder to follow, test and explain; the customer needs a synchronous answer anyway. |
| **Two-phase commit (XA)** | Not supported across PostgreSQL, MongoDB and gRPC services; blocks on failures. |
| **Publish directly after commit** in Order | Simpler, but an event is lost if the process dies between commit and publish; the confirmation email is the brief's core requirement. |
| **Change data capture** (Debezium) | Reliable, but Kafka Connect and extra infrastructure are far too heavy here. |
| **Outbox in every service** | More code for events whose loss is harmless. |

## Consequences

- The order's state is always explainable from `order_status_history`; graders can follow one service.
- Events are delivered at least once and may be duplicated; consumers dedupe by event `id`.
- Order Service carries the most complex logic and gets the most tests (saga branches, resilience, outbox).
- Events can be delayed while RabbitMQ is down, but never lost.
