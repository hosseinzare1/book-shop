# Phase 9a — Kubernetes: a manager for containers

> Keep the [Kubernetes runbook](../docs/runbooks/kubernetes.md) open for the commands. The online server is a separate note: [Phase 9b](phase-09b-online-server.md).

**Where we are:** the manifests pass their tests on a throwaway cluster in CI and on Minikube on a laptop. There, under 3 minutes of load (about 80,000 requests) the catalog service went from 2 copies to 4 and later back to 2, and a deleted pod was replaced within seconds.

## The idea

Docker Compose starts the containers you list, on one computer. Kubernetes is told the *wished state* ("two copies of Order Service must be running and healthy") and keeps working until reality matches it. If a copy dies, it starts another one.

## The words

| Word | Meaning | In BookShop |
|---|---|---|
| **Pod** | one running copy | one `order-service` container |
| **Deployment** | "keep N pods of this image", updates them one by one | every service and the website |
| **StatefulSet** | like a Deployment, for things with their own data | Postgres, MongoDB, Redis, RabbitMQ |
| **Service** | a stable name in front of changing pods | `http://order-service:4003` |
| **Ingress** | the door from outside, with routing rules | Kong |
| **Job** | runs once and ends | database migrations, the book seed |
| **ConfigMap / Secret** | settings / passwords, outside the image | |
| **Probe** | a regular question: are you alive? ready for visitors? | `/health/live`, `/health/ready` |
| **HPA** | adds and removes pods by CPU use | product and order services |
| **PodDisruptionBudget** | "during maintenance, keep at least one" | |
| **NetworkPolicy** | a firewall between pods | only order, user and payment may reach Postgres |

## Three things worth understanding

1. **Ready is not the same as running.** A pod gets visitors only when `/health/ready` says yes. That is why an update causes no visible downtime.
2. **Least access.** If someone broke into the website container, it still could not open a connection to any database. `make k8s-netpol` proves it.
3. **Why not two of everything?** The website refreshes login tokens inside one process. Two copies could refresh the same token at once and log a user out, so it has one copy. Choosing *not* to scale something is also a design decision.

## Exercises

After `make k8s-up` and `make k8s-deploy` (stop Compose first with `make down`):

1. `kubectl -n bookshop get pods -o wide`. Which services have two copies?
2. Delete one order-service pod and watch `get pods -w`. How long until the new one is ready?
3. Run `make k8s-hpa` and watch the number of product-service copies.
4. Run `make k8s-netpol`. Pick one "blocked" line and find the rule that causes it in `deploy/k8s/base/network-policies.yaml`.
5. `kubectl -n bookshop logs deploy/order-service --tail=20`.

## What to check when reviewing the PR

- Does any pod run as root, or without memory limits?
- Is any password inside a committed file?
- Which routes does the Ingress expose? Compare them with `deploy/compose/kong.yml`.

## How you would ask an AI to build this

> Write Kustomize manifests for our services: Deployments with probes, limits and non-root users, StatefulSets for the databases, migration Jobs, default-deny NetworkPolicies, HPA, PodDisruptionBudgets and Kong Ingress Controller routes matching our Compose gateway. Deploy to Minikube and prove it with the end-to-end tests and a network test.
