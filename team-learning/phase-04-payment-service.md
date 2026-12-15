# Phase 4 — What happens if checkout asks twice?

Imagine pressing Pay and losing your connection before the answer appears. The shop needs a way to ask again without charging twice. Our payment service uses test cards only. No money changes hands.

Order gives each attempt a ticket number, such as an order ID followed by `:1`. Repeating the same request with that ticket is safe. This property is called idempotency. PostgreSQL lets one copy of the service work on the ticket at a time. If a second copy asks while the first is busy, it gets a temporary error. After the first finishes, the same ticket retrieves the recorded answer. A decline stays declined. Choosing to try a different card starts a new attempt with `:2`.

Payment writes the result and a history entry together. If someone cancels a successful order, a refund adds another entry. Repeating the refund keeps the same refund time. Only the last four digits of the test card are kept.

## How can TypeScript talk to Go?

Both sides use the same form, defined in `proto/payment/v1/payment.proto`. Tools generate code for each language. The TypeScript Order service planned for Phase 5 will fill in the fields, and gRPC will send the encoded form to Go. The Go service sends back the payment or an error. Neither team has to copy the other team's code.

## See it working and review the PR

1. Run `make up && make verify`. Check that Payment is healthy and cannot edit or delete history.
2. Follow the first command block in `services/payment-service/README.md`. Compare the first two IDs. They should match. The decline should say `card_declined`.
3. Repeat the refund and compare dates. Check that the response shows only four card digits. Opening the payment URL without signing in should give 401.
4. Look in the PR for the test with 20 simultaneous calls. It checks the history contains one creation, one success and one refund. Mahdieh will add other failure modes later.

## A prompt to try

“Build a simulated checkout service using the attached contract. Explain how two servers prevent duplicate payments. Show what happens when the reply is lost, the bank declines, or a customer cancels twice. Use a real test database, demonstrate concurrent requests, and show me the results without printing card numbers or credentials.”
