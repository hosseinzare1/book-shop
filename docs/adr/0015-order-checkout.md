# ADR-0015 — Guard checkout attempts and compensate failed stock commits

- **Status** Accepted
- **Date** 2026-12-15
- **Phase** 5

## Context

[ADR-0008](0008-saga-orchestration-and-outbox.md) gives Order responsibility for checkout. PostgreSQL can commit the history and event together, but it cannot undo a gRPC call. Two customers clicking retry on the same account must never start two new charges for the same failed payment. A reservation can also expire after a successful payment.

## Decision

Use a unique customer and checkout key plus a SHA-256 digest of the validated, key-sorted request. Keep the card out of rows, logs and events. Claim the order version before reserving or cancelling. This serializes competing actions on that order. A lost version race returns 409. Reserve and cancel hold a database connection during bounded RPCs. The charge runs outside the transaction after the reservation and attempt number commit.

Use native gRPC deadlines of one second for Product and two for Payment. Cockatiel retries only unavailable and deadline errors twice with jitter. Three wire attempts still count as one failure for the downstream breaker. A decline proves reachability. Five consecutive exhausted calls open the breaker for 15 seconds. The next call probes recovery. The first Compose demo exposed a separate reconnect delay in the transport. Limit DNS resolution intervals and reconnect backoff to one second and use gRPC wait-for-ready within the same deadlines. This lets a half-open probe reach a restarted container without adding more attempts.

Commit the order, history and outgoing event together. Each relay locks one pending row with `FOR UPDATE SKIP LOCKED` through the broker confirm. Retry without changing the event ID. A crash between confirmation and the database commit can cause duplicates. Notification must deduplicate them. Declare the durable `notification.q` binding for `order.*` before publishing so the events have a destination before Phase 6. The queue arguments follow AsyncAPI.

## Differences from v0.1.0-design

- The [Product contract](../../proto/product/v1/product.proto) requires refund and cancellation on an expired reservation. Add the internal transition `STOCK_RESERVED → CANCELLED` only for failed stock commit after payment. Save the payment ID and failure reason, refund and release idempotently. Retry unfinished compensation every 30 seconds. The event uses the contract's administrative cancellation category with a system reason. A background retry uses the order ID for correlation.
- If refund fails during ordinary cancellation, return 503 and keep the order unchanged. If refund succeeds but stock return fails, persist `REFUNDED`, block shipping and let the caller retry cancellation. Never repeat a completed refund on this path.
- A missing book during price lookup leaves no order. A book disappearing during reservation or an exhausted reservation call leaves a rejected order with history. A technical failure returns 503.
- The generated spec follows ADR-0012 for names, examples, validation, malformed path UUIDs and unknown properties. Missing or malformed checkout keys return 400. Request hashing ignores JSON property order and stripped fields.

## Alternatives considered

A single long database transaction across checkout would hide the order while Payment was processing and still could not roll back a charge. An in-memory mutex could only protect one replica. A separate workflow engine would add operational complexity for a simulated checkout.

## Consequences

The design handles retries and known compensation failures. It does not provide distributed atomicity. A crash before recording an RPC outcome can leave an intermediate order requiring manual reconciliation. A lost final payment reply can leave an unknown charge outcome. Real payments would require reconciliation by attempt key before permitting a new charge. Product expires uncommitted reservations after five minutes. Confirmed orders whose refund succeeded but whose release failed require another cancellation request.

## Update 2026-12-25 (Phase 11)

Limiting the reconnect backoff was not enough. `grpc-js` has no connect timeout, and it asks DNS again only after a connection attempt has failed. An attempt to the old address of a replaced container can hang for more than a minute, so all trial calls in that time failed (seen once in CI). Order now opens a new channel, with its own connections, when the breaker becomes half-open. A shorter kernel timeout (`tcp_syn_retries`) also worked, but it is a container setting that Kubernetes does not allow by default.
