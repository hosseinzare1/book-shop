# Phase 6 — Letters that always arrive

## What we built

Notification Service writes to the customer: a welcome email, "your order was placed", "payment failed", "shipped", "delivered" and "cancelled". Confirmed and shipped orders also get an SMS. All texts are in Persian, with Jalali dates and prices in Toman.

On a laptop nothing reaches real people. Emails land in **Mailpit**, a fake inbox. The SMS is only written to the log and the database.

## Message queues: the letter tray

A shop assistant who posts every letter personally keeps the next customer waiting. So the assistant drops a note in a tray and carries on. A clerk takes the notes from the tray and writes the letters.

RabbitMQ is the tray, Order Service the assistant, Notification Service the clerk. If the clerk is ill, notes pile up but nobody at the counter notices. This happened to us: 97 notes from earlier test orders were waiting when we started this service, and it worked through them.

## At-least-once delivery: when in doubt, ask again

The clerk throws a note away only after the letter is posted and written in the logbook. This is an **acknowledgement**. If the clerk faints halfway, RabbitMQ gives the note to someone again. So no note is lost, but one may arrive twice.

## Idempotency: twice is the same as once

Pressing a lift button three times calls one lift. That is **idempotency**. Every note has a number. Before writing a letter, the clerk puts that number in the logbook with "I am on it". A second clerk with a copy of the same note sees the entry and leaves it alone.

One gap remains. If the clerk posts the letter and faints before noting it, the next clerk cannot know and posts it again. We accept this rare double letter, because the alternative is a customer who never hears about a paid order.

## Retry and dead-letter queue

If the post office is closed, the note goes to a waiting tray and comes back after 30 seconds. After five failed tries it goes to the **dead-letter queue**, a tray for problems that a person must look at. The notification is marked `FAILED`, and an admin can press *resend*. A note nobody can read goes there at once, because reading it again will not help.

If the email was sent but the SMS failed, only the SMS is tried again.

## See it working

```bash
make up
pnpm --filter @bookshop/order-service exec ts-node scripts/demo.ts
```

1. Open [Mailpit](http://localhost:8025). You should see four Persian emails: welcome, order placed, order cancelled and payment failed.
2. Find the SMS: `docker compose logs notification-service | grep 'mock SMS'`.
3. Stop the post office with `docker compose stop mailpit` and run the demo again. The orders still work.
4. Look at `notification.retry` in [RabbitMQ](http://localhost:15672/#/queues) (login values are in `.env`).
5. Run `docker compose start mailpit` within two minutes. The emails arrive within about 30 seconds.

## What to check in the PR

- Is a message acknowledged only after the result is saved or the copy is confirmed?
- Does a test deliver the same event several times and count one email?
- Could a customer's name containing HTML change the email? (The templates must escape it.)
- Do the logs hide full email addresses and phone numbers?
- Can a customer open the admin list? (They must get 403.)

## A prompt to try

> Build a service that reads events from a RabbitMQ queue and sends emails. First tell me which queues exist, with which settings, and how many messages wait in them. Then show me a plan that explains what happens if the service crashes at each step. Acknowledge a message only when its result is safe. Retry with a delay, and move a message to a dead-letter queue after five attempts. Test the same event three times at once, a stopped mail server, an unreadable message and a broken broker connection. Show me the inbox and the queue counts as proof.
