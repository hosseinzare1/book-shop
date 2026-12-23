#!/usr/bin/env bash
# Random passwords and a JWT key pair for a cluster on this computer or in CI.
# Written to deploy/k8s/components/local-secrets/secrets/ (gitignored). Existing files are kept,
# because the database passwords are fixed once the volumes exist.
set -euo pipefail

dir="$(cd "$(dirname "$0")/../.." && pwd)/deploy/k8s/components/local-secrets/secrets"
if [[ -f "$dir/.complete" ]]; then
  echo "secrets exist in ${dir#"$PWD"/}"
  exit 0
fi
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }

umask 077
mkdir -p "$dir/jwt"
password() { openssl rand -hex 16; }

pg_admin=$(password) user_db=$(password) order_db=$(password) payment_db=$(password)
mongo_root=$(password) product_db=$(password) notification_db=$(password)
redis=$(password) rabbit=$(password) admin=$(password)
rabbit_url="amqp://bookshop:${rabbit}@rabbitmq:5672"

printf '%s\n' POSTGRES_USER=postgres "POSTGRES_PASSWORD=$pg_admin" POSTGRES_DB=postgres \
  USER_DB_NAME=user_db USER_DB_USER=user_svc "USER_DB_PASSWORD=$user_db" \
  ORDER_DB_NAME=order_db ORDER_DB_USER=order_svc "ORDER_DB_PASSWORD=$order_db" \
  PAYMENT_DB_NAME=payment_db PAYMENT_DB_USER=payment_svc "PAYMENT_DB_PASSWORD=$payment_db" >"$dir/postgres.env"
printf '%s\n' MONGO_INITDB_ROOT_USERNAME=root "MONGO_INITDB_ROOT_PASSWORD=$mongo_root" \
  PRODUCT_DB_NAME=product_db PRODUCT_DB_USER=product_svc "PRODUCT_DB_PASSWORD=$product_db" \
  NOTIFICATION_DB_NAME=notification_db NOTIFICATION_DB_USER=notification_svc "NOTIFICATION_DB_PASSWORD=$notification_db" >"$dir/mongo.env"
printf '%s\n' "REDIS_PASSWORD=$redis" "REDISCLI_AUTH=$redis" >"$dir/redis.env"
printf '%s\n' RABBITMQ_DEFAULT_USER=bookshop "RABBITMQ_DEFAULT_PASS=$rabbit" >"$dir/rabbitmq.env"

printf '%s\n' "USER_DB_URL=postgresql://user_svc:${user_db}@postgres:5432/user_db" "RABBITMQ_URL=$rabbit_url" \
  ADMIN_EMAIL=admin@bookshop.local "ADMIN_PASSWORD=$admin" >"$dir/user-service.env"
printf '%s\n' "PRODUCT_DB_URL=mongodb://product_svc:${product_db}@mongo:27017/product_db?authSource=product_db" \
  "REDIS_URL=redis://:${redis}@redis:6379" >"$dir/product-service.env"
printf '%s\n' "ORDER_DB_URL=postgresql://order_svc:${order_db}@postgres:5432/order_db" "RABBITMQ_URL=$rabbit_url" >"$dir/order-service.env"
printf '%s\n' "PAYMENT_DB_URL=postgresql://payment_svc:${payment_db}@postgres:5432/payment_db?sslmode=disable" >"$dir/payment-service.env"
printf '%s\n' "NOTIFICATION_DB_URL=mongodb://notification_svc:${notification_db}@mongo:27017/notification_db?authSource=notification_db" \
  "RABBITMQ_URL=$rabbit_url" >"$dir/notification-service.env"

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$dir/jwt/private.pem" 2>/dev/null
openssl pkey -in "$dir/jwt/private.pem" -pubout -out "$dir/jwt/public.pem"
touch "$dir/.complete"
echo "created random secrets in deploy/k8s/components/local-secrets/secrets/"
