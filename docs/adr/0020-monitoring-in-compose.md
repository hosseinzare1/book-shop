# ADR-0020: Run monitoring once, in Docker Compose

- **Status:** Accepted
- **Date:** 2026-12-25
- **Phase:** 11

## Context

The plan built the same monitoring three times: kube-prometheus-stack on Minikube, Prometheus and Grafana in Compose, and Grafana Alloy with Grafana Cloud for the online server. It also listed six dashboards and ten alert rules.

The assignment asks for Prometheus and Grafana, alerts for failures and high resource usage, and a dashboard screenshot. CI/CD and monitoring together are 10% of the grade. Docker on the lead's laptop has about 8 GB of memory, and Minikube already takes 6 GB of it.

## Decision

- **One setup:** Prometheus, Grafana and Alertmanager in Docker Compose, started with the `monitoring` profile and configured from files in `deploy/monitoring/`. Alert emails go to Mailpit.
- **Two dashboards:** service health and resources (up or down, requests, errors, response time, CPU, memory); orders, payments and queues (orders and payments by result, breaker state, queue length, dead-letter queue).
- **Six alerts:** `ServiceDown`, `HighErrorRate`, `HighCPUUsage`, `HighMemoryUsage`, `CircuitBreakerOpen`, `DLQNotEmpty`.
- **CPU and memory come from the services' own `/metrics`**, not from an extra container that watches Docker. The four NestJS services already export them; payment-service needs the standard Go and process collectors added to its registry in Phase 11.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **All three setups** (the earlier plan) | Three installations to build, test and keep in step, for a small part of the grade. |
| **kube-prometheus-stack on Minikube only** | Shows pods and autoscaling in Grafana, but needs more memory next to the full shop, and daily development runs on Compose. |
| **Grafana Cloud only** | Needs another account, and nothing would work without the internet. |

## Consequences

- Grafana does not show Kubernetes. Scaling and self-healing are shown with `kubectl` in the demo video, and there is no alert for crashing pods.
- The online server is not monitored by default. The same profile can run there if the server has 8 GB of RAM; the pipeline's smoke test still checks each deploy.
- CPU and memory are measured for the application services only, not for the databases.
- The NetworkPolicies that let a `monitoring` namespace read metrics stay in the manifests. They are unused now and keep the upgrade path open.
- Monitoring on Kubernetes and Grafana Cloud are listed as future improvements in the report.
