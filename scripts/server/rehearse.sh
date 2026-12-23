#!/usr/bin/env bash
# The server setup on this computer: the same Compose files and Caddy, HTTPS with a local
# certificate, the images built here, and the end-to-end tests through https://bookshop.test.
# Its own Compose project (bookshop-server) with its own volumes; your dev data is not touched.
#   scripts/server/rehearse.sh            build, start, smoke test, end-to-end tests
#   scripts/server/rehearse.sh down       remove the rehearsal, including its volumes
set -euo pipefail
cd "$(dirname "$0")/../.."

env_file=deploy/server/.env.rehearsal
compose() {
  docker compose -p bookshop-server --env-file "$env_file" \
    -f docker-compose.yml -f deploy/server/compose.yml -f deploy/server/rehearsal.yml "$@"
}

if [[ ${1:-} == down ]]; then
  compose --profile "*" down -v
  rm -f "$env_file"
  exit 0
fi

if [[ ! -f $env_file ]]; then
  ./scripts/server/init-env.sh bookshop.test "$env_file"
  sed -i.bak -e 's#^IMAGE_PREFIX=.*#IMAGE_PREFIX=bookshop#' -e 's#^SMTP_HOST=.*#SMTP_HOST=mailpit#' \
    -e 's#^SMTP_PORT=.*#SMTP_PORT=1025#' -e 's#^EMAIL_FROM=.*#EMAIL_FROM=no-reply@bookshop.test#' "$env_file"
  printf '%s\n' IMAGE_TAG=local 'CADDY_TLS=tls internal' HTTP_PORT=8480 HTTPS_PORT=8443 >>"$env_file"
  rm -f "$env_file.bak"
fi

# The images the server would pull, built from this checkout.
docker compose build user-service user-service-migrate product-service order-service order-service-migrate \
  payment-service-migrate notification-service web
compose up -d --wait --wait-timeout 600
compose run --rm -T product-seed

ca=$(mktemp)
trap 'rm -f "$ca"' EXIT
compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$ca"
CURL_OPTS="--cacert $ca --resolve bookshop.test:8443:127.0.0.1" ./scripts/server/smoke.sh https://bookshop.test:8443
compose run --rm -T e2e
