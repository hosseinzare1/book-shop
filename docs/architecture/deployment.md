# Deployment views

The same container images run in three places ([ADR-0019](../adr/0019-compose-online-kubernetes-on-minikube.md)). Kubernetes manifests are plain Kustomize (`deploy/k8s/base` + overlays `minikube`, `ci`). The online demo server runs Docker Compose with a small override. Built in Phases 7 (compose) and 9.

The public demo runs the local Compose stack in a **GitHub Codespace** that is switched on for presentations: GitHub's HTTPS address → Kong on port 8000 ([ADR-0023](../adr/0023-public-demo-in-codespaces.md), [runbook](../runbooks/codespaces.md)). The online server below is rehearsed but not rented.

| | Docker Compose (local) | Minikube | Online demo server |
|---|---|---|---|
| Purpose | daily development, e2e tests, chaos demo | Kubernetes demo on a laptop | public demo link |
| Entry point | Kong on `localhost:8000` | Kong Ingress Controller, `minikube tunnel` | Caddy (HTTPS, Let's Encrypt) → Kong |
| Databases | containers + named volumes | StatefulSets + PVCs | containers + named volumes, backups |
| Email | Mailpit | Mailpit | free-tier SMTP provider |
| Monitoring | `monitoring` profile: Prometheus, Grafana, Alertmanager → Mailpit | none, shown with `kubectl` ([ADR-0020](../adr/0020-monitoring-in-compose.md)) | none by default; the `monitoring` profile needs 8 GB RAM |
| Scaling | one container each | HPA on product and order, PDBs | one container each |

## Minikube

<!-- diagram: deployment-minikube -->
```mermaid
flowchart TB
    dev["Developer laptop<br/>(browser, kubectl)"]

    subgraph mk["Minikube cluster (single node, 16 GB laptop)"]
        subgraph kongns["namespace: kong"]
            kic["Kong Ingress Controller<br/>(Helm chart)"]
        end
        subgraph app["namespace: bookshop"]
            web["web<br/>Deployment ×1"]
            user["user-service<br/>Deployment ×1"]
            product["product-service<br/>Deployment ×1–3 (HPA)"]
            order["order-service<br/>Deployment ×1–3 (HPA)"]
            payment["payment-service<br/>Deployment ×1"]
            notification["notification-service<br/>Deployment ×1"]
            pg[("postgres<br/>StatefulSet + PVC<br/>user_db · order_db · payment_db")]
            mongo[("mongo<br/>StatefulSet + PVC<br/>product_db · notification_db")]
            redis[("redis<br/>Deployment")]
            mq{{"rabbitmq<br/>StatefulSet + PVC"}}
            mail["mailpit"]
        end
    end

    dev -->|"minikube tunnel → http://bookshop.local"| kic
    kic --> web & user & product & order & payment & notification
    order -->|gRPC| product & payment
    order & user -->|AMQP| mq
    mq --> notification
    user & order & payment --- pg
    product & notification --- mongo
    product --- redis
    notification --> mail

    classDef ns fill:#f4f8fd,stroke:#438dd5
    class app,kongns ns
```

NetworkPolicies allow database ports only from the backend services, so the gateway and web pods cannot reach any database.

## Online demo server

<!-- diagram: deployment-server -->
```mermaid
flowchart TB
    user["Customer / admin<br/>(browser)"]
    gh["GitHub Actions<br/>build → GHCR → deploy"]
    ghcr[("GHCR<br/>multi-arch images")]
    smtp["SMTP provider (free tier)"]

    subgraph server["One small server, Docker Compose"]
        caddy["Caddy<br/>ports 80 / 443, Let's Encrypt"]
        kong["Kong (DB-less)"]
        svcs["web · user · product · order<br/>payment · notification"]
        data[("postgres · mongo · redis · rabbitmq<br/>named volumes")]
    end

    user -->|"HTTPS"| caddy --> kong --> svcs
    svcs --- data
    svcs -->|SMTP| smtp
    gh -->|push images| ghcr
    gh -->|"over SSH: pull, restart,<br/>smoke test, rollback"| server
    ghcr -.->|pull| server
```

Only Caddy publishes ports to the internet. There is one copy of each service, so an update means a short downtime, and there is no failover or autoscaling. Those are shown on Minikube. The managed-database upgrade path (one instance per service) is described in [ADR-0004](../adr/0004-database-per-service.md).
