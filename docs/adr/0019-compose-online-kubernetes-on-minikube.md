# ADR-0019: Run the public demo with Docker Compose on one server and show Kubernetes on Minikube

- **Status:** Accepted. The rented server is replaced by [ADR-0023](0023-public-demo-in-codespaces.md)
- **Date:** 2026-12-23
- **Phase:** 9

## Context

The plan was to deploy to a free-tier managed Kubernetes cluster, with the provider chosen in Phase 9b. The free offers we could use ask for a verified student account or a payment card. The lead is not a verified student and does not want to verify a card. The assignment still needs Kubernetes (Part 4) and a working pipeline (Part 5), and the public link was always optional in the brief.

## Decision

- **Kubernetes runs locally on Minikube.** Everything Part 4 asks for is built and demonstrated there: Kustomize manifests, Kong Ingress Controller, StatefulSets, NetworkPolicies, probes, HPA, PodDisruptionBudgets and self-healing. CI also deploys the same base to a throwaway kind cluster.
- **The public demo runs with Docker Compose on one small server** (target 2 vCPU, 4 GB RAM, 40 GB disk). Caddy in front of Kong provides HTTPS with Let's Encrypt. Only ports 80, 443 and SSH are open.
- **Images are built once, in GitHub Actions, and pulled from GHCR.** The server never builds. The main pipeline deploys over SSH, checks the site and goes back to the previous images when the check fails.
- **No `cloud` overlay.** The Kubernetes overlays are `minikube` and `ci`.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Free-tier managed Kubernetes** (Oracle Cloud Always Free, DigitalOcean with student credit) | Needs card or student verification, which the lead does not want. |
| **Paid managed Kubernetes** | A monthly cost for a course demo. |
| **k3s on the same small server** | Keeps Kubernetes online, but its control plane takes memory the services need on 4 GB, and one node cannot show failover. It is also one more system to operate. |
| **No public deployment** | Allowed by the brief, but a public link is what we wanted to show, and a real deploy step makes the pipeline convincing. |

## Consequences

- Online there is **one copy of each service**, no autoscaling, no failover, and each update means a short downtime while containers restart. These are weaknesses of the demo server, not of the design, and the report says so.
- Kubernetes scaling and resilience are shown on a laptop, in the demo video.
- The server is a single point of failure and holds the only copy of the data, so it needs backups.
- Two ways of running the system must stay in step: Compose and Kubernetes manifests. CI tests both.
- **Open question:** we have not confirmed that the assignment does not require Kubernetes in a public cloud. If it does, the base manifests are provider-neutral, so the upgrade path is a `cloud` overlay with a storage class, a load balancer and cert-manager, plus a provider account.
