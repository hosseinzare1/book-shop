# M1 handoff for Mahdieh and Parisa

The tag `v0.5.0-services` marks the four working services from [PR #8](https://github.com/hosseinzare1/book-shop/pull/8). Use the latest `main` for your work. The tag is a reference for the original checkout demo. The [learning notes](../../team-learning/README.md) and this guide were added after the tag.

## Both teammates

1. Follow the [setup guide](../runbooks/setup.md) for your operating system. Start Docker Desktop and open the repository root in Cursor.
2. Run the commands below from a clean checkout. The first build may take several minutes.
3. Check that verification ends with **0 failed**. The end-to-end test creates a local test account and orders, then restores stock.
4. If you have not completed your warm-up, open a small PR adding only your own row to [Verified setups](../runbooks/setup.md#verified-setups). Include your OS, tool versions, date and verification result. Ask Hossein to review it.

```bash
git switch main
git pull --ff-only
git fetch origin tag v0.5.0-services
pnpm install --frozen-lockfile
make up
make verify
make e2e
```

Look for **fail 0** at the end. The steps show an order, a replay, a cancellation with refund and a declined test card. A decline is an expected result.

## Mahdieh

**Track M is finished** (M1 to M4 are merged); only the warm-up M0 is open. The steps below show how it started. Complete [M0](mahdieh-payment.md#m0--warm-up-any-time) if outstanding, then work on [M1 — Simulation engine](mahdieh-payment.md#m1--simulation-engine). This is your first coding task. It shares a name with the release milestone.

- Read [Payment](../../team-learning/phase-04-payment-service.md) and [Order](../../team-learning/phase-05-order-service.md). Try the [Payment gRPC examples](../../services/payment-service/README.md#run-and-try-it). Use a new payment attempt key for each new outcome.
- Branch from updated `main` with `git switch -c feat/payment-simulation-engine`. Paste the M1 prompt from your brief into Cursor and review the plan before editing.
- Copy `DefaultSimulator.Decide` and its table-driven tests. Limit changes to `services/payment-service/internal/simulation/` and the new environment settings and tests in `internal/config/`. Compose already passes the four settings. Keep the existing server, payment ledger and refund handling intact.
- Demonstrate a decline and a technical failure. Explain why Order retries only the technical failure. Attach the outputs of the following checks and the gRPC examples to your PR. Use test cards without spaces.

```bash
cd services/payment-service
go test -race ./...
./coverage.sh
golangci-lint run
cd ../..
make up
make verify
```

Request Hossein's review. Continue with M2, M3 and M4 in separate PRs after the preceding task merges.

## Parisa

**Start [P0 — Warm-up](parisa-admin-panel.md#p0--warm-up-any-time) now.** For your verified setup row, use `git switch -c docs/parisa-verified-setup`. The stack now also starts the website on <http://localhost:8000>.

- Read [Product](../../team-learning/phase-03-product-service.md) and [Order](../../team-learning/phase-05-order-service.md). In [Swagger UI](http://localhost:8081/?urls.primaryName=Product%20Service), try `GET /books` with `q=harry`. Find the available stock and price in rials.
- In [Swagger UI, Order Service](http://localhost:8081/?urls.primaryName=Order%20Service), look at the admin list and status operations. Identify which two status changes an admin can make. You can inspect the schemas without signing in.
- Phase 8a is merged and [Track P](parisa-admin-panel.md) is **Ready**. Update `main`, read the web README and copy the Admin → Users example for P1. Use `feat/web-admin-books-list` for that PR. Hossein owns authentication, shared components and the generated client.
- Submit one task per PR, starting with P1 and ending with P6. Include web lint and typecheck results and screenshots of the Persian RTL layout.

## Place an order in Swagger

Keep the server `http://localhost:8000/api` (the gateway) on each Swagger page.

1. In [Swagger UI, User Service](http://localhost:8081/?urls.primaryName=User%20Service), register a disposable local account with a unique email using `POST /auth/register`. Copy the returned `accessToken` privately.
2. In [Swagger UI](http://localhost:8081/?urls.primaryName=Product%20Service), call `GET /books` with `inStock=true` and copy a book ID.
3. In [Swagger UI, Order Service](http://localhost:8081/?urls.primaryName=Order%20Service), choose **Authorize**, paste the access token and open `POST /orders`. Use a fresh key such as `walkthrough-001` for `Idempotency-Key`. Replace the book ID placeholder below.
4. Execute twice with the same key and body. Compare the order IDs and response codes. Use `POST /orders/{orderId}/cancel` on that order to return the copy. Then try the decline card `4000000000000002` with a **new** key.

```json
{
  "items": [{ "bookId": "REPLACE_WITH_BOOK_ID", "quantity": 1 }],
  "shippingAddress": {
    "recipientName": "Demo Customer",
    "phone": "+989121234567",
    "province": "Tehran",
    "city": "Tehran",
    "line1": "Azadi",
    "postalCode": "1458889694"
  },
  "payment": { "method": "card", "cardNumber": "4242424242424242" }
}
```

## Walkthrough with Hossein

Allow 35 minutes. Start the Docker build before the meeting.

| Minutes | Activity | What to check |
|---|---|---|
| 0–5 | Run `make verify` and open [Swagger UI](http://localhost:8081) | All services answer |
| 5–15 | Follow [the Swagger exercise](#place-an-order-in-swagger) | One checkout, replay, refund and decline |
| 15–20 | Open [RabbitMQ](http://localhost:15672/#/queues/%2F/notification.q) with local credentials from `.env` | Order events pass through here to Notification Service (they waited here until Phase 6) |
| 20–30 | Find Mahdieh's simulator and Parisa's future Books and Orders endpoints | Each teammate can explain the boundary of the first PR |
| 30–35 | Agree on the first branches and review steps | Each teammate knows what evidence to attach |

Follow the [PR workflow](README.md#2-the-loop-for-every-task). Send Hossein the failing command and a redacted error if you get stuck. Keep passwords, tokens, private keys and `.env` out of screenshots, logs and commits.
