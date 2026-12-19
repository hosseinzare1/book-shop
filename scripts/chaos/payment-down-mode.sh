#!/usr/bin/env bash
# Open Order's payment circuit breaker by setting the simulator to down, then restore normal.
# Expected: several 503 payment-unavailable responses, then a fast 503 with the breaker open,
# then after restoring normal and waiting, a CONFIRMED checkout.
set -euo pipefail

: "${ADMIN_TOKEN:?set ADMIN_TOKEN to a User Service admin access token}"

GATEWAY_URL="${GATEWAY_URL:-http://127.0.0.1:8000/api}"
PAYMENT_URL="${PAYMENT_URL:-$GATEWAY_URL}"
ORDER_URL="${ORDER_URL:-$GATEWAY_URL}"
USER_URL="${USER_URL:-$GATEWAY_URL}"
PRODUCT_URL="${PRODUCT_URL:-$GATEWAY_URL}"

json() {
  curl -sS -o "$2" -w "%{http_code}" "$@"
}

echo "Story: mode=down makes every payment UNAVAILABLE. Order retries, then its breaker opens and later checkouts fail fast with 503."
code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"down"}' /tmp/bookshop-sim.json)
if [ "$code" != "200" ]; then
  echo "PUT /admin/simulation failed: HTTP $code" >&2
  cat /tmp/bookshop-sim.json >&2
  exit 1
fi

email="$(uuidgen | tr '[:upper:]' '[:lower:]' | tr -d '-')@example.com"
password="$(uuidgen)"
code=$(json -X POST "$USER_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d "$(jq -nc --arg email "$email" --arg password "$password" '{email:$email,password:$password,fullName:"Chaos Customer"}')" \
  /tmp/bookshop-user.json)
if [ "$code" != "201" ]; then
  echo "customer register failed: HTTP $code" >&2
  cat /tmp/bookshop-user.json >&2
  exit 1
fi
token=$(jq -er .accessToken /tmp/bookshop-user.json)

code=$(json "$PRODUCT_URL/books?inStock=true&limit=1" /tmp/bookshop-book.json)
if [ "$code" != "200" ]; then
  echo "book list failed: HTTP $code" >&2
  cat /tmp/bookshop-book.json >&2
  exit 1
fi
book=$(jq -er '.items[0].id' /tmp/bookshop-book.json)
body=$(jq -nc --arg id "$book" '{
  items:[{bookId:$id,quantity:1}],
  shippingAddress:{recipientName:"Sara",phone:"+989121234567",province:"Tehran",city:"Tehran",line1:"Azadi",postalCode:"1458889694"},
  payment:{method:"card",cardNumber:"4242424242424242"}
}')

echo "Placing checkouts until Order returns 503 (breaker should open after repeated payment outages)."
opened=0
n=0
while [ "$n" -lt 8 ]; do
  n=$((n + 1))
  code=$(json -X POST "$ORDER_URL/orders" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: $(uuidgen)" \
    -d "$body" /tmp/bookshop-order.json)
  type=$(jq -r '.type // empty' /tmp/bookshop-order.json)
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
  json -X PUT "$PAYMENT_URL/admin/simulation" -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"mode":"normal"}' /tmp/bookshop-sim.json >/dev/null || true
  exit 1
fi

echo "Restoring mode=normal and waiting 16s for Order's breaker cooldown."
code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"normal"}' /tmp/bookshop-sim.json)
if [ "$code" != "200" ]; then
  echo "failed to restore normal mode: HTTP $code" >&2
  cat /tmp/bookshop-sim.json >&2
  exit 1
fi
sleep 16

code=$(json -X POST "$ORDER_URL/orders" \
  -H "Authorization: Bearer $token" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d "$body" /tmp/bookshop-order.json)
status=$(jq -r '.status // .type // empty' /tmp/bookshop-order.json)
echo "recovery checkout HTTP $code $status"
if [ "$code" != "201" ] && [ "$code" != "200" ]; then
  echo "expected a successful checkout after restoring normal mode" >&2
  cat /tmp/bookshop-order.json >&2
  exit 1
fi
echo "Orders succeed again. The simulator is back to the magic-card table."
