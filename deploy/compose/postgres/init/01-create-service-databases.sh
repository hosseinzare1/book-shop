#!/usr/bin/env bash
# Runs ONCE, when the postgres volume is empty (official image entrypoint).
# Creates one database + one login role per service and locks each database
# so that only its owner role (and the admin superuser) can connect.
#
# Isolation model:
#   * every service role is NOSUPERUSER NOCREATEDB NOCREATEROLE
#   * each role OWNS exactly one database (so it can create tables there)
#   * CONNECT and TEMP are revoked from PUBLIC on every database, including
#     the default "postgres" maintenance DB -> no role can open another
#     service's database at all.
set -euo pipefail

create_service_db() {
  local db="$1" role="$2" password="$3"
  echo "[init] creating database '${db}' owned by role '${role}'"
  # psql variables (:'pw', :"role") are quoted by psql itself -> no SQL injection.
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    -v db="$db" -v role="$role" -v pw="$password" <<'SQL'
CREATE ROLE :"role" LOGIN PASSWORD :'pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE DATABASE :"db" OWNER :"role";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
}

create_service_db "$USER_DB_NAME"    "$USER_DB_USER"    "$USER_DB_PASSWORD"
create_service_db "$ORDER_DB_NAME"   "$ORDER_DB_USER"   "$ORDER_DB_PASSWORD"
create_service_db "$PAYMENT_DB_NAME" "$PAYMENT_DB_USER" "$PAYMENT_DB_PASSWORD"

# Service roles must not be able to log into the shared maintenance/template DBs.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
REVOKE ALL ON DATABASE postgres  FROM PUBLIC;
REVOKE ALL ON DATABASE template1 FROM PUBLIC;
SQL

echo "[init] service databases ready"
