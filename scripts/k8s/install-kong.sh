#!/usr/bin/env bash
# Installs or updates the Kong Ingress Controller in the current cluster (Minikube or kind).
# A kind cluster has no load balancer: run it with KONG_PROXY_TYPE=NodePort.
set -euo pipefail
cd "$(dirname "$0")/../.."

CHART_VERSION=0.25.0
helm upgrade --install kong ingress --repo https://charts.konghq.com --version "$CHART_VERSION" \
  --namespace kong --create-namespace -f deploy/k8s/kong/values.yaml --set "gateway.proxy.type=${KONG_PROXY_TYPE:-LoadBalancer}" --wait --timeout 10m
kubectl apply -f deploy/k8s/kong/kong-internal.yaml
