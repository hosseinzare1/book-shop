#!/usr/bin/env bash
# Chaos test 1: stop the Payment Service while customers check out.
# Expected: 503 payment-unavailable after retries; the 5th failure opens Order's circuit breaker;
# the 6th checkout fails at once; stock is released; after Payment returns, the same order is paid.
# Usage: ./scripts/chaos/payment-outage.sh   (local stack running; needs curl and Python 3)
#        WITH_ALERTS=1 ./scripts/chaos/payment-outage.sh   also waits until ServiceDown and
#        CircuitBreakerOpen fire and their emails are in Mailpit (needs make monitoring)
set -euo pipefail
cd "$(dirname "$0")/../.."

GATEWAY_URL="${GATEWAY_URL:-http://$(docker compose port kong 8000)/api}"
workdir=$(mktemp -d)
answer="$workdir/answer.json"
stopped=0
cleanup() {
  if [ "$stopped" -eq 1 ]; then docker compose start payment-service; fi
}
trap cleanup EXIT

field() { # field <a.b.0.c>  -> value from the last answer
  python3 -c 'import json, sys
value = json.load(open(sys.argv[1], encoding="utf-8"))
for part in sys.argv[2].split("."):
    value = value[int(part)] if isinstance(value, list) else (value or {}).get(part)
print("" if value is None else value)' "$answer" "$1"
}
uuid() { python3 -c 'import uuid; print(uuid.uuid4())'; }
send() { # send <method> <path> <json> [curl options]  -> sets $code and $seconds
  local method=$1 path=$2 data=$3; shift 3
  read -r code seconds < <(curl -sS -o "$answer" -w '%{http_code} %{time_total}\n' -X "$method" "$GATEWAY_URL$path" \
    -H "Content-Type: application/json" -H "Authorization: Bearer ${token:-}" "$@" -d "$data")
}
must() { # must <expected> <actual> <what>
  if [ "$1" != "$2" ]; then echo "FAILED: $3: expected $1, got $2" >&2; cat "$answer" >&2; exit 1; fi
}
breaker() { # Kong does not route /metrics: ask inside the container
  docker compose exec -T order-service node -e "fetch('http://127.0.0.1:4003/metrics').then(r=>r.text()).then(t=>{
    const line=t.split('\n').find(l=>l.startsWith('circuit_breaker_state{')&&l.includes('target=\"payment\"'));
    console.log(['closed','open','half-open'][Number(line.split(' ').pop())])})"
}
firing() { # firing <alert> <service>
  curl -fsS "http://$(docker compose port prometheus 9090)/api/v1/alerts" -o "$workdir/alerts.json"
  python3 -c 'import json, sys
alerts = json.load(open(sys.argv[1], encoding="utf-8"))["data"]["alerts"]
sys.exit(not any(a["state"] == "firing" and a["labels"]["alertname"] == sys.argv[2] and a["labels"]["service"] == sys.argv[3] for a in alerts))' \
    "$workdir/alerts.json" "$1" "$2"
}
emailed() { # emailed <alert> <service>  -> an email since the start of this script
  curl -fsSG "http://$(docker compose port mailpit 8025)/api/v1/search" -o "$workdir/mails.json" \
    --data-urlencode "query=subject:\"[FIRING] $1: $2\""
  python3 -c 'import datetime, json, sys
since = datetime.datetime.fromtimestamp(int(sys.argv[2]), datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
sys.exit(not any(m["Created"][:19] >= since for m in json.load(open(sys.argv[1], encoding="utf-8"))["messages"]))' \
    "$workdir/mails.json" "$started"
}
wait_for() { # wait_for <firing|emailed> <alert> <service>
  for _ in $(seq 1 45); do
    if "$@"; then echo "$2 ($3): $1"; return; fi
    sleep 2
  done
  echo "FAILED: $2 ($3) not $1 after 90 s" >&2; exit 1
}
stock() { curl -fsS "$GATEWAY_URL/books/$book" -o "$answer"; field stock.available; }

send POST /auth/register "{\"email\":\"$(uuid)@example.com\",\"password\":\"$(uuid)\",\"fullName\":\"Chaos Customer\"}" -H "Authorization:"
must 201 "$code" "register"
token=$(field accessToken)
curl -fsS "$GATEWAY_URL/books?inStock=true&limit=1" -o "$answer"
book=$(field items.0.id)
stock_before=$(stock)
card='{"method":"card","cardNumber":"4242424242424242"}'
order="{\"items\":[{\"bookId\":\"$book\",\"quantity\":1}],\"payment\":$card,\"shippingAddress\":{\"recipientName\":\"Sara\",\"phone\":\"+989121234567\",\"province\":\"Tehran\",\"city\":\"Tehran\",\"line1\":\"Azadi\",\"postalCode\":\"1458889694\"}}"

echo "Breaker before the outage: $(breaker)"
echo "Stopping payment-service ..."
started=$(date +%s)
stopped=1
docker compose stop payment-service

for n in 1 2 3 4 5 6; do
  send POST /orders "$order" -H "Idempotency-Key: $(uuid)"
  type=$(field type); state=$(breaker)
  echo "checkout $n: HTTP $code ${type##*/} in ${seconds}s, breaker $state"
  must 503 "$code" "checkout during the outage"
  must payment-unavailable "${type##*/}" "problem type"
  if [ "$n" -ge 5 ]; then must open "$state" "breaker after 5 failures"; fi
done
failed_order=$(field orderId)
must "$stock_before" "$(stock)" "stock during the outage"
echo "Stock is unchanged: $stock_before copies."
if [ "${WITH_ALERTS:-0}" = 1 ]; then
  for check in firing emailed; do
    wait_for "$check" ServiceDown payment-service
    wait_for "$check" CircuitBreakerOpen order-service
  done
fi

echo "Starting payment-service and waiting 16 s (the breaker allows a trial call after 15 s) ..."
docker compose start payment-service
stopped=0
sleep 16
send POST "/orders/$failed_order/pay" "{\"payment\":$card}"
echo "paying order $failed_order again: HTTP $code $(field status), breaker $(breaker)"
must 200 "$code" "payment after the outage"
must closed "$(breaker)" "breaker after recovery"
send POST "/orders/$failed_order/cancel" '{}'
must 200 "$code" "cancel"
must "$stock_before" "$(stock)" "stock at the end"
echo
echo "PASSED. State changes in the Order Service log:"
docker compose logs --since 3m --no-log-prefix order-service | grep 'circuit changed' || true
