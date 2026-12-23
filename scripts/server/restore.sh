#!/usr/bin/env bash
# Replaces the content of all five databases with a backup. Usage:
#   scripts/server/restore.sh backups/<time> --yes
# Stop the application services first, so nothing writes during the restore.
set -euo pipefail
cd "$(dirname "$0")/../.."

dir=${1:?usage: $0 <backup folder> --yes}
[[ ${2:-} == --yes ]] || { echo "this overwrites the databases: add --yes" >&2; exit 2; }
[[ -f "$dir/user_db.dump" ]] || { echo "$dir is not a backup folder" >&2; exit 1; }
read -ra compose <<<"${COMPOSE:-docker compose}"
export IMAGE_TAG=${IMAGE_TAG:-$(cat .current-tag 2>/dev/null || echo none)}

for db in user_db order_db payment_db; do
  "${compose[@]}" exec -T postgres sh -c "pg_restore -U \"\$POSTGRES_USER\" --clean --if-exists --exit-on-error -d $db" <"$dir/$db.dump"
done
for db in product_db notification_db; do
  "${compose[@]}" exec -T mongo sh -c \
    "mongorestore --quiet -u \"\$MONGO_INITDB_ROOT_USERNAME\" -p \"\$MONGO_INITDB_ROOT_PASSWORD\" --authenticationDatabase admin --drop --archive --gzip" \
    <"$dir/$db.archive.gz"
done
echo "restored $dir"
