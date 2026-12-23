#!/usr/bin/env bash
# Puts load on the catalog and shows the autoscaler adding copies of product-service, then
# removing them. Minikube only (needs metrics-server). Ctrl-C stops the load.
#   LOAD_SECONDS=180 CONCURRENCY=60 change the load.
set -euo pipefail

seconds=${LOAD_SECONDS:-180}
concurrency=${CONCURRENCY:-60}
url=http://kong-gateway-proxy.kong.svc.cluster.local:8088/api/books?limit=50

show() { date '+%H:%M:%S'; kubectl -n bookshop get hpa product-service --no-headers; }
cleanup() { kubectl -n default delete pod hpa-load --ignore-not-found --wait=false >/dev/null; }
trap cleanup EXIT
image=$(kubectl -n bookshop get deployment web -o jsonpath='{.spec.template.spec.containers[0].image}')

echo "before:"; show
kubectl -n default run hpa-load --image="$image" --restart=Never --image-pull-policy=Never \
  --overrides='{"spec":{"automountServiceAccountToken":false}}' --command -- node -e "
    const end = Date.now() + $seconds * 1000;
    let done = 0;
    const one = async () => { while (Date.now() < end) { await fetch('$url').then((r) => r.arrayBuffer()).catch(() => {}); done++; } };
    Promise.all(Array.from({ length: $concurrency }, one)).then(() => console.log('requests sent:', done));" >/dev/null

echo "load for $seconds s (name, target, CPU, min, max, copies):"
for ((t = 0; t < seconds; t += 20)); do sleep 20; show; done
kubectl -n default logs -f pod/hpa-load 2>/dev/null || true
echo "load stopped. The autoscaler waits 2 minutes before it removes copies:"
for ((t = 0; t < 240; t += 30)); do sleep 30; show; done
