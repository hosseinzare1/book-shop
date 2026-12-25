# Phase 11 — Seeing problems before customers call

> Keep the [monitoring runbook](../docs/runbooks/monitoring.md) open: it has the addresses, pictures and commands.

## The problem

Five services, a gateway and a message broker run at once. If Payment stops at night, who notices? Without monitoring, the first customer who cannot pay.

## Three programs, three jobs

- **Prometheus** asks every service every 5 seconds: "how are you?" It stores the answers and compares them with our rules.
- **Grafana** draws the stored numbers.
- **Alertmanager** sends an email when a rule is broken. Our emails go to Mailpit, the fake inbox.

The services do not know Prometheus. Each one only publishes a page called `/metrics` with lines like this:

```text
payments_total{service="payment-service",status="declined"} 3
```

A name, some labels, a number. The number only grows. Prometheus calculates "per second" from the difference between two readings.

## What to measure: the RED method

For every service, ask three questions:

| Letter | Question | Our panel |
|---|---|---|
| **R**ate | How many requests per second? | Requests per second |
| **E**rrors | How many of them fail? | Errors |
| **D**uration | How long do they take? | Response time (p95) |

We add CPU and memory, because a service that runs out of them will fail soon.

**p95** means: 95 of 100 requests were faster than this. We do not use the average, because one very slow customer disappears in it.

## A good alert

An alert should mean "a person must do something". That is why:

- a declined card is not an error. The system works; the card does not.
- most alerts wait 30 seconds or a minute. One slow moment is not a problem.
- every alert has a row in the runbook that says what to do.

## See it working

```bash
make up
make monitoring
WITH_ALERTS=1 ./scripts/chaos/payment-outage.sh
```

While the script runs, open Grafana at <http://localhost:3001>. Payment turns red, the breaker turns from *Closed* to *Open*, and two emails arrive in Mailpit at <http://localhost:8025>. Then Payment comes back and everything turns green.

## A bug that the chaos test found

The payment outage test failed once in GitHub's CI: Payment was healthy again, but orders still failed. A second run passed, so it was tempting to ignore it.

The cause was real. When Payment stopped, Order Service was still calling its **old address**. Nobody answered there, and Order Service waited for more than a minute before it asked for the new address. It is like calling a disconnected phone and never hanging up. Now it hangs up and looks up the number again before its first new attempt.

The lesson: a test that fails *sometimes* is often telling the truth.

## What to check when reviewing the PR

- Stop another service with `docker compose stop user-service`. Does `ServiceDown` name it after about 30 seconds? Start it again with `docker compose start user-service`.
- Does every alert in `deploy/monitoring/alerts.yml` have a row in the runbook?
- Why do we alert on 85% of the memory and not on 100%? (At 100% Docker has already killed the container.)
- Why is there no monitoring on Kubernetes? ([ADR-0020](../docs/adr/0020-monitoring-in-compose.md))

## How you would ask an AI to build this

> Add monitoring to my Docker Compose project as a separate profile: Prometheus, Grafana and Alertmanager, configured only from files. My services already have `/metrics`. Make one dashboard with rate, errors, duration, CPU and memory per service, and one for my business numbers. Add at most six alerts, each with a runbook row that says what to do. Then stop a service on purpose and show me the alert email and a screenshot. An alert that never fired in a test does not count as done.
