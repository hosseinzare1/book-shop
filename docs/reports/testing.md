# Testing (Part 6)

What we test, at which level, how to run it, and how much of the code the tests reach. All numbers come from a run on 2026-12-27.

## Coverage

| Package | Tests | Statements | Branches | Functions | Lines | Target | CI fails below |
|---|---|---|---|---|---|---|---|
| payment-service (Go) | 116 | **93.2%** | – | – | – | 80% | 80% |
| order-service | 39 | 94.6% | 78.0% | 87.5% | **97.3%** | 75% | 75% |
| user-service | 51 | 96.5% | 72.9% | 93.2% | **97.9%** | 65% | 70% |
| product-service | 79 | 95.6% | 78.1% | 95.3% | **96.8%** | 65% | 70% |
| notification-service | 77 | 94.3% | 74.0% | 89.9% | **96.3%** | 65% | 70% |
| web | 198 | 89.1% | 81.1% | 87.1% | **91.0%** | 65% | 70% |

- Go reports statements only. The 116 payment tests include every row of the table-driven tests.
- For the NestJS services the limit applies to lines, statements and functions; branches must reach 60%. For the web app it applies to lines.
- Not counted: generated code, `main.ts`, and for the web app copied UI components and pages that only put components together.

### What the audit changed

Every package was above its target before the audit, so we did not add tests to raise a number. We read the lines that no test reached and closed three gaps in important logic:

| Gap | New test |
|---|---|
| Order: Product Service cannot be reached. [ADR-0015](../adr/0015-order-checkout.md) promises 503, a rejected order and no charge | `answers 503 without charging while Product Service is unreachable` |
| Web: no test saved the admin book form, so the conversion of the price from toman to rials was not checked | create, duplicate ISBN and edit |
| Web: `requireAdmin`, which protects the admin pages on the server | admin, customer, visitor, expired session |

What is still not covered is mostly code that runs only at start-up (Swagger page, log format) and rare races, such as two copies changing the same reservation at the same moment.

## Levels

```mermaid
flowchart TB
    load["Load: k6"] --- chaos["Chaos: 5 scripts"]
    chaos --- browser["Browser: 2 Playwright stories"]
    browser --- api["API end-to-end: 19 tests"]
    api --- integration["Integration: real databases and broker"]
    integration --- unit["Unit: most tests, no Docker"]
```

The lower a level, the more tests it has and the faster they are. A higher level costs more time but uses more of the real system.

| Level | What it proves | Real parts | Command | In CI |
|---|---|---|---|---|
| **Unit** | rules without a database: order states, price and card checks, payment simulator modes, message templates, token checks, web components | none | `pnpm --filter ./services/<name> test:unit`, `pnpm --filter @bookshop/web test` | `ci-<service>`, `ci-web` |
| **Integration** | SQL and Mongo queries, races for the last copy, idempotency, outbox, retry and dead-letter queue, gRPC deadlines, circuit breaker | PostgreSQL, MongoDB, Redis, RabbitMQ, Mailpit, started by Testcontainers | `pnpm --filter ./services/<name> test:int`; payment: `cd services/payment-service && ./coverage.sh` | `ci-<service>` |
| **API end-to-end** | register, order, email, cancel, refund; tokens, login limits and hidden paths at the gateway | the whole stack | `make e2e`, on Minikube `make k8s-e2e` | `pr` |
| **Browser** | buying a book after a declined card; paying a failed order again from its email | the whole stack and Chromium | `make e2e-web` | `pr` |
| **Chaos** | Payment stops: fast 503, stock returned, recovery. An unreadable message: dead-letter queue, the others go on | the whole stack | `./scripts/chaos/payment-outage.sh`, `./scripts/chaos/poison-notification.sh` | `pr` |
| **Load** | response times and errors under traffic | the whole stack | `make load-test s=browse-search` (or `checkout`, `spike`), on Minikube `make k8s-load-test`; results: [load testing report](load-testing.md) | `pr`: 20-second smoke test on kind |

`make test` runs all unit and integration tests with coverage. `make verify` checks that the stack itself is healthy and that no service can open another one's database.

Three more chaos scripts are run by hand: `payment-down-mode.sh`, `payment-flaky.sh` and `cpu-load.sh`. Their results are in the [communication report](communication-strategies.md) and the [monitoring runbook](../runbooks/monitoring.md).

## Why real databases in the integration tests

A fake database would accept things that the real one refuses. The most important rules of the shop live in the database: 50 orders race for 10 copies and exactly 10 may win, and one payment key may charge only once. These tests are only worth something against the real MongoDB and PostgreSQL. Testcontainers starts them in the same versions as Compose and removes them afterwards.

## Payment tests without Go

`make test` needs Go for the payment part. Without Go, run them in the Go image (from the repository root):

```bash
docker run --rm -v "$PWD/services/payment-service:/src" -w /src \
  -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
  golang:1.27.4 ./coverage.sh
```

## Known limits

- **A busy computer can fail the notification tests.** They use short time limits (0.8 s per email) to check retries quickly. During the audit, two runs failed while other test suites and programs used the processor; two runs with no other suite of ours passed. A single failure there is worth one run on a quiet computer before searching for a bug.
- **Coverage shows what was executed, not what was checked.** That is why we read the uncovered lines instead of only comparing percentages.
- The web app's server pages are tested in the browser stories, not in the coverage numbers.
