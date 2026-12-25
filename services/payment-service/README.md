# Payment Service

Go 1.27.4, HTTP 4004, gRPC 5004, PostgreSQL 18. All payments are simulated. Use only test cards. The core approves valid cards except `4000000000000002`, which declines. [Track M](../../docs/team-tasks/mahdieh-payment.md) adds the other outcomes and admin controls.

## Run and try it

From the repository root, run `make up && make verify`. Compose runs the embedded goose migrations once before starting the same non-root image in server mode. Local HTTP and gRPC host ports are configurable with `PAYMENT_SERVICE_PORT` and `PAYMENT_GRPC_PORT`.

The following shell session needs Docker, curl, jq and uuidgen. It uses grpcurl in Docker, so no local grpcurl install or server reflection is needed. Each run creates a new simulated order ID.

```bash
payment_rpc() {
  docker run --rm --network bookshop_default -v "$PWD/proto:/proto:ro" \
    fullstorydev/grpcurl:v1.9.3 -plaintext -import-path /proto \
    -proto payment/v1/payment.proto -d "$2" payment-service:5004 payment.v1.PaymentService/"$1"
}
order=$(uuidgen | tr '[:upper:]' '[:lower:]')
body=$(jq -nc --arg id "$order" '{
  orderId:$id, userId:"0193f8c1-2222-7bbb-8ccc-ddddeeee0002",
  amount:{amountMinor:4500000,currency:"IRR"}, method:"PAYMENT_METHOD_CARD",
  cardNumber:"4242424242424242", idempotencyKey:($id+":1")
}')
id=$(payment_rpc ProcessPayment "$body" | jq -er .payment.paymentId)
echo "$id"
payment_rpc ProcessPayment "$body"
payment_rpc GetPayment "{\"paymentId\":\"$id\"}"
payment_rpc ProcessPayment "$(echo "$body" | jq -c '.cardNumber="4000000000000002"|.idempotencyKey=(.orderId+":2")')"
payment_rpc RefundPayment "{\"paymentId\":\"$id\",\"reason\":\"cancelled_by_customer\"}"
make debug-ports   # opens the service ports on this computer
curl -sS -i "localhost:4004/payments/$id"
curl -fsS localhost:4004/health/ready
curl -fsS localhost:4004/metrics | grep '^grpc_requests_total'
```

