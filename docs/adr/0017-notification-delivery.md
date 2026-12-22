# ADR-0017: Claim each notification before sending and store its event until it is sent

- **Status:** Accepted
- **Date:** 2026-12-22
- **Phase:** 6

## Context

RabbitMQ delivers at least once ([ADR-0006](0006-rabbitmq-over-kafka.md)), so Notification Service sees some events twice. A unique `(eventId, channel)` index alone does not stop a double send: with prefetch 10, two copies can be handled at the same moment, both find no record, and both send. The Phase 1 design also left admin resend open. The record holds neither the text nor the event, so nothing could be rendered again.

SMTP and MongoDB cannot share a transaction. If the process dies after the mail server accepted an email and before the record is saved, nobody can know that it was sent.

## Decision

- **Claim, send, save.** Before sending, a worker creates the record as `RETRYING` with a 20 s lease (`lockedUntil`), or takes over a free one, in one atomic update. Another copy of the event sees the lease and comes back through the retry queue. A crashed worker's lease expires on its own.
- **When unsure, send again.** After a crash between sending and saving, the message is redelivered and sent a second time. The same applies if the server accepts an email just after our 5 s timeout. All copies have the same `Message-ID`, which helps to recognise them.
- **Postponed is not failed.** A copy that meets a lease, or finds MongoDB down, goes to the retry queue with the same `x-attempt`. Only a real failure uses up one of the 5 attempts.
- **The event stays in the record until the notification is `SENT`** (field `event`, never returned by the API). Resend publishes it to `notification.q` with `x-attempt` 5: one try on the normal path, which survives a restart.
- **Copies are confirmed and `mandatory`.** The original message is acknowledged only after RabbitMQ has stored the retry or DLQ copy. Without `mandatory`, the broker confirms a message for a missing queue and drops it.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Save `SENT` first, then send** | Never a duplicate, but a crash loses the confirmation email without a trace. A rare duplicate is the smaller harm. |
| **Prefetch 1 instead of a lease** | Only helps with one replica, and one slow email would block all others. |
| **Resend by reading the DLQ** | A queue cannot be searched by ID, and the message may have been removed. |
| **Store the rendered text** | Keeps more personal data for 90 days, and a corrected template would not be used. |

## Consequences

- Each email is sent once, except in the two rare cases above.
- Five attempts, 30 s apart, cover an outage of about two minutes. After a longer one an admin resends the `FAILED` notifications.
- A resend does not remove the old DLQ copy, and a failed resend adds another. Someone must clear the queue by hand.
- The lease must stay longer than the SMTP timeout (checked at startup) and shorter than the retry delay.
- Unsent records contain the customer's name and order for up to 90 days (TTL index).
