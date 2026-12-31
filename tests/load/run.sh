#!/usr/bin/env bash
# Runs one k6 script against the running Compose stack, inside the Docker network.
# Usage: tests/load/run.sh <script> [name]     (make load-test s=<script>)
#   tests/load/run.sh checkout
#   RATE=10 DURATION=30 tests/load/run.sh browse-search my-experiment
# Results: tests/load/results/<date>/<name>.html (graphs), .json (numbers) and .txt (k6's own summary).
# Needs Python 3.
set -euo pipefail
cd "$(dirname "$0")/../.."
source tests/load/common.sh "$@"

code=0
docker compose run --rm -T --no-deps --user "$(id -u):$(id -g)" "${docker_env[@]}" k6 \
  run --quiet --summary-export="/load/$out.json" "/load/$script.js" >"tests/load/$out.txt" 2>&1 || code=$?
cat "tests/load/$out.txt"
keep_numbers_only
echo "results: tests/load/$out.html"
exit "$code" # 99: a threshold was crossed
