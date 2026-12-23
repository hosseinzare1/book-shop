#!/usr/bin/env bash
# Runs ON THE SERVER, in the app folder. Deploys one image tag and goes back to the previous
# one if the site does not work.
#   scripts/server/deploy.sh sha-1a2b3c4
# Expects releases/<tag>.tar.gz (compose files and scripts of that commit), .env and .secrets/.
set -euo pipefail

compose() { docker compose -f docker-compose.yml -f deploy/server/compose.yml --env-file .env "$@"; }

apply() { # tag
  tar -xzf "releases/$1.tar.gz"
  export IMAGE_TAG=$1
  local site
  site=$(sed -n 's/^SITE_ADDRESS=//p' .env)
  compose pull --quiet &&
    compose up -d --wait --wait-timeout 600 --remove-orphans &&
    # Their configuration files changed in place, which Compose does not notice.
    compose up -d --wait --no-deps --force-recreate kong caddy &&
    compose run --rm -T product-seed &&
    scripts/server/smoke.sh "https://$site"
}

main() {
  cd "$(dirname "$0")/../.."
  local tag=${1:?usage: $0 <image tag>} previous
  [[ -f "releases/$tag.tar.gz" ]] || { echo "releases/$tag.tar.gz is missing" >&2; exit 1; }
  [[ -f .env && -f .secrets/jwt/private.pem ]] || { echo "run scripts/server/init-env.sh first" >&2; exit 1; }
  if grep -nE '^[A-Z_]+=(local-|change-me)' .env; then
    echo "refusing to deploy with the example passwords above" >&2
    exit 1
  fi
  previous=$(cat .current-tag 2>/dev/null || true)

  if apply "$tag"; then
    echo "$tag" >.current-tag
    # Keep the last five releases; drop images nothing has used for a week.
    ls -t releases/*.tar.gz | tail -n +6 | xargs rm -f
    docker image prune -af --filter until=168h >/dev/null
    echo "deployed $tag"
    return 0
  fi

  echo "DEPLOY OF $tag FAILED" >&2
  compose ps -a >&2 || true
  compose logs --tail=50 >&2 || true
  if [[ -n $previous && $previous != "$tag" ]]; then
    echo "rolling back to $previous" >&2
    apply "$previous" && echo "rolled back to $previous" >&2
  fi
  exit 1
}

main "$@"
