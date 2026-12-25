# Monitoring

Prometheus collects numbers from the services every 5 seconds, Grafana draws them, and Alertmanager sends an email when something is wrong. It runs in Docker Compose only ([ADR-0020](../adr/0020-monitoring-in-compose.md)).

```mermaid
flowchart LR
    svc["5 services<br/>/metrics"] --> prom[Prometheus<br/>alerts.yml]
    kong["Kong<br/>:8100/metrics"] --> prom
    mq["RabbitMQ<br/>/metrics/detailed"] --> prom
    prom --> graf[Grafana<br/>2 dashboards]
    prom -->|alert fires| am[Alertmanager] -->|email| mail[Mailpit]
```

## Start and stop

```bash
make up           # the shop itself, if it does not run yet
make monitoring   # adds Prometheus, Alertmanager and Grafana (up to 960 MB of memory)
make monitoring-off
```

Docker needs 8 GB of memory. Stop Minikube first (`make k8s-down`).

| What | Address | Login |
|---|---|---|
| Grafana: dashboards | <http://localhost:3001> | `admin` / `local-grafana-pw` (`GRAFANA_ADMIN_*` in `.env`) |
| Prometheus: alerts and queries | <http://localhost:9090/alerts> | – |
| Alertmanager: sent alerts, silences | <http://localhost:9093> | – |
| Mailpit: the alert emails | <http://localhost:8025> | – |

If a port is taken, set `GRAFANA_PORT`, `PROMETHEUS_PORT` or `ALERTMANAGER_PORT` in `.env`.

## Dashboards

**Service health and resources** opens first. It shows who is up, the alerts that fire, requests per second, errors, response time (p95: 95 of 100 requests are faster), CPU and memory. Dashed lines are the alert limits.

**Orders, payments and queues** shows how orders and payments end, the circuit breakers and the RabbitMQ queues.

A line that stops means that nothing was measured: no requests in that minute, or the service was down.

![Service health during a payment outage](../reports/assets/monitoring/service-health.png)

![Orders, payments and queues during the same outage](../reports/assets/monitoring/orders-payments-queues.png)

## Alerts: what they mean and what to do

| Alert | Fires when | Look at | Usual fix |
|---|---|---|---|
| `ServiceDown` | Prometheus could not reach a service, Kong or RabbitMQ for 30 s | `make ps`, then `make logs s=payment-service` | `docker compose up -d <service>`. If it stops again, the last log lines say why |
| `HighErrorRate` | more than 5% of a service's requests end with a technical error for 1 minute | the log of that service, filtered by `"level":"error"`; is a service it calls down? | repair the cause. Declined cards and missing books do not count as errors |
| `HighCPUUsage` | a service uses more than 80% of one CPU core for 1 minute | requests per second: is there more traffic? | wait for the peak to end, or run more copies (Kubernetes does this by itself) |
| `HighMemoryUsage` | a service uses more than 85% of its memory limit for 1 minute | the memory panel: a jump, or a slow climb for hours? | a slow climb is a leak: restart the service and look for it. Otherwise raise `mem_limit` |
| `CircuitBreakerOpen` | a service stopped calling another one after 5 failures in a row | the breaker panel shows which one | repair the called service. The breaker tries again by itself after 10 to 15 s |
| `DLQNotEmpty` | `notification.dlq` has a message | RabbitMQ UI → *Queues* → `notification.dlq` → *Get messages* (*Nack, requeue true* leaves it there) | see below |

One problem often fires several alerts. When Payment stops, `ServiceDown` names the cause; `CircuitBreakerOpen` and `HighErrorRate` on order-service are its effects.

Each alert sends one email when it starts, one when it ends, and a reminder every 4 hours.

**Empty the dead-letter queue.** First [resend the failed notifications](../../services/notification-service/README.md). Resending does not remove the old copy. Then delete the messages in the RabbitMQ UI (*Purge messages*). This cannot be undone.

The limits are in [`alerts.yml`](../../deploy/monitoring/alerts.yml).

## Fire the alerts on purpose

```bash
WITH_ALERTS=1 ./scripts/chaos/payment-outage.sh   # ServiceDown + CircuitBreakerOpen, checks the emails (about 90 s)
./scripts/chaos/cpu-load.sh                       # HighCPUUsage after 1 to 2 minutes
./scripts/chaos/poison-notification.sh            # DLQNotEmpty; adds one message to the dead-letter queue
```

`HighErrorRate` usually fires during the payment outage too. `HighMemoryUsage` was only tested with invented numbers (`make lint-monitoring`).

![Alert emails in Mailpit](../reports/assets/monitoring/alert-emails.png)

During the CPU test, product-service also opens its circuit breaker to Redis: it is so busy that Redis answers seem to take longer than 100 ms. It then reads from MongoDB, and customers still get their answers.

![product-service above the CPU limit](../reports/assets/monitoring/high-cpu.png)

## Change something

All files are in `deploy/monitoring/`.

| To change | Edit | Then |
|---|---|---|
| an alert | `alerts.yml` and its test in `alerts_test.yml` | `make lint-monitoring`, `docker compose restart prometheus` |
| what Prometheus reads | `prometheus.yml` | the same |
| where emails go | `alertmanager.yml` | `docker compose restart alertmanager` |
| a dashboard | `dashboards/*.json`. Grafana cannot save it: use *Export* and copy the JSON into the file | Grafana loads it after a few seconds |

If you change a service's `mem_limit` in `docker-compose.yml`, change the memory rule in `alerts.yml` too.

## Good to know

- RabbitMQ's normal `/metrics` only has totals over all queues. Prometheus reads `/metrics/detailed`, which has one number per queue.
- CPU and memory are measured for the five services, not for the databases (ADR-0020).
- Prometheus keeps 7 days of data in its own volume. Grafana keeps nothing: everything comes from the files.
- The online server has no Mailpit. To use the profile there, put a real email provider in `alertmanager.yml` first.

## Problems

| What you see | What to do |
|---|---|
| Grafana shows *No data* everywhere | Open <http://localhost:9090/targets>. If all targets are down, run `make up`. |
| Grafana refuses the password | It reads `GRAFANA_ADMIN_PASSWORD` at the start. Run `make monitoring` after changing `.env`. |
| `DLQNotEmpty` fires right after the start | Old messages from earlier chaos tests. See *Empty the dead-letter queue*. |
| An alert fires but no email comes | `docker compose logs alertmanager`. Is Mailpit running? |
