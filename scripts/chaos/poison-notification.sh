#!/usr/bin/env bash
# Chaos test 2: send Notification Service a message it can never read (broken JSON).
# Expected: the message goes straight to notification.dlq, is not retried, and does not block the
# queue. The script adds one message to the DLQ and never purges it.
# Usage: ./scripts/chaos/poison-notification.sh   (local stack running; needs curl)
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; source .env; set +a

messages() { # messages <queue>
  docker compose exec -T rabbitmq rabbitmqctl -q list_queues --no-table-headers name messages | awk -v q="$1" '$1 == q {print $2}'
}
in_service() { # in_service <path>  -> answer of notification-service (not routed by Kong)
  docker compose exec -T notification-service node -e "fetch('http://127.0.0.1:4005$1').then(r=>r.text()).then(t=>console.log(t))"
}

before=$(messages notification.dlq)
id="poison-$(date +%s)"
echo "notification.dlq before: $before"
echo "Publishing broken JSON as order.confirmed (correlation ID $id) ..."
curl -fsS -u "$RABBITMQ_USER:$RABBITMQ_PASSWORD" -H 'Content-Type: application/json' \
  "http://$(docker compose port rabbitmq 15672)/api/exchanges/%2F/bookshop.events/publish" \
  -d "{\"routing_key\":\"order.confirmed\",\"properties\":{\"delivery_mode\":2,\"correlation_id\":\"$id\"},\"payload\":\"{ this is not JSON\",\"payload_encoding\":\"string\"}"
echo

after=$before
for _ in $(seq 1 20); do
  after=$(messages notification.dlq)
  [ "$after" -gt "$before" ] && break
  sleep 0.5
done
echo "notification.dlq after:  $after"
echo "notification.q: $(messages notification.q) waiting, notification.retry: $(messages notification.retry) waiting"
echo "Service log:"
docker compose logs --since 1m --no-log-prefix notification-service | grep "$id"
echo "Metric and health:"
in_service /metrics | grep 'outcome="unreadable"'
in_service /health/ready
if [ "$after" -ne $((before + 1)) ]; then
  echo "FAILED: expected exactly one more message in notification.dlq" >&2
  exit 1
fi
echo "PASSED: the poison message is in the dead-letter queue and the service keeps working."
