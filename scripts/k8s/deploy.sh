#!/usr/bin/env bash
# Deploys BookShop to the cluster: data first, then migrations, services and the catalog seed.
# Usage: scripts/k8s/deploy.sh [minikube|ci]     (ci = a kind cluster)
# The images must exist in Docker (`make k8s-deploy` builds them). Each is tagged with its own
# ID, so a rebuilt image gives a new tag and Kubernetes rolls the pods.
set -euo pipefail
cd "$(dirname "$0")/../.."

overlay=${1:-minikube}
ns=bookshop
context=$(kubectl config current-context)
case "$overlay" in
  minikube) [[ "$context" == minikube ]] || { echo "kubectl points at '$context', not minikube" >&2; exit 1; } ;;
  ci) [[ "$context" == kind-* ]] || { echo "kubectl points at '$context', not a kind cluster" >&2; exit 1; } ;;
  *) echo "usage: $0 [minikube|ci]" >&2; exit 2 ;;
esac

apps=(user-service product-service order-service payment-service notification-service web)
images=("${apps[@]}" user-service-migrate order-service-migrate)
infra=(postgres:18.7-alpine mongo:9.0.8 redis:8.12.1-alpine rabbitmq:4.4.1-management-alpine axllent/mailpit:v1.34.1 kong:3.9.5)

./scripts/k8s/gen-secrets.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT # the rendered file holds the secrets
kubectl kustomize --load-restrictor LoadRestrictionsNone "deploy/k8s/overlays/$overlay" >"$work/all.yaml"

# Copies an image from this computer's Docker into the cluster, unless it is already there.
load() {
  if [[ "$overlay" == ci ]]; then
    kind load docker-image "$1" --name "${context#kind-}"
  elif ! docker exec minikube docker image inspect "$1" >/dev/null 2>&1; then
    echo "loading $1 into minikube"
    docker save "$1" | docker exec -i minikube docker load -q
  fi
}

for name in "${images[@]}"; do
  id=$(docker image inspect -f '{{.Id}}' "bookshop/$name:local" | cut -d: -f2 | cut -c1-12)
  docker tag "bookshop/$name:local" "bookshop/$name:$id"
  load "bookshop/$name:$id"
  sed -i.bak "s#image: bookshop/$name:local\$#image: bookshop/$name:$id#" "$work/all.yaml"
done
# Third-party images already downloaded for Compose do not need to be downloaded again.
for image in "${infra[@]}"; do
  if docker image inspect "$image" >/dev/null 2>&1; then load "$image"; fi
done

apply() { kubectl apply -f "$work/all.yaml" -l "$1"; }
wait_jobs() { kubectl -n "$ns" wait job -l "bookshop.dev/stage=$1" --for=condition=complete --timeout=10m; }

# A finished Job cannot be changed, so the old ones go first.
kubectl -n "$ns" delete job -l 'bookshop.dev/stage in (migrate,seed)' --ignore-not-found 2>/dev/null || true
apply '!bookshop.dev/stage' # namespace, config, secrets, services, routes, policies
apply 'bookshop.dev/stage=data'
for set in postgres mongo redis rabbitmq; do kubectl -n "$ns" rollout status "statefulset/$set" --timeout=10m; done
apply 'bookshop.dev/stage=migrate'
wait_jobs migrate
apply 'bookshop.dev/stage=app'
for app in "${apps[@]}" mailpit; do kubectl -n "$ns" rollout status "deployment/$app" --timeout=10m; done
apply 'bookshop.dev/stage=seed'
wait_jobs seed
kubectl -n "$ns" get pods
