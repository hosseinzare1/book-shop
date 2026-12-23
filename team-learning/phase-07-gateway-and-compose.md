# Phase 7 — One front door, and breaking things on purpose

## What we built

Until now every service had its own door to the outside. Now there is one: **Kong**, on <http://localhost:8000>. The website and all APIs are behind it. We also wrote a robot customer that tests the whole shop, and two scripts that break something on purpose.

## The gateway: a receptionist

A receptionist stands at the front door of an office building. Visitors do not walk to the departments themselves.

| The receptionist … | In our system |
|---|---|
| sends you to the right department | `/api/books` goes to Product Service, `/api/orders` to Order Service |
| checks your badge | no valid token: **401**, and the service is not disturbed |
| stops someone who tries many keys | more than 20 logins per minute: **429** |
| refuses a parcel that is too large | more than 100 KB: **413** |
| gives every visit a number | `X-Request-ID`, found again in the log of every service |

Each department still checks the badge itself. If someone finds another way into the building, they are still stopped.

## Who is really knocking?

To count logins per customer, we must know the customer's address. A caller can write any address into a header called `X-Forwarded-For`, like a false return address on a letter. So Kong ignores it and writes down where the connection really comes from.

There is one exception. When you log in on the website, our own web server passes the request on. It uses a second, internal door that outsiders cannot reach, and there Kong believes the address.

## End-to-end test: a robot customer

`make e2e` registers, logs in, searches, orders, waits for the emails, cancels and checks the refund. The tests of a single service cannot find a wrong route or a missing key between services. This one can.

## Chaos tests: a fire drill

You learn whether the emergency exit works by using it. We stop the Payment Service while customers order. The first checkouts wait about 6 seconds for an error. After five failures the **circuit breaker** opens, like a fuse, and the answer comes in 0.05 seconds. Then Payment returns, one trial call succeeds and the fuse closes.

## See it working

```bash
make up
make e2e
./scripts/chaos/payment-outage.sh
./scripts/chaos/poison-notification.sh
```

1. `make e2e` ends with **fail 0**. Find the robot's four emails in [Mailpit](http://localhost:8025).
2. In the first chaos script, compare the seconds of checkout 5 and 6.
3. In the second, the number of messages in `notification.dlq` grows by one.
4. Knock without a badge: `curl -i http://localhost:8000/api/orders`. Find the request ID in the answer, then in `docker compose logs kong`.
5. Try the old door: `curl http://localhost:4001/docs` fails. Run `make debug-ports` and try again. Close it with `make debug-ports-off`.

## What to check in the PR

- Is every route in the [route table](../docs/architecture/services.md#gateway-routes) also in `deploy/compose/kong.yml`? Which ones need no token, and should they?
- Can an invented `X-Forwarded-For` avoid the login limit? (A test tries it.)
- Can you reach `/metrics` or `/health` from outside? (You must get 404.)
- Do the numbers in the [report](../docs/reports/communication-strategies.md) look like the ones you get?

## A prompt to try

> Put an API gateway in front of our services. First list every place that uses the old ports, and tell me how each will keep working. Show me the route table and which routes are public. The gateway must check tokens, limit logins per customer and refuse large bodies. Explain how it knows the customer's real address and how someone could cheat. Then write a test that plays a customer from registration to refund. Stop one service on purpose and show me what the customer sees. Prove everything from a fresh clone.