The replay and lookup return the first payment ID and `SUCCEEDED`. The next attempt returns `FailedPrecondition` and `card_declined`. Run the refund twice to see the same refund timestamp. The unauthenticated GET returns 401. With an admin access token from [User Service](../user-service/README.md), run `curl -fsS -H "Authorization: Bearer $TOKEN" "localhost:4004/payments/$id"`. Another customer gets 404, just like a missing payment. See [Swagger UI](http://localhost:8081) for the response schema.

## Simulation

The simulator chooses each payment's outcome. It returns a status, error code, reason and delay. The payment core waits for the delay and honours the RPC deadline. It never sleeps inside `Decide`.

### Environment defaults

Compose forwards these into the service. Invalid values fail at startup.

| Variable | Default | Range |
|---|---|---|
| `PAYMENT_SIM_MODE` | `normal` | `normal`, `always_fail`, `timeout`, `flaky`, `down` |
| `PAYMENT_SIM_FAILURE_RATE` | `0` | 0–1, used in `flaky` |
| `PAYMENT_SIM_LATENCY_MS` | `0` | 0–10000, added to every payment except `timeout` mode and `down` |
| `PAYMENT_SIM_JITTER_MS` | `0` | 0–5000, extra random delay in that range |

An admin can override them at runtime with `GET/PUT /admin/simulation`. The row is stored in `simulation_config`. If the row is missing, the service uses the environment defaults. The next payment reads the row, so a change does not need a restart.

### Modes

| Mode | Payment behaviour | gRPC to Order | Order's reaction |
|---|---|---|---|
| `normal` | magic-card table, plus latency/jitter | per card | per card |
| `always_fail` | every payment `DECLINED` / `card_declined` | `FAILED_PRECONDITION` | no retry; order `PAYMENT_FAILED` |
| `timeout` | delay is exactly 5 s | client sees `DEADLINE_EXCEEDED` | retries, then the breaker may open |
| `flaky` | `failureRate` of payments fail with `simulated_outage`; the rest follow `normal` | `UNAVAILABLE` on those failures | retries; the breaker may open |
| `down` | every call fails immediately with `simulated_outage` | `UNAVAILABLE` | retries, then the breaker opens quickly |

### Magic test cards (`normal` and `flaky`)

Numbers have no spaces and must pass Luhn. Only the last four digits are stored.

| Card | Outcome | gRPC |
|---|---|---|
| `4242424242424242` (and any other valid number) | success | OK |
| `4000000000000002` | `card_declined` | `FAILED_PRECONDITION` |
| `4000000000009995` | `insufficient_funds` | `FAILED_PRECONDITION` |
| `4000000000000119` | `processing_error` | `UNAVAILABLE` |
| `4000000000003220` | `timeout` (5 s plus configured latency/jitter) | `DEADLINE_EXCEEDED` at Order's 2 s deadline |

### Change mode with curl

Use an admin access token from User Service. The path goes through Kong:

```bash
TOKEN=$(./scripts/dev/admin-token.sh)   # from the repo root
curl -fsS -H "Authorization: Bearer $TOKEN" localhost:8000/api/admin/simulation
curl -fsS -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"mode":"down"}' localhost:8000/api/admin/simulation
curl -fsS -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"mode":"normal"}' localhost:8000/api/admin/simulation
```

`{"mode":"down"}` makes the next checkout fail fast with **503 payment-unavailable** at Order Service. Setting `normal` restores the magic-card table without restarting Payment. Missing tokens return 401; a customer token returns 403. Errors use `application/problem+json`.

### Prometheus metrics

`GET /metrics` is not behind the gateway. After committed simulations (not HTTP/gRPC replays of a stored SUCCEEDED or DECLINED payment):

| Metric | Type | Labels | Meaning |
|---|---|---|---|
| `payments_total` | counter | `status` = `success`, `declined`, `failed` | One increment per committed simulation |
| `payment_simulated_failures_total` | counter | `mode`, `reason` | Incremented for `DECLINED` and `FAILED` (`card_declined`, `insufficient_funds`, `processing_error`, `simulated_outage`, …) |
| `payment_processing_seconds` | histogram | — | Time to commit that simulation (`_bucket`, `_count`, `_sum`) |

Every service also exports CPU and memory (`process_cpu_seconds_total`, `process_resident_memory_bytes`); this one adds the Go runtime (`go_*`).

A replay of a stored success or decline does not increment these. A `FAILED` row may be simulated again (that is Order's retry); each new commit counts.

```bash
make debug-ports   # Kong does not route /metrics
curl -fsS localhost:4004/metrics | grep -E '^(payments_total|payment_simulated_failures_total|payment_processing_seconds)'
```

Circuit-breaker demos: [`scripts/chaos/payment-down-mode.sh`](../../scripts/chaos/payment-down-mode.sh) and [`scripts/chaos/payment-flaky.sh`](../../scripts/chaos/payment-flaky.sh). Both restore `mode=normal` on exit, including Ctrl-C.

## How a request moves through Go

1. `cmd/server/main.go` builds both servers. `internal/config/config.go` reads `PAYMENT_DB_URL`, `JWT_PUBLIC_KEY_FILE`, `PORT`, `GRPC_PORT` and `LOG_LEVEL`. Only the public key is mounted. SIGTERM allows ten seconds for both servers to drain.
2. The Order client sends protobuf bytes. Generated code in `internal/gen/payment/v1` decodes them. Embedding the generated unimplemented server in `internal/grpcserver/server.go` lets future RPCs return a standard error until we implement them. The handler validates IDs, whole rials, card digits and Luhn checksum.
3. `internal/payment/service.go` passes the caller's context through pgx and the simulated wait. Cancelling the call cancels the work. A PostgreSQL transaction holds a lock for one key. Other replicas see the same lock. Returning nil from the transaction callback commits the decision and ledger together, even for a decline. The gRPC handler then translates that decline to an error. See [ADR-0014](../../docs/adr/0014-payment-core.md).
4. `internal/simulation/simulator.go` describes a decision without sleeping. Go interfaces are implicit. Any type with the same `Decide` method satisfies `Simulator`. Tests use this to force a delay or one retryable failure.
5. `internal/api/payments.go` verifies RS256 claims and projects the stored row onto a public response. This keeps the idempotency key and request hash private. `internal/observability/metrics.go` records route templates, status and duration without logging request bodies.

## Tests and generation

From `services/payment-service` with Go and Docker running:

```bash
go test -race ./...
go test -race -v ./internal/grpcserver -run TestPaymentRPC
./coverage.sh
golangci-lint run
```

The integration test starts a disposable PostgreSQL container and a real localhost gRPC server. The coverage script measures all internal packages except generated protobuf code, including sqlc queries called from other packages. CI still gates the core at 70%; Track M acceptance is a **service total ≥ 80%** on `./coverage.sh`. Inspect `coverage/functions.txt` for gaps.

After editing `internal/store/queries.sql`, run `sqlc generate` (1.31.1). Never edit generated Go files. Regenerate protobuf code from the repository root with `buf generate --template proto/buf.gen.payment.yaml`. To export Huma OpenAPI without a running database, from the service directory run:

```bash
go run ./cmd/server openapi > ../../docs/api/openapi/payment.yaml
cd ../.. && make lint-api
```
