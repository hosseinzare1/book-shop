# notification-service

Listens to shop events on RabbitMQ and sends Persian emails and SMS. Keeps a history and lets an admin resend failed messages.
NestJS 12 + Mongoose 9 + MongoDB (`notification_db`), REST on `:4005`. Built from the [NestJS blueprint](../user-service/README.md#the-nestjs-blueprint).

| | |
|---|---|
| Events consumed | [`asyncapi.yaml`](../../docs/api/asyncapi.yaml): `user.registered` and `order.*` from `notification.q` |
| REST contract | [`notification.yaml`](../../docs/api/openapi/notification.yaml), generated from this code (`pnpm openapi:export`) |
| Live API docs | <http://localhost:4005/docs> (after `make debug-ports`) |
| Data | [`mongodb.md`](../../docs/database/mongodb.md#notification_db) |
| Decisions | [ADR-0017](../../docs/adr/0017-notification-delivery.md) (claiming, duplicates, resend) |

## Try it

From the repository root:

```bash
make up
make e2e
docker compose logs notification-service | grep 'mock SMS'
```

The emails are in [Mailpit](http://localhost:8025): welcome, order confirmed, cancelled, payment failed.

**Email outage.** Orders still work, and the emails arrive after Mailpit returns. (`make e2e` itself then fails, because it waits for the emails.)

```bash
docker compose stop mailpit
make e2e
docker compose logs notification-service | grep 'retry scheduled'
docker compose start mailpit
```

Start Mailpit again within two minutes. After 5 attempts, 30 s apart, a message moves to `notification.dlq` and its notification is `FAILED`.

**A message nobody can read** goes straight to the dead-letter queue: [`scripts/chaos/poison-notification.sh`](../../scripts/chaos/poison-notification.sh).

**Resend a failed notification** (admin only):

```bash
TOKEN=$(curl -s localhost:8000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@bookshop.local","password":"local-admin-pw-change-me"}' | jq -r .accessToken)
curl -s 'localhost:8000/api/admin/notifications?status=FAILED' -H "Authorization: Bearer $TOKEN" | jq
curl -s -X POST localhost:8000/api/admin/notifications/<id>/resend -H "Authorization: Bearer $TOKEN" | jq .status
```

## How a message is handled

1. [`BrokerService`](src/broker/broker.service.ts) declares the queues, consumes with prefetch 10 and reconnects after a broker restart.
2. [`EventConsumer`](src/notifications/event.consumer.ts) validates the event. An unreadable one is rejected and RabbitMQ moves it to the DLQ. `route()` decides what follows an attempt: finish, retry or dead-letter.
3. [`NotificationSender`](src/notifications/notification.sender.ts) handles email and SMS separately. A retry skips the one that was already sent.
4. [`NotificationStore`](src/notifications/notification.store.ts) claims a record before sending, so two copies of an event cannot both send.
5. The message is acknowledged only after the result is saved, or after RabbitMQ confirmed the retry or DLQ copy.

Good to know:

- **Duplicates:** an email is sent twice only if the service dies between sending and saving, or if the mail server accepts it just after our timeout.
- **MongoDB outage:** messages circle through the retry queue without using up attempts.
- **Resend:** one attempt. The old copy in the DLQ stays until you purge the queue, and a failed resend adds another.
- **Texts** are in [`src/templates/`](src/templates/). HTML views escape every value from an event.
- **SMS:** the mock provider writes the text to the log. For a real company, implement `SmsProvider` and change one line in [`notifications.module.ts`](src/notifications/notifications.module.ts).
- **"Pay again" and tracking links** open `/orders/{id}` on the web app, after a login if needed. Keep the two addresses in step ([page](../../apps/web/src/app/%28shop%29/orders/%5BorderId%5D/page.tsx)).
- **Queue arguments** cannot change on an existing queue. After changing `RETRY_DELAY_MS`, delete `notification.retry` first (when it is empty).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `NOTIFICATION_DB_URL`, `RABBITMQ_URL`, `JWT_PUBLIC_KEY_FILE` | — (required) | MongoDB, broker, public key for tokens |
| `SMTP_HOST` / `SMTP_PORT` | — (required; Compose: `mailpit`) / `587` (Compose: `1025`) | mail server |
| `SMTP_SECURE` | `false` | `true` = TLS from the start (port 465). With a user and `false`, STARTTLS is required |
| `SMTP_USER` / `SMTP_PASSWORD` | empty | login of a real provider |
| `EMAIL_FROM` | — (required; Compose: `no-reply@bookshop.local`) | sender address |
| `SHOP_URL` | — (required; Compose: `http://localhost:<GATEWAY_PORT>`) | base of the links in messages |
| `SMTP_TIMEOUT_MS`, `SEND_LEASE_MS`, `RETRY_DELAY_MS` | `5000`, `20000`, `30000` | keep them in this order: timeout < lease < retry delay |
| `PORT`, `LOG_LEVEL`, `SWAGGER_ENABLED`, `JWT_ISSUER`, `JWT_AUDIENCE` | `4005`, `info`, `true`, … | as in every service |

A real provider needs new `SMTP_*` and `EMAIL_FROM` values only.

## Metrics

| Metric | Meaning |
|---|---|
| `events_consumed_total{type,outcome}` | messages by outcome: `finish`, `retry`, `dead-letter`, `unreadable` |
| `notifications_total{channel,template,result}` | send attempts: `sent`, `retrying`, `failed` (gave up) |
| `notification_send_duration_seconds{channel,result}` | time to hand over one message |
| `circuit_breaker_state{target="smtp"}` | 0 closed, 1 open, 2 half-open |

## Tests

```bash
pnpm test:unit   # no Docker: templates, formats, event validation, routing, sender rules, config
pnpm test:int    # RabbitMQ, MongoDB and Mailpit in Testcontainers
pnpm test:cov    # both, with the coverage gate
pnpm lint && pnpm typecheck
```
