#!/usr/bin/env bash
# Set the payment simulator to flaky (50%) and place 10 checkouts.
# Expected: a mix of CONFIRMED (201) and payment-unavailable (503) or similar failures.
# Requires: curl, jq, uuidgen. ADMIN_TOKEN must be an admin access token from User Service.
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

echo "Setting simulator to flaky with failureRate 0.5 (expect about half of payments to fail technically)."
code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"flaky","failureRate":0.5}' /tmp/bookshop-sim.json)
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

ok=0
fail=0
i=0
while [ "$i" -lt 10 ]; do
  i=$((i + 1))
  key="$(uuidgen)"
  code=$(json -X POST "$ORDER_URL/orders" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: $key" \
    -d "$body" /tmp/bookshop-order.json)
  status=$(jq -r '.status // .type // empty' /tmp/bookshop-order.json)
  echo "order $i HTTP $code $status"
  if [ "$code" = "201" ] || [ "$code" = "200" ]; then
    ok=$((ok + 1))
  else
    fail=$((fail + 1))
  fi
done

echo
echo "Results: $ok succeeded, $fail failed out of 10."
echo "Expect a mix: flaky mode fails about half of payments technically (Order then returns 503 payment-unavailable after retries)."
echo "A run of 10 can still be all successes or all failures; that is the point of a 0.5 rate."

code=$(json -X PUT "$PAYMENT_URL/admin/simulation" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"normal"}' /tmp/bookshop-sim.json)
if [ "$code" != "200" ]; then
  echo "failed to restore normal mode: HTTP $code" >&2
  cat /tmp/bookshop-sim.json >&2
  exit 1
fi
echo "Restored mode=normal."
