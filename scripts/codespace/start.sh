#!/usr/bin/env bash
# Starts the shop inside a GitHub Codespace and opens it to everyone (docs/runbooks/codespaces.md).
# Safe to repeat: run it again after the codespace was stopped.
set -euo pipefail
cd "$(dirname "$0")/../.."

[[ -n ${CODESPACE_NAME:-} ]] || { echo "This script runs inside a GitHub Codespace. On your computer use: make up" >&2; exit 1; }
site="https://$CODESPACE_NAME-8000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"

# Random passwords instead of the public examples. Only once: the databases keep the first ones.
if [[ ! -e .env ]]; then
  umask 077
  while IFS= read -r line; do
    case "$line" in
      SMTP_PASSWORD=*) echo "$line" ;; # Mailpit has no login
      *_PASSWORD=*) echo "${line%%=*}=$(openssl rand -hex 16)" ;;
      SHOP_URL=*) echo "SHOP_URL=$site" ;;
      *) echo "$line" ;;
    esac
  done <.env.example >.env.new
  mv .env.new .env
  echo "created .env with random passwords"
elif grep -qxF "$(grep '^ADMIN_PASSWORD=' .env.example)" .env; then
  echo ".env has the public example admin password. Run: make clean && rm .env && make codespace" >&2
  exit 1
fi

make --no-print-directory up

if ! gh codespace ports visibility 8000:public -c "$CODESPACE_NAME"; then
  echo "Could not open port 8000. In the Ports tab: right-click 8000 > Port Visibility > Public." >&2
  exit 1
fi

echo "Checking $site"
./scripts/server/smoke.sh "$site"

echo "Downloading the book covers, so no visitor waits for them (a few minutes, only the first time)"
docker compose run --rm -T -v "$PWD/scripts/warm-covers.mjs:/warm-covers.mjs:ro" e2e \
  node /warm-covers.mjs http://kong:8000 || echo "Some covers are missing. The shop works without them."
cat <<TEXT

The shop is public:  $site
Admin login:         $(grep '^ADMIN_EMAIL=' .env | cut -d= -f2), password: grep ^ADMIN_PASSWORD .env
Emails (only you):   ${site/-8000./-8025.}
When you are done, stop the codespace. It uses free hours while it runs.
TEXT
