# Phase 5 — Following a book from the shelf to a paid order

## What we built

Order Service keeps the customer's receipt and tracking history. Product knows which books are available and how much they cost. Payment simulates the card charge. Order talks to both over gRPC, a way to call another service using a shared description of the request and reply. One side uses TypeScript and the other can use Go.

## Why checkout takes several steps

Imagine a bookseller putting the last copy of a book aside while you pay. If the card is declined, the bookseller puts it back. If you have paid but the reservation expired, the shop owes you a refund. This sequence of local steps is a **saga**. The action that undoes a previous step, such as putting the book back, is **compensation**.

The order remembers its original price. A customer looking at an old order still sees what they paid after a catalog price change. A version number acts like the revision on a paper form. If two people submit changes based on the same revision, only one can win.

## Why retrying is safe within an attempt

A lost reply is like losing a receipt. The bank may have accepted the payment. When the connection fails, Order asks again using the same payment reference. Payment recognizes it and can return the original result. Order allows three calls in total and varies the pauses so many customers do not retry at the same instant.

A decline is a clear answer. The customer may choose to pay again. That creates a new attempt number. A timeout alone cannot prove that a charge failed. A real bank integration would need to check uncertain outcomes before a fresh charge.

After five consecutive technical failures, a **circuit breaker** stops calling Payment. Think of a closed checkout lane. People can go elsewhere immediately. After 15 seconds the next customer tests the lane. If the payment works, everyone can use it again.

## Why the outbox matters

Saving an order and sending a message are two writes. If the computer stops between them, the shop can have a paid order and no notification. This is the **dual-write problem**.

We file a receipt and a reminder to send the message in the same database transaction. Either both are saved or neither is. A worker sends the reminder through RabbitMQ and marks it sent after RabbitMQ confirms it. Imagine the post office accepting a letter just before we lose our checklist. We might send it twice. The message ID stays the same so Phase 6 can recognize a duplicate.

## See it and review it

From the repository root, use a local stack where you can interrupt Payment. Install the project dependencies with pnpm first.

```bash
make up
make verify
pnpm --filter @bookshop/order-service exec ts-node scripts/demo.ts --outage
docker compose logs order-service | grep 'circuit changed'
```

Look for one confirmation, a replay of the same receipt, a refund and a decline. Check that the book comes back. Watch the sixth outage request skip the payment retries, then check that the failed order succeeds after Payment returns. In RabbitMQ management, inspect notification.q with requeue enabled. Email arrives in Phase 6.

For the PR, check that a customer cannot read another customer's order, a double click cannot charge twice, and a refunded order cannot ship. Look for the release after a decline and the event row beside the history update. Check that no card number appears in the stored order or event.

## A prompt to try

> Use the tagged checkout contracts and the User Service blueprint. Show me a plan. Build one order flow with price snapshots, guarded transitions and an undo step for each failure. Explain which calls can be retried and which key must stay the same. Save the event and status together. Test two simultaneous retries, a decline, a hanging payment server and a missing broker acknowledgment. Show me the stock counts and circuit states before and after the demo.
