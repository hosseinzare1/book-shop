# Sourced by run.sh and run-k8s.sh: which script, which settings, where the results go.
script=${1:?usage: $0 <browse-search|checkout|spike|smoke> [name]}
script=$(basename "$script" .js)
[[ -f tests/load/$script.js ]] || { echo "tests/load/$script.js does not exist" >&2; exit 2; }
out=results/$(date +%F)/${2:-$script}
mkdir -p "tests/load/$(dirname "$out")"

# Settings of the scripts, passed on when they are set. k6 writes the HTML report itself.
settings=(K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_PORT=-1 K6_WEB_DASHBOARD_PERIOD=2s "K6_WEB_DASHBOARD_EXPORT=/load/$out.html")
for name in RATE DURATION PEAK PAYMENT_MODE FAILURE_RATE PAYMENT_LATENCY_MS; do
  if [[ -n ${!name:-} ]]; then settings+=("$name=${!name}"); fi
done
docker_env=()
for setting in "${settings[@]}"; do docker_env+=(-e "$setting"); done

# k6 writes the data of setup() into the JSON file, and that contains login tokens. Keep the numbers only.
keep_numbers_only() {
  python3 -c '
import json, sys
path = sys.argv[1]
data = json.load(open(path))
json.dump({"metrics": data["metrics"]}, open(path, "w"), indent=1, sort_keys=True)' "tests/load/$out.json"
  if grep -lE 'eyJ[A-Za-z0-9_-]{8,}\.eyJ' "tests/load/$out".*; then echo "a result file contains a token: do not commit it" >&2; exit 1; fi
}
