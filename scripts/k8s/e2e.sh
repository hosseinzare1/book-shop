#!/usr/bin/env bash
# The end-to-end tests of Compose (tests/e2e) against the cluster, through the Kong ingress.
# Ports are forwarded to this computer while the tests run. Needs Node.js 26.
set -euo pipefail
cd "$(dirname "$0")/../.."

secrets=deploy/k8s/components/local-secrets/secrets/user-service.env
[[ -f $secrets ]] || { echo "no $secrets: run 'make k8s-deploy' first" >&2; exit 1; }

pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT
forward() { # namespace service local:remote
  kubectl -n "$1" port-forward "service/$2" "$3" >/dev/null &
  pids+=($!)
}
forward kong kong-gateway-proxy 18000:8088
forward kong kong-internal 18010:8010
forward bookshop mailpit 18025:8025
for port in 18000 18025; do
  for _ in $(seq 1 50); do
    curl -s -o /dev/null "http://127.0.0.1:$port" && break
    sleep 0.2
  done
done

# Each copy of User Service counts the logins per email on its own.
USER_SERVICE_COPIES=$(kubectl -n bookshop get deployment user-service -o jsonpath='{.spec.replicas}') \
  GATEWAY_URL=http://127.0.0.1:18000 INTERNAL_GATEWAY_URL=http://127.0.0.1:18010 MAILPIT_URL=http://127.0.0.1:18025 \
  ADMIN_EMAIL=$(sed -n 's/^ADMIN_EMAIL=//p' "$secrets") ADMIN_PASSWORD=$(sed -n 's/^ADMIN_PASSWORD=//p' "$secrets") \
  node --test --test-concurrency=1 tests/e2e/checkout.test.ts tests/e2e/gateway.test.ts
