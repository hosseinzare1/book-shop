#!/usr/bin/env bash
# Verifies the Phase 0 infrastructure (run after `make up`):
#   1. every container is healthy
#   2. each PostgreSQL service role can use ONLY its own database
#   3. each MongoDB service user can use ONLY its own database
#   4. Redis rejects clients without the password
#   5. RabbitMQ management API and Prometheus endpoint answer; Mailpit UI answers;
#      Swagger UI serves the five API specs (Phase 1)
#   6. application services answer their health and metrics endpoints (Phase 2 on),
#      product-service serves the seeded catalog over REST and gRPC (Phase 3)
#      notification-service consumes its queue and the retry and dead-letter queues exist (Phase 6)
#   7. the web app is Persian and RTL, reaches the services and guards /admin (Phase 8a)
#
# Usage: ./scripts/dev/verify-infra.sh   (or: make verify)
# Exit code 0 = all checks passed. Works with macOS' default bash 3.2.
set -uo pipefail

cd "$(dirname "$0")/../.."
if [[ ! -f .env ]]; then
  echo "No .env file — run 'make env' (or cp .env.example .env) first." >&2
  exit 1
fi
set -a; source .env; set +a

pass=0; fail=0
ok()  { printf '  \033[32mPASS\033[0m %s\n' "$1"; pass=$((pass + 1)); }
bad() { printf '  \033[31mFAIL\033[0m %s\n' "$1"; fail=$((fail + 1)); }

# expect_ok <description> <command...>          -> command must succeed
expect_ok() {
  local desc="$1"; shift
  local out
  if out=$("$@" 2>&1); then ok "$desc"; else bad "$desc — $(echo "$out" | tail -1)"; fi
}

# expect_denied <error-regex> <description> <command...>
# The command must FAIL *with the expected error* (e.g. "permission denied"),
# so a container that is simply down can never count as "isolated".
expect_denied() {
  local pattern="$1" desc="$2"; shift 2
  local out
  if out=$("$@" 2>&1); then
    bad "$desc — command unexpectedly succeeded"
  elif echo "$out" | grep -qiE "$pattern"; then
    ok "$desc"
  else
    bad "$desc — failed for the wrong reason: $(echo "$out" | tail -1)"
  fi
}

dc() { docker compose exec -T "$@"; }

# --- PostgreSQL helpers. Connect via the Docker network hostname "postgres",
# exactly like the services will. (The official image trusts loopback
# connections *inside* its own container, so 127.0.0.1 would skip passwords.)
pg_as() { # pg_as <user> <password> <db> <sql>
  dc -e PGPASSWORD="$2" postgres psql -h postgres -U "$1" -d "$3" -v ON_ERROR_STOP=1 -tAc "$4"
}

# --- MongoDB helpers.
mongo_as() { # mongo_as <user> <password> <authDb> <js>
  dc mongo mongosh --quiet --host 127.0.0.1 -u "$1" -p "$2" --authenticationDatabase "$3" --eval "$4"
}

echo "1) Container health"
for svc in postgres mongo redis rabbitmq mailpit swagger-ui user-service product-service order-service payment-service notification-service web; do
  cid=$(docker compose ps -q "$svc" 2>/dev/null)
  status=$( [[ -n "$cid" ]] && docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || echo "not running")
  if [[ "$status" == "healthy" ]]; then ok "$svc is healthy"; else bad "$svc is $status"; fi
done
if [[ "$fail" -gt 0 ]]; then
  echo
  echo "Some containers are not healthy — fix that first (make up / make logs s=<service>)." >&2
  echo "Tip: 'port is already allocated / address already in use' means another program uses" >&2
  echo "that port; change the matching *_PORT value in .env and run 'make up' again." >&2
  exit 1
fi

echo "2) PostgreSQL: each role can use only its own database"
PG_DBS="$USER_DB_NAME $ORDER_DB_NAME $PAYMENT_DB_NAME"
pg_check() { # pg_check <own_db> <user> <password>
  local own="$1" user="$2" pw="$3" other
  expect_ok "$user can create/drop a table in $own" \
    pg_as "$user" "$pw" "$own" "CREATE TABLE _isolation_probe(id int); DROP TABLE _isolation_probe;"
  for other in $PG_DBS postgres; do
    [[ "$other" == "$own" ]] && continue
    expect_denied "permission denied for database" "$user cannot connect to $other" \
      pg_as "$user" "$pw" "$other" "SELECT 1"
  done
  expect_denied "password authentication failed" "$user is rejected with a wrong password" \
    pg_as "$user" "wrong-$pw" "$own" "SELECT 1"
  expect_denied "permission denied to create database" "$user cannot create databases" \
    pg_as "$user" "$pw" "$own" "CREATE DATABASE _probe_db"
}
pg_check "$USER_DB_NAME"    "$USER_DB_USER"    "$USER_DB_PASSWORD"
pg_check "$ORDER_DB_NAME"   "$ORDER_DB_USER"   "$ORDER_DB_PASSWORD"
pg_check "$PAYMENT_DB_NAME" "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD"

