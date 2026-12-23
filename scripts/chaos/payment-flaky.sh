#!/usr/bin/env bash
# Set the payment simulator to flaky (50%) and place 10 checkouts.
# Expected: a mix of CONFIRMED (201) and payment-unavailable (503) is likely, but
# Order retries technical failures, so a run of 10 can still be all successes.
# Requires: curl and Python 3. ADMIN_TOKEN is an admin access token:
#   export ADMIN_TOKEN=$(./scripts/dev/admin-token.sh)
set -euo pipefail

PY=$(command -v python3 || command -v python || true)
: "${PY:?install Python 3 to run this script}"

: "${ADMIN_TOKEN:?set ADMIN_TOKEN to a User Service admin access token}"

GATEWAY_URL="${GATEWAY_URL:-http://$(docker compose port kong 8000 2>/dev/null || echo 127.0.0.1:8000)/api}"
PAYMENT_URL="${PAYMENT_URL:-$GATEWAY_URL}"
ORDER_URL="${ORDER_URL:-$GATEWAY_URL}"
USER_URL="${USER_URL:-$GATEWAY_URL}"
PRODUCT_URL="${PRODUCT_URL:-$GATEWAY_URL}"

workdir=$(mktemp -d)
restored=0

uuid() {
  if command -v uuidgen >/dev/null 2>&1; then
    uuidgen
  else
    "$PY" -c 'import uuid; print(uuid.uuid4())'
  fi
}

json_get() {
  "$PY" -c '
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
cur = data
for part in sys.argv[2].split("."):
    if part == "":
        continue
    cur = cur[int(part)] if isinstance(cur, list) else cur.get(part)
    if cur is None:
        print("")
        raise SystemExit(0)
print(cur)
' "$1" "$2"
}

json() {
  local out="${*: -1}"
  local args=("${@:1:$#-1}")
  curl -sS -o "$out" -w "%{http_code}" "${args[@]}"
}

restore() {
  if [ "$restored" -eq 1 ]; then
    return 0
  fi
  local code
  code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"mode":"normal"}' "$workdir/restore.json" || true)
  if [ "$code" = "200" ]; then
    restored=1
    echo "Restored mode=normal."
    return 0
  fi
  echo "failed to restore normal mode: HTTP ${code:-000}" >&2
  cat "$workdir/restore.json" 2>/dev/null >&2 || true
  return 1
}

trap 'restore || true; rm -rf "$workdir"' EXIT

echo "Setting simulator to flaky with failureRate 0.5."
echo "Expect about half of *simulation attempts* to fail technically (gRPC UNAVAILABLE)."
echo "Order retries those failures, so HTTP 201 can be more than half of 10 checkouts."
code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"flaky","failureRate":0.5}' "$workdir/sim.json")
if [ "$code" != "200" ]; then
  echo "PUT /admin/simulation failed: HTTP $code" >&2
  cat "$workdir/sim.json" >&2
  exit 1
fi

email="$(uuid | tr '[:upper:]' '[:lower:]' | tr -d '-')@example.com"
password="$(uuid)"
code=$(json -X POST "$USER_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d "$("$PY" -c 'import json,sys; print(json.dumps({"email":sys.argv[1],"password":sys.argv[2],"fullName":"Chaos Customer","phone":"+989121234567"}))' "$email" "$password")" \
  "$workdir/user.json")
if [ "$code" != "201" ]; then
  echo "customer register failed: HTTP $code" >&2
  cat "$workdir/user.json" >&2
  exit 1
fi
token=$(json_get "$workdir/user.json" "accessToken")

code=$(json "$PRODUCT_URL/books?inStock=true&limit=100" "$workdir/book.json")
if [ "$code" != "200" ]; then
  echo "book list failed: HTTP $code" >&2
  cat "$workdir/book.json" >&2
  exit 1
fi
# The book with the most copies, so that "out of stock" cannot hide the payment errors.
book=$("$PY" -c 'import json,sys
items = json.load(open(sys.argv[1], encoding="utf-8"))["items"]
print(max(items, key=lambda b: b["stock"]["available"])["id"])' "$workdir/book.json")
body=$("$PY" -c 'import json,sys; print(json.dumps({
  "items":[{"bookId":sys.argv[1],"quantity":1}],
  "shippingAddress":{"recipientName":"Sara","phone":"+989121234567","province":"Tehran","city":"Tehran","line1":"Azadi","postalCode":"1458889694"},
  "payment":{"method":"card","cardNumber":"4242424242424242"}
}))' "$book")

ok=0
fail=0
i=0
while [ "$i" -lt 10 ]; do
  i=$((i + 1))
  key="$(uuid | tr -d '\r')"
  code=$(json -X POST "$ORDER_URL/orders" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: $key" \
    -d "$body" "$workdir/order.json")
  status=$("$PY" -c 'import json,sys
d=json.load(open(sys.argv[1],encoding="utf-8"))
print(d.get("type") or d.get("status") or "")
' "$workdir/order.json")
  echo "order $i HTTP $code $status"
  if [ "$code" = "201" ] || [ "$code" = "200" ]; then
    ok=$((ok + 1))
  else
    fail=$((fail + 1))
  fi
done

echo
echo "Results: $ok succeeded, $fail failed out of 10."
echo "A 0.5 failureRate is probabilistic. All-success or all-failure runs can happen."
echo "Technical failures show as 503 payment-unavailable after Order retries."

restore
