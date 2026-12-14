# Deployment views

The same container images run in three places. Manifests are plain Kustomize (`deploy/k8s/base` + overlays `minikube`, `ci`, `cloud`); only the overlays differ. Built in Phases 7 (compose) and 9 (Kubernetes).

| | Docker Compose (local) | Minikube | Cloud (free tier) |
|---|---|---|---|
| Purpose | daily development, e2e tests, chaos demo | Kubernetes demo on a laptop | public demo link (primary target) |
| Entry point | Kong on `localhost:8000` | Kong Ingress Controller, `minikube tunnel` | Kong Ingress Controller + cloud load balancer, TLS from Let's Encrypt (cert-manager) |
| Databases | containers + named volumes | StatefulSets + PVCs | StatefulSets + PVCs (small nodes) |
| Email | Mailpit | Mailpit | free-tier SMTP provider (chosen in Phase 9b) |
| Monitoring | `monitoring` profile: Prometheus, Grafana, Alertmanager → Mailpit | kube-prometheus-stack | Grafana Alloy agent → Grafana Cloud |
| Scaling | one container each | HPA on product and order | HPA on product and order, PDBs |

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
        subgraph mon["namespace: monitoring"]
            prom["Prometheus · Grafana · Alertmanager<br/>(kube-prometheus-stack)"]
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
    prom -.->|scrape /metrics| app

    classDef ns fill:#f4f8fd,stroke:#438dd5
    class app,kongns,mon ns
```

NetworkPolicies allow database ports only from the backend services, so the gateway and web pods cannot reach any database.

## Cloud

<!-- diagram: deployment-cloud -->
```mermaid
flowchart TB
    user["Customer / admin<br/>(browser)"]
    gh["GitHub Actions<br/>build → GHCR → deploy"]
    ghcr[("GHCR<br/>multi-arch images")]
    gc["Grafana Cloud (free)<br/>metrics, dashboards, alerts"]
    smtp["SMTP provider (free tier)"]

    subgraph cloud["Managed Kubernetes (free tier, provider chosen in Phase 9b)"]
        lb["Cloud load balancer"]
        subgraph kongns["namespace: kong"]
            kic["Kong Ingress Controller<br/>TLS via cert-manager + Let's Encrypt"]
        end
        subgraph app["namespace: bookshop"]
            svcs["web · user · product · order<br/>payment · notification<br/>(Deployments, HPA, PDB)"]
            data[("postgres · mongo · redis · rabbitmq<br/>StatefulSets + PVCs")]
        end
        alloy["Grafana Alloy agent"]
    end

    user -->|"HTTPS (public demo link)"| lb --> kic --> svcs
    svcs --- data
    svcs -->|SMTP| smtp
    alloy -.->|scrape| svcs
    alloy -->|remote write| gc
    gh -->|push images| ghcr
    gh -->|"kubectl apply -k overlays/cloud,<br/>smoke test, rollback on failure"| kic
    ghcr -.->|pull| svcs
```

Free-tier nodes may be ARM, which is why every image is built for `amd64` and `arm64`. The cloud overlay keeps the same manifests and only changes replicas, resources, hostnames, TLS and the SMTP/monitoring endpoints. The managed-database upgrade path (one instance per service) is described in [ADR-0004](../adr/0004-database-per-service.md).