echo "3) MongoDB: each user can use only its own database"
mongo_check() { # mongo_check <own_db> <user> <password> <other_db>
  local own="$1" user="$2" pw="$3" other="$4"
  expect_ok "$user can write/read/delete in $own" mongo_as "$user" "$pw" "$own" \
    "const c=db.getSiblingDB('$own').isolation_probe; c.insertOne({x:1}); if(!c.findOne({x:1})) quit(1); c.drop();"
  expect_denied "not authorized" "$user cannot read $other" mongo_as "$user" "$pw" "$own" \
    "db.getSiblingDB('$other').getCollection('_init').findOne()"
  expect_denied "not authorized" "$user cannot write to $other" mongo_as "$user" "$pw" "$own" \
    "db.getSiblingDB('$other').isolation_probe.insertOne({x:1})"
  expect_ok "$user sees only its own database in listDatabases" mongo_as "$user" "$pw" "$own" \
    "const n=db.adminCommand({listDatabases:1,nameOnly:true}).databases.map(d=>d.name); if(!(n.length===1 && n[0]==='$own')) { print(n); quit(1) }"
  expect_denied "authentication failed" "$user cannot authenticate against admin" \
    mongo_as "$user" "$pw" "admin" "db.runCommand({ping:1})"
}
mongo_check "$PRODUCT_DB_NAME"      "$PRODUCT_DB_USER"      "$PRODUCT_DB_PASSWORD"      "$NOTIFICATION_DB_NAME"
mongo_check "$NOTIFICATION_DB_NAME" "$NOTIFICATION_DB_USER" "$NOTIFICATION_DB_PASSWORD" "$PRODUCT_DB_NAME"

echo "4) Redis requires a password"
# redis-cli exits 0 even on error replies, so judge by the reply text.
expect_denied "NOAUTH" "redis rejects commands without a password" \
  sh -c 'out=$(docker compose exec -T -e REDISCLI_AUTH= redis redis-cli SET probe 1 2>&1); echo "$out"; [ "$out" = OK ]'
expect_ok "redis accepts the configured password" \
  sh -c "docker compose exec -T redis redis-cli PING | grep -q PONG"

echo "5) HTTP endpoints"
expect_ok "RabbitMQ management API (:${RABBITMQ_UI_PORT})" \
  curl -fsS -u "$RABBITMQ_USER:$RABBITMQ_PASSWORD" "http://127.0.0.1:${RABBITMQ_UI_PORT}/api/overview"
expect_ok "RabbitMQ Prometheus metrics (:${RABBITMQ_METRICS_PORT}/metrics)" \
  sh -c "curl -fsS http://127.0.0.1:${RABBITMQ_METRICS_PORT}/metrics | grep -q '^rabbitmq_'"
expect_ok "Mailpit web UI (:${MAILPIT_UI_PORT})" \
  curl -fsS "http://127.0.0.1:${MAILPIT_UI_PORT}/api/v1/info"
SWAGGER_UI_PORT="${SWAGGER_UI_PORT:-8081}"
for spec in user product order payment notification; do
  expect_ok "Swagger UI serves $spec.yaml (:${SWAGGER_UI_PORT})" \
    sh -c "curl -fsS http://127.0.0.1:${SWAGGER_UI_PORT}/specs/$spec.yaml | grep -q '^openapi: 3.1'"
done

echo "6) Application services"
USER_SERVICE_PORT="${USER_SERVICE_PORT:-4001}"
expect_ok "user-service /health/ready reports postgres and rabbitmq up (:${USER_SERVICE_PORT})" \
  sh -c "curl -fsS http://127.0.0.1:${USER_SERVICE_PORT}/health/ready | grep -q '\"postgres\":\"up\",\"rabbitmq\":\"up\"'"
expect_ok "user-service /metrics exposes HTTP metrics" \
  sh -c "curl -fsS http://127.0.0.1:${USER_SERVICE_PORT}/metrics | grep -q '^http_request_duration_seconds_bucket'"
expect_ok "user-service rejects /users/me without a token (401 problem+json)" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:${USER_SERVICE_PORT}/users/me | grep -q '^401 application/problem+json'"

PRODUCT_SERVICE_PORT="${PRODUCT_SERVICE_PORT:-4002}"
P="http://127.0.0.1:${PRODUCT_SERVICE_PORT}"
expect_ok "product-service /health/ready reports mongo and redis up (:${PRODUCT_SERVICE_PORT})" \
  sh -c "curl -fsS $P/health/ready | grep -q '\"mongo\":\"up\",\"redis\":\"up\"'"
expect_ok "product-service /metrics exposes HTTP and cache metrics" \
  sh -c "curl -fsS $P/metrics | grep -q '^http_request_duration_seconds_bucket' && curl -fsS $P/metrics | grep -q '^circuit_breaker_state'"
expect_ok "product-service has the seeded catalog (>= 200 books, 10 categories; run make seed)" \
  sh -c "curl -fsS '$P/books?limit=1' | grep -qE '\"total\":([2-9][0-9]{2}|[0-9]{4,})' && [ \$(curl -fsS $P/categories | grep -o '\"slug\"' | wc -l) -eq 10 ]"
