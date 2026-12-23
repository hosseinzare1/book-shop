#!/usr/bin/env bash
# Creates the server's .env (random passwords) and JWT keys. Run once, on the server, in the
# app folder. Never overwrites: the database passwords are fixed once the volumes exist.
#   scripts/server/init-env.sh shop.example.com [file]
# Afterwards, type the SMTP_* and EMAIL_FROM values of your email provider into the file.
set -euo pipefail
cd "$(dirname "$0")/../.."

site=${1:?usage: $0 <public host name> [env file]}
out=${2:-.env}
[[ -e $out ]] && { echo "$out already exists, not touched"; exit 0; }
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }

umask 077
{
  echo "# BookShop server settings. Secret: never copy this file into git or a chat."
  echo "SITE_ADDRESS=$site"
  echo "IMAGE_PREFIX=ghcr.io/hosseinzare1/book-shop"
  while IFS= read -r line; do
    name=${line%%=*}
    case "$name" in
      *_PASSWORD) if [[ $name == SMTP_PASSWORD ]]; then echo "$name="; else echo "$name=$(openssl rand -hex 24)"; fi ;;
      USER_DB_NAME | USER_DB_USER | ORDER_DB_NAME | ORDER_DB_USER | PAYMENT_DB_NAME | PAYMENT_DB_USER | \
        PRODUCT_DB_NAME | PRODUCT_DB_USER | NOTIFICATION_DB_NAME | NOTIFICATION_DB_USER | \
        POSTGRES_ADMIN_USER | MONGO_ROOT_USER | RABBITMQ_USER | ADMIN_EMAIL | LOG_LEVEL) echo "$line" ;;
      SMTP_PORT) echo "SMTP_PORT=587" ;;
      SMTP_SECURE) echo "SMTP_SECURE=false" ;;
      SMTP_HOST | SMTP_USER | EMAIL_FROM) echo "$name=" ;;
    esac
  done < <(grep -E '^[A-Z_]+=' .env.example)
} >"$out"
./scripts/gen-jwt-keys.sh
echo "created $out. Fill in SMTP_HOST, SMTP_USER, SMTP_PASSWORD and EMAIL_FROM."
