# ADR-0014: Serialize simulated payment attempts in PostgreSQL

- **Status:** Accepted
- **Date:** 2026-12-15
- **Phase:** 4

## Context

Order retries a technical failure with the same key. Two replicas may see that key before either has saved a result. The proto requires an immediate `UNAVAILABLE` for an attempt in progress. A committed decline must replay as the same error with the same payment ID.

## Decision

Use `pg_try_advisory_xact_lock` on a 64-bit hash of the key, then look up the full unique key under a row lock. Compare the SHA-256 digest of order ID and amount and check the owner. A terminal row is replayed. A technical failure can run again on the same row. The simulator is local and has no external side effects, so one transaction can include the decision, delay and ledger writes. A deadline before commit rolls back the attempt and releases the lock. A lost reply after commit is safe to retry.

A conditional update refunds only a succeeded row. The winner appends the refund reason. Later callers read the original refund. The migration revokes ordinary ledger privileges and grants only SELECT and INSERT to the service role. This protects against application DML mistakes. The role still owns its schema and can administer permissions.

Use the same distroless binary for the one-shot goose migration, health command and server. Huma generates the REST spec. RS256 claims, problem slugs, request IDs, health and HTTP metric labels follow ADR-0012. Internal gRPC follows ADR-0013.

## Differences from v0.1.0-design

- A duplicate sees the transaction lock instead of a separately committed PROCESSING row. A crash cannot strand a payment in that state. Cancellation before commit leaves no durable attempt. Reusing the key with a different owner also returns `idempotency_key_reuse`.
- Phase 4 exposes only the owner/admin lookup and operational routes. The generated spec omits the list and simulation routes until Track M implements them. It has fewer examples, marks malformed payment IDs as 422 with `invalid_format`, and uses a nullable string for failure codes. The full design remains at the tag.
- Only the decline card is special in the core. Other valid cards succeed until M1. The singleton configuration table is empty until M2.

## Alternatives and consequences

A Go mutex would protect only one process. A unique insert alone could block until a slow transaction finishes. A hash collision can briefly make an unrelated caller retry, but the full key controls replay. Each simulated delay occupies a database connection. A real external payment processor would need its own idempotency guarantee and reconciliation before this design could be used for real charges.
