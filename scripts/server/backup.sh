#!/usr/bin/env bash
# Dumps all five databases into backups/<time>/ and keeps the last seven. Run on the server in
# the app folder (cron, see docs/runbooks/server.md). COMPOSE overrides the compose command.
set -euo pipefail
cd "$(dirname "$0")/../.."

read -ra compose <<<"${COMPOSE:-docker compose}"
export IMAGE_TAG=${IMAGE_TAG:-$(cat .current-tag 2>/dev/null || echo none)}
dir=backups/$(date -u +%Y%m%dT%H%M%SZ)
umask 077
mkdir -p "$dir"

for db in user_db order_db payment_db; do
  "${compose[@]}" exec -T postgres sh -c "pg_dump -U \"\$POSTGRES_USER\" -Fc $db" >"$dir/$db.dump"
done
for db in product_db notification_db; do
  "${compose[@]}" exec -T mongo sh -c \
    "mongodump --quiet -u \"\$MONGO_INITDB_ROOT_USERNAME\" -p \"\$MONGO_INITDB_ROOT_PASSWORD\" --authenticationDatabase admin --db $db --archive --gzip" \
    >"$dir/$db.archive.gz"
done

ls -dt backups/*/ | tail -n +8 | xargs rm -rf
echo "backup written to $dir ($(du -sh "$dir" | cut -f1))"
