# BookShop on Kubernetes (Minikube)

The manifests are plain Kustomize in `deploy/k8s/`. They run on Minikube for the demo and on a throwaway kind cluster in CI ([ADR-0019](../adr/0019-compose-online-kubernetes-on-minikube.md)).

```text
deploy/k8s/
├── base/          one folder per service, data/ (StatefulSets), jobs/ (migrations, seed),
│                  gateway/ (Ingress, Kong plugins), network-policies.yaml
├── components/    local-secrets (random, gitignored), mailpit (fake inbox)
├── overlays/      minikube: 2 copies and autoscaling · ci: 1 copy
└── kong/          Helm values of the Kong Ingress Controller, internal port, its NetworkPolicy
```

## You need

Docker Desktop with about 8 GB of memory and 15 GB of free disk, `kubectl`, `minikube`, `helm`, Node.js 26 ([setup](setup.md)). The Compose stack must be stopped: both do not fit in memory.

## Start

```bash
make down       # stop Compose; its data is kept
make k8s-up     # Minikube (4 CPUs, 6 GB, Calico, metrics-server) and the Kong Ingress Controller
make k8s-deploy # build the images, load them, deploy, migrate, seed the catalog
```

The first run downloads Kubernetes and takes a while. `make k8s-deploy` can be repeated: a changed image gets a new tag and its pods are replaced one by one.

`MINIKUBE_MEMORY=8g make k8s-up` changes the size (only when the cluster is created).

## Open the shop

In a second terminal, keep this running:

```bash
minikube tunnel
```

Then open <http://localhost:8088>. The admin is `admin@bookshop.local`; the password is in `deploy/k8s/components/local-secrets/secrets/user-service.env`. Use `localhost`, not another name: the login cookies are `Secure`, and browsers accept those over plain HTTP only on `localhost`.

Emails: `kubectl -n bookshop port-forward service/mailpit 8025:8025`, then <http://localhost:8025>.

## Check and demonstrate

| Command | What it shows |
|---|---|
| `make k8s-e2e` | the end-to-end tests of Compose, through the Kong ingress |
| `make k8s-netpol` | who can reach the databases: not Kong, not the website, each service only its own |
| `make k8s-hpa` | load on the catalog: the autoscaler adds copies of product-service and removes them again |
| `make k8s-load-test s=checkout` | a k6 load test from inside the cluster (also `browse-search`, `spike`); results in `tests/load/results/` |
| `kubectl -n bookshop get pods,hpa,pdb` | the current state |
| `kubectl -n bookshop delete pod -l app=order-service --wait=false` then `get pods -w` | self-healing: new pods replace the deleted ones |
| `kubectl top pods -n bookshop` | CPU and memory per pod |

## How it is put together

- **One entry point.** Kong Ingress Controller reads `Ingress` and `KongPlugin` objects. The routes and plugins are the same as in Compose (`deploy/compose/kong.yml`); the small Lua functions exist in both files and must change together.
- **Internal port 8010.** Only the web app may use it (NetworkPolicy `kong-gateway`). There Kong believes `X-Forwarded-For` ([ADR-0018](../adr/0018-gateway-in-compose.md)).
- **Network policies.** Incoming traffic is denied by default. Each database names the services that may connect. Outgoing traffic is not restricted.
- **Start order.** `deploy.sh` applies data stores first, then migration jobs, then services, then the seed job.
- **Copies.** Two of each service, so one can die. The website has one: its token refresh is shared inside one process ([ADR-0016](../adr/0016-web-foundation-and-bff.md)). Kong has one, because it counts login limits in memory.
- **Autoscaling.** product-service and order-service, 2 to 4 copies, at 70% of the requested CPU.
- **Login limit per email.** Each User Service copy counts on its own, so two copies allow about twice as many tries. Kong's limit of 20 logins per minute and address still applies.
- **Secrets** are random, generated once by `scripts/k8s/gen-secrets.sh` and gitignored. Deleting them requires a new cluster, because the database volumes keep the old passwords.
- **One Postgres, one MongoDB, one Redis, one RabbitMQ**, each a single replica with a volume. Losing that pod means a short outage, not data loss.

## Stop or remove

```bash
make k8s-down     # stop; data is kept
minikube delete   # remove the cluster and its data
```

## Problems

| Symptom | Look at |
|---|---|
| Pod stays `Pending` | `kubectl -n bookshop describe pod <name>`: usually not enough memory |
| `ImagePullBackOff` on a `bookshop/...` image | the image was not loaded: run `make k8s-deploy` again |
| Jobs do not complete | `kubectl -n bookshop logs job/<name>` |
| A service is not ready | `kubectl -n bookshop logs deploy/<name>`; a config error lists every bad variable |
| 404 on every API path | `kubectl -n kong logs deploy/kong-controller`: a rejected plugin or route |
| Pods wait in `ContainerCreating` for many minutes | images are downloaded one at a time, so one stuck download blocks the rest: `kubectl get events -A`, then `docker exec minikube systemctl restart kubelet` |
| Services restart for a few minutes after the computer or Docker restarts | they wait for RabbitMQ and recover on their own |
| `minikube start` hangs on a download | stop it and run `make k8s-up` again; finished downloads are cached |
