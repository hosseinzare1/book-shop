-- name: TryClaim :one
SELECT pg_try_advisory_xact_lock(hashtextextended(sqlc.arg(key)::text, 0))::boolean;

-- name: ByKey :one
SELECT * FROM payments WHERE idempotency_key = $1 FOR UPDATE;

-- name: GetPayment :one
SELECT * FROM payments WHERE id = $1;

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