expect_ok "product-service full-text search finds books (q=harry)" \
  sh -c "curl -fsS '$P/books?q=harry&limit=1' | grep -q '\"title\"'"
expect_ok "product-service rejects POST /books without a token (401 problem+json)" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' -X POST $P/books | grep -q '^401 application/problem+json'"
book_id=$(curl -fsS "$P/books?limit=1" 2>/dev/null | grep -oE '"id":"[0-9a-f-]{36}"' | head -1 | cut -d'"' -f4)
expect_ok "product-service gRPC GetBooks answers on the compose network (:5002)" \
  sh -c "docker run --rm --network bookshop_default -v '$PWD/proto:/proto:ro' fullstorydev/grpcurl:v1.9.3 \
    -plaintext -import-path /proto -proto product/v1/product.proto -d '{\"book_ids\":[\"$book_id\"]}' \
    product-service:5002 product.v1.ProductService/GetBooks | grep -q '\"amountMinor\"'"

ORDER_SERVICE_PORT="${ORDER_SERVICE_PORT:-4003}"
expect_ok "order-service /health/ready reports postgres and rabbitmq up (:${ORDER_SERVICE_PORT})" \
  sh -c "curl -fsS http://127.0.0.1:${ORDER_SERVICE_PORT}/health/ready | grep -q '\"postgres\":\"up\",\"rabbitmq\":\"up\"'"
expect_ok "order-service /metrics exposes breaker metrics" \
  sh -c "curl -fsS http://127.0.0.1:${ORDER_SERVICE_PORT}/metrics | grep -q '^circuit_breaker_state'"
expect_ok "order-service rejects /orders without a token (401 problem+json)" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:${ORDER_SERVICE_PORT}/orders | grep -q '^401 application/problem+json'"

PAY="http://127.0.0.1:${PAYMENT_SERVICE_PORT:-4004}"
expect_denied "permission denied" "payment ledger rejects updates" \
  pg_as "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_DB_NAME" "UPDATE payment_events SET type = type WHERE false"
expect_denied "permission denied" "payment ledger rejects deletes" \
  pg_as "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD" "$PAYMENT_DB_NAME" "DELETE FROM payment_events WHERE false"
expect_ok "payment-service PostgreSQL ready" \
  sh -c "curl -fsS $PAY/health/ready | grep -q '\"postgres\":\"up\"'"
expect_ok "payment-service requires a token" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' $PAY/payments/0193f8c1-2222-7bbb-8ccc-ddddeeee0002 | grep -q '^401 application/problem+json'"
expect_ok "payment-service HTTP metrics" \
  sh -c "curl -fsS $PAY/metrics | grep -q '^http_request_duration_seconds_bucket'"

N="http://127.0.0.1:${NOTIFICATION_SERVICE_PORT:-4005}"
expect_ok "notification-service /health/ready reports mongo and rabbitmq up (:${NOTIFICATION_SERVICE_PORT:-4005})" \
  sh -c "curl -fsS $N/health/ready | grep -q '\"mongo\":\"up\",\"rabbitmq\":\"up\"'"
expect_ok "notification-service /metrics exposes breaker metrics" \
  sh -c "curl -fsS $N/metrics | grep -q '^circuit_breaker_state'"
expect_ok "notification-service rejects /admin/notifications without a token (401 problem+json)" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' $N/admin/notifications | grep -q '^401 application/problem+json'"
# "name consumers" per queue, read inside the broker container.
expect_ok "RabbitMQ: notification.q has a consumer; the retry and dead-letter queues exist" \
  sh -c 'q=$(docker compose exec -T rabbitmq rabbitmqctl -q list_queues --no-table-headers name consumers | tr "\t" " "); echo "$q" | grep -qE "^notification\.q [1-9]" && echo "$q" | grep -q "^notification\.retry " && echo "$q" | grep -q "^notification\.dlq "'

echo "7) Web app"
WEB="http://127.0.0.1:${WEB_PORT:-3000}"
expect_ok "web serves a Persian, right-to-left login page (:${WEB_PORT:-3000})" \
  sh -c "curl -fsS $WEB/login | grep -q '<html lang=\"fa\" dir=\"rtl\"'"
expect_ok "web BFF reaches product-service (/bff/api/books)" \
  sh -c "curl -fsS '$WEB/bff/api/books?limit=1' | grep -q '\"title\"'"
expect_ok "web sends a signed-out visitor from /admin/users to /login" \
  sh -c "curl -sS -o /dev/null -D - $WEB/admin/users | tr -d '\r' | grep -qiE '^location: (http://[^/]+)?/login\?next='"
expect_ok "web BFF rejects /bff/api/admin/users without a session (401 problem+json)" \
  sh -c "curl -sS -o /dev/null -w '%{http_code} %{content_type}' $WEB/bff/api/admin/users | grep -q '^401 application/problem+json'"

echo
echo "Result: $pass passed, $fail failed"
[[ "$fail" -eq 0 ]]
