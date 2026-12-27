#!/usr/bin/env bash
# Runs one k6 script against BookShop on Minikube, from a pod inside the cluster (a port-forward
# would be the bottleneck). Usage and results as in run.sh; the name gets "minikube-" in front.
#   tests/load/run-k8s.sh checkout     (make k8s-load-test s=checkout)
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "$(kubectl config current-context)" == minikube ]] || { echo "kubectl does not point at minikube" >&2; exit 1; }
set -- "${1:-}" "minikube-${2:-$(basename "${1:-}" .js)}"
source tests/load/common.sh

image=grafana/k6:2.4.0
secrets=deploy/k8s/components/local-secrets/secrets/user-service.env
kube() { kubectl -n default "$@"; }
cleanup() { kube delete pod/k6 configmap/k6-scripts secret/k6-admin --ignore-not-found --wait=true >/dev/null; }
trap cleanup EXIT
cleanup

if ! docker exec minikube docker image inspect "$image" >/dev/null 2>&1; then
  docker image inspect "$image" >/dev/null 2>&1 || docker pull -q "$image"
  docker save "$image" | docker exec -i minikube docker load -q
fi
files=()
for file in tests/load/*.js; do files+=("--from-file=$file"); done
kube create configmap k6-scripts "${files[@]}" >/dev/null
grep -E '^ADMIN_(EMAIL|PASSWORD)=' "$secrets" | kube create secret generic k6-admin --from-env-file=/dev/stdin >/dev/null

env_yaml=""
for setting in "BASE_URL=http://kong-gateway-proxy.kong.svc.cluster.local:8088" "${settings[@]}"; do
  env_yaml+="        - { name: ${setting%%=*}, value: \"${setting#*=}\" }"$'\n'
done
# The pod waits after the test, so that the result files can be copied.
kube apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata: { name: k6 }
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  containers:
    - name: k6
      image: $image
      imagePullPolicy: Never
      command: [sh, -c, "mkdir -p /load/$(dirname "$out") && k6 run --quiet --summary-export=/load/$out.json /scripts/$script.js; echo \$? > /load/exit; sleep 600"]
      envFrom:
        - secretRef: { name: k6-admin }
      env:
$env_yaml
      volumeMounts:
        - { name: scripts, mountPath: /scripts }
        - { name: load, mountPath: /load }
  volumes:
    - { name: scripts, configMap: { name: k6-scripts } }
    - { name: load, emptyDir: {} }
YAML
kube wait pod/k6 --for=condition=Ready --timeout=60s >/dev/null
until code=$(kube exec k6 -- cat /load/exit 2>/dev/null); do sleep 2; done
kube logs k6 | tee "tests/load/$out.txt"
for type in html json; do kube exec k6 -- cat "/load/$out.$type" >"tests/load/$out.$type"; done
keep_numbers_only
echo "results: tests/load/$out.html"
exit "$code"
