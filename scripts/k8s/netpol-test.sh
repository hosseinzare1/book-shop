#!/usr/bin/env bash
# Proves the NetworkPolicies: who can open a TCP connection to the databases and who cannot.
set -uo pipefail

pass=0 fail=0
ok() { printf '  PASS %s\n' "$1"; pass=$((pass + 1)); }
bad() { printf '  FAIL %s\n' "$1"; fail=$((fail + 1)); }

kubectl -n kong run netpol-test --image=postgres:18.7-alpine --restart=Never --command -- sleep 600 >/dev/null
trap 'kubectl -n kong delete pod netpol-test --wait=false >/dev/null' EXIT
kubectl -n kong wait pod/netpol-test --for=condition=Ready --timeout=120s >/dev/null || exit 1

from_test_pod() { kubectl -n kong exec netpol-test -- nc -z -w 3 "$1" "$2"; }
from_node_app() { # deployment host port
  kubectl -n bookshop exec "deploy/$1" -- node -e "
    const s = require('node:net').connect({ host: '$2', port: $3, timeout: 3000 });
    s.on('connect', () => process.exit(0)); s.on('timeout', () => process.exit(1)); s.on('error', () => process.exit(1));"
}
from_kong() { kubectl -n kong exec deploy/kong-gateway -c proxy -- timeout 3 bash -c "</dev/tcp/$1/$2"; }

open() { local d=$1; shift; if "$@" >/dev/null 2>&1; then ok "$d: connects"; else bad "$d: should connect"; fi; }
blocked() { local d=$1; shift; if "$@" >/dev/null 2>&1; then bad "$d: should be blocked"; else ok "$d: blocked"; fi; }

pg=postgres.bookshop.svc.cluster.local mongo=mongo.bookshop.svc.cluster.local
# The controls show that a "blocked" result is the policy, not a broken test.
open "test pod in kong -> user-service:4001 (the gateway may)" from_test_pod user-service.bookshop.svc.cluster.local 4001
blocked "test pod in kong -> postgres:5432" from_test_pod $pg 5432
blocked "test pod in kong -> mongo:27017" from_test_pod $mongo 27017
blocked "test pod in kong -> redis:6379" from_test_pod redis.bookshop.svc.cluster.local 6379
blocked "test pod in kong -> rabbitmq:5672" from_test_pod rabbitmq.bookshop.svc.cluster.local 5672
blocked "Kong gateway -> postgres:5432" from_kong $pg 5432
blocked "web -> postgres:5432" from_node_app web $pg 5432
blocked "web -> mongo:27017" from_node_app web $mongo 27017
open "order-service -> postgres:5432" from_node_app order-service $pg 5432
blocked "order-service -> mongo:27017" from_node_app order-service $mongo 27017
open "product-service -> mongo:27017" from_node_app product-service $mongo 27017
blocked "product-service -> postgres:5432" from_node_app product-service $pg 5432

echo "$pass passed, $fail failed"
[[ $fail -eq 0 ]]
