# ADR-0006: Use RabbitMQ for asynchronous events

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

Some work must not block the customer and must not fail an order when it fails: confirmation emails and SMS, welcome emails. These are classic asynchronous events. We need per-message acknowledgement, delayed retries, a dead-letter queue and a small resource footprint (Minikube, free-tier nodes). Volume is tiny (a few events per order).

## Decision

- **RabbitMQ 4** with one durable **topic exchange** `bookshop.events`. Routing key = event type (`order.confirmed`, `user.registered`, ...).
- Notification Service consumes queue `notification.q` (bound to `order.*` and `user.registered`) with **manual ack** and prefetch 10.
- **One retry queue** `notification.retry` (message TTL 30 s, dead-letters back to `notification.q`); after **5 attempts** the message goes to `notification.dlq`. Unparseable messages are rejected straight to the DLQ.
- **At-least-once** delivery (outbox + publisher confirms + manual ack) with an **idempotent consumer** (unique `(eventId, channel)`), so each email is sent once.
- Events use a CloudEvents-style envelope `{ id, type, source, time, correlationId, data }`, documented in [`docs/api/asyncapi.yaml`](../api/asyncapi.yaml).

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Apache Kafka** | Built for high-throughput streams, replay and event sourcing. Heavier to run (brokers, partitions, more memory), and retries/DLQ need extra topics and code. Our need is task routing with retries. Future work if we add analytics streams. |
| **Redis Streams** | Already have Redis, but weaker routing, no native dead-lettering, and Redis is only a cache for us. |
| **NATS JetStream** | Light and fast, but less familiar and fewer ready-made management/metrics tools. |
| **Direct HTTP call** Order → Notification | The customer would wait for SMTP, and an email failure could fail the order. |

## Consequences

- Order never waits for email; a down SMTP server only delays notifications.
- The management UI (`:15672`) and Prometheus endpoint (`:15692`) make queues and DLQ depth visible for the demo and alerts.
- Duplicates are possible by design; every consumer must stay idempotent.
- Ordering across different orders is not guaranteed (not needed).
