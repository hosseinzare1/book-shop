#!/usr/bin/env bash
# The three experiments of docs/reports/load-testing.md. Each setup runs RUNS times (3), in turns,
# so that a slow moment of the computer does not hit only one of them.
#   tests/load/experiments.sh cache         Compose: Redis running / stopped              (about 9 min)
#   tests/load/experiments.sh breaker       Compose: payments normal / 50% / 90% failing  (about 18 min)
#   tests/load/experiments.sh autoscaling   Minikube: one copy / autoscaler, 2 to 4       (about 26 min)
# Close other programs first and leave the computer alone. LABEL=after- puts a word in front of the names.
set -euo pipefail
cd "$(dirname "$0")/../.."
runs=${RUNS:-3}
label=${LABEL:-}

# A crossed threshold (exit code 99) is a result, not a reason to stop.
measure() { # measure <run.sh|run-k8s.sh> <script> <name>
  echo "== $3 ($(date +%H:%M:%S))"
  tests/load/"$1" "$2" "$label$3" | grep -E '✓|✗|dropped|results:|test orders' || [[ ${PIPESTATUS[0]} == 99 ]]
}

case "${1:-}" in
  cache)
    export RATE=${RATE:-1000} # more than product-service can answer without the cache
    trap 'docker compose start redis' EXIT
    for n in $(seq "$runs"); do
      docker compose start redis; sleep 12 # product-service tries Redis again after 10 s
      measure run.sh browse-search "cache-on-$RATE-$n"
      docker compose stop redis
      measure run.sh browse-search "cache-off-$RATE-$n"
    done
    ;;
  breaker)
    # 300 ms per payment. Payment holds one of its 8 database connections meanwhile, so a longer
    # time or more orders would measure the connections, not the breaker.
    export RATE=${RATE:-5} PAYMENT_LATENCY_MS=300
    for n in $(seq "$runs"); do
      PAYMENT_MODE=normal measure run.sh checkout "payment-normal-$n"
      PAYMENT_MODE=flaky FAILURE_RATE=0.5 measure run.sh checkout "payment-flaky50-$n"
      PAYMENT_MODE=flaky FAILURE_RATE=0.9 measure run.sh checkout "payment-flaky90-$n"
    done
    ;;
  autoscaling)
    export RATE=${RATE:-600} DURATION=${DURATION:-180} # too much for one copy, easy for four
    limits() { kubectl -n bookshop patch hpa product-service -p "{\"spec\":{\"minReplicas\":$1,\"maxReplicas\":$2}}" >/dev/null; }
    copies() { kubectl -n bookshop get deployment product-service -o jsonpath='{.status.readyReplicas}'; }
    wait_for() { until [[ "$(copies)" == "$1" ]]; do sleep 2; done; sleep 10; }
    watcher=
    trap 'limits 2 4; [[ -z $watcher ]] || kill "$watcher" 2>/dev/null || true' EXIT
    run() { # run <name>: writes down the number of ready copies every 5 s next to the results
      local log
      log=tests/load/results/$(date +%F)/minikube-$label$1-copies.txt
      mkdir -p "$(dirname "$log")"
      (while true; do echo "$(date +%H:%M:%S) $(copies)"; sleep 5; done >"$log") & watcher=$!
      measure run-k8s.sh browse-search "$1"
      kill "$watcher"; watcher=
    }
    for n in $(seq "$runs"); do
      limits 1 1; wait_for 1
      run "copies-one-$n"
      limits 2 4; wait_for 2
      run "copies-auto-$n"
    done
    ;;
  *) echo "usage: $0 cache|breaker|autoscaling" >&2; exit 2 ;;
esac
