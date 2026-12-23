#!/usr/bin/env bash
# Starts Minikube with what BookShop needs (`make k8s-up`). Safe to repeat.
#   MINIKUBE_MEMORY=8g MINIKUBE_CPUS=4 change the size.
set -euo pipefail
cd "$(dirname "$0")/../.."

memory=${MINIKUBE_MEMORY:-6g}
if [[ -n "$(docker compose ps -q 2>/dev/null)" ]]; then
  echo "The Compose stack is running. Both do not fit in Docker's memory: run 'make down' first (data is kept)." >&2
  exit 1
fi

# Calico enforces NetworkPolicies; the default network plugin ignores them.
minikube start --driver=docker --container-runtime=docker --cni=calico \
  --cpus="${MINIKUBE_CPUS:-4}" --memory="$memory"
minikube addons enable metrics-server
kubectl config use-context minikube >/dev/null
for ns in bookshop kong monitoring; do
  kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f -
done
./scripts/k8s/install-kong.sh
echo "Minikube is ready. Next: make k8s-deploy"
