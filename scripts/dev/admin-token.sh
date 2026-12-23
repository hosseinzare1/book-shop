#!/usr/bin/env bash
# Prints an access token of the local admin (ADMIN_EMAIL / ADMIN_PASSWORD), valid for 15 minutes.
# Usage: export ADMIN_TOKEN=$(./scripts/dev/admin-token.sh)
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; source .env; set +a

export ADMIN_EMAIL="${ADMIN_EMAIL:-admin@bookshop.local}" ADMIN_PASSWORD="${ADMIN_PASSWORD:-local-admin-pw-change-me}"
gateway="${GATEWAY_URL:-http://$(docker compose port kong 8000)/api}"
python3 -c 'import json, os; print(json.dumps({"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}))' |
  curl -fsS "$gateway/auth/login" -H 'Content-Type: application/json' -d @- |
  python3 -c 'import json, sys; print(json.load(sys.stdin)["accessToken"])'
