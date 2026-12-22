#!/usr/bin/env bash
# Open Order's payment circuit breaker by setting the simulator to down, then restore normal.
# Expected: several 503 payment-unavailable responses (retries, then fail-fast when the breaker opens),
# then after restoring normal and waiting for cooldown, a CONFIRMED checkout.
# Requires: curl and either jq or python. ADMIN_TOKEN is an admin access token from User Service.
set -euo pipefail

: "${ADMIN_TOKEN:?set ADMIN_TOKEN to a User Service admin access token}"

GATEWAY_URL="${GATEWAY_URL:-http://127.0.0.1:8000/api}"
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
    python -c 'import uuid; print(uuid.uuid4())'
  fi
}

json_get() {
  python -c '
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

echo "Story: mode=down makes every payment UNAVAILABLE. Order retries, then its breaker opens and later checkouts fail fast with 503."
code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"down"}' "$workdir/sim.json")
if [ "$code" != "200" ]; then
  echo "PUT /admin/simulation failed: HTTP $code" >&2
  cat "$workdir/sim.json" >&2
  exit 1
fi

email="$(uuid | tr '[:upper:]' '[:lower:]' | tr -d '-')@example.com"
password="$(uuid)"
code=$(json -X POST "$USER_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d "$(python -c 'import json,sys; print(json.dumps({"email":sys.argv[1],"password":sys.argv[2],"fullName":"Chaos Customer","phone":"+989121234567"}))' "$email" "$password")" \
  "$workdir/user.json")
if [ "$code" != "201" ]; then
  echo "customer register failed: HTTP $code" >&2
  cat "$workdir/user.json" >&2
  exit 1
fi
token=$(json_get "$workdir/user.json" "accessToken")

code=$(json "$PRODUCT_URL/books?inStock=true&limit=1" "$workdir/book.json")
if [ "$code" != "200" ]; then
  echo "book list failed: HTTP $code" >&2
  cat "$workdir/book.json" >&2
  exit 1
fi
book=$(json_get "$workdir/book.json" "items.0.id")
body=$(python -c 'import json,sys; print(json.dumps({
  "items":[{"bookId":sys.argv[1],"quantity":1}],
  "shippingAddress":{"recipientName":"Sara","phone":"+989121234567","province":"Tehran","city":"Tehran","line1":"Azadi","postalCode":"1458889694"},
  "payment":{"method":"card","cardNumber":"4242424242424242"}
}))' "$book")

echo "Placing checkouts until Order returns 503 (breaker should open after repeated payment outages)."
opened=0
n=0
while [ "$n" -lt 8 ]; do
  n=$((n + 1))
  key="$(uuid | tr -d '\r')"
  code=$(json -X POST "$ORDER_URL/orders" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: $key" \
    -d "$body" "$workdir/order.json")
  type=$(json_get "$workdir/order.json" "type")
  echo "attempt $n HTTP $code ${type##*/}"
  if [ "$code" = "503" ]; then
    opened=1
    if [ "$n" -ge 6 ]; then
      echo "HTTP 503 after repeated down-mode payments: Order's payment circuit is open (later calls fail fast)."
      break
    fi
  fi
done
if [ "$opened" -ne 1 ]; then
  echo "did not observe HTTP 503; the breaker may not have opened" >&2
  exit 1
fi

echo "Restoring mode=normal and waiting 16s for Order's breaker cooldown."
restore
sleep 16

code=$(json -X POST "$ORDER_URL/orders" \
  -H "Authorization: Bearer $token" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuid | tr -d '\r')" \
  -d "$body" "$workdir/order.json")
status=$(python -c 'import json,sys
d=json.load(open(sys.argv[1],encoding="utf-8"))
print(d.get("type") or d.get("status") or "")
' "$workdir/order.json")
echo "recovery checkout HTTP $code $status"
if [ "$code" != "201" ] && [ "$code" != "200" ]; then
  echo "expected a successful checkout after restoring normal mode" >&2
  cat "$workdir/order.json" >&2
  exit 1
fi
echo "Orders succeed again. The simulator is back to the magic-card table."
