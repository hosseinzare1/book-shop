-- name: TryClaim :one
SELECT pg_try_advisory_xact_lock(hashtextextended(sqlc.arg(key)::text, 0))::boolean;

-- name: ByKey :one
SELECT * FROM payments WHERE idempotency_key = $1 FOR UPDATE;

-- name: GetPayment :one
SELECT * FROM payments WHERE id = $1;

-- name: ListPaymentsByOrder :many
SELECT id, order_id, user_id, idempotency_key, request_hash, amount_minor, currency, status, method, card_last4, failure_code, failure_reason, created_at, updated_at, refunded_at
FROM payments WHERE order_id = $1 ORDER BY created_at ASC, id ASC;

-- name: CreatePayment :one
INSERT INTO payments (order_id, user_id, idempotency_key, request_hash, amount_minor, currency, status, card_last4)
VALUES ($1, $2, $3, $4, $5, 'IRR', 'PROCESSING', $6) RETURNING *;

-- name: Finish :one
UPDATE payments SET status = $2, failure_code = $3, failure_reason = $4, updated_at = clock_timestamp()
WHERE id = $1 AND status IN ('PROCESSING','FAILED') RETURNING *;

-- name: Refund :one
UPDATE payments SET status = 'REFUNDED', refunded_at = statement_timestamp(), updated_at = statement_timestamp()
WHERE id = $1 AND status = 'SUCCEEDED' RETURNING *;

-- name: AppendEvent :exec
INSERT INTO payment_events (payment_id, type, data) VALUES ($1, $2, $3);

-- name: GetSimulationConfig :one
SELECT id, mode, failure_rate, latency_ms, jitter_ms, updated_by, updated_at
FROM simulation_config WHERE id = 1;

-- name: UpsertSimulationConfig :one
INSERT INTO simulation_config (id, mode, failure_rate, latency_ms, jitter_ms, updated_by, updated_at)
VALUES (1, $1, $2, $3, $4, $5, now())
ON CONFLICT (id) DO UPDATE SET
    mode = EXCLUDED.mode,
    failure_rate = EXCLUDED.failure_rate,
    latency_ms = EXCLUDED.latency_ms,
    jitter_ms = EXCLUDED.jitter_ms,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
RETURNING id, mode, failure_rate, latency_ms, jitter_ms, updated_by, updated_at;
