#!/usr/bin/env bash
# Chaos test 3: many requests to product-service at once, inside the Docker network (past Kong's limits).
# Expected: its CPU goes above 80% of a core; with monitoring on, HighCPUUsage fires after 1 to 2 minutes.
# Usage: ./scripts/chaos/cpu-load.sh   (local stack running)   LOAD_SECONDS=120 CONCURRENCY=40 change the load.
set -euo pipefail
cd "$(dirname "$0")/../.."

echo "Loading product-service for ${LOAD_SECONDS:-120} s ..."
docker compose run --rm -T --no-deps -e SECONDS_TO_RUN="${LOAD_SECONDS:-120}" -e CONCURRENCY="${CONCURRENCY:-40}" e2e node -e '
  const end = Date.now() + process.env.SECONDS_TO_RUN * 1000;
  let answers = 0, errors = 0;
  const customer = async () => {
    while (Date.now() < end) {
      try { const r = await fetch("http://product-service:4002/books?limit=50"); await r.arrayBuffer(); r.ok ? answers++ : errors++; }
      catch { errors++; }
    }
  };
  Promise.all(Array.from({ length: Number(process.env.CONCURRENCY) }, customer)).then(() => console.log({ answers, errors }));'
