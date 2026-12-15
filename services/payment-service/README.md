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
curl -sS -i "localhost:4004/payments/$id"
curl -fsS localhost:4004/health/ready
curl -fsS localhost:4004/metrics | grep '^grpc_requests_total'
```

The replay and lookup return the first payment ID and `SUCCEEDED`. The next attempt returns `FailedPrecondition` and `card_declined`. Run the refund twice to see the same refund timestamp. The unauthenticated GET returns 401. With an admin access token from [User Service](../user-service/README.md), run `curl -fsS -H "Authorization: Bearer $TOKEN" "localhost:4004/payments/$id"`. Another customer gets 404, just like a missing payment. See [Swagger UI](http://localhost:8081) for the response schema.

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

The integration test starts a disposable PostgreSQL container and a real localhost gRPC server. The coverage script measures all internal packages except generated protobuf code, including sqlc queries called from other packages. CI requires at least 70%. Inspect `coverage/functions.txt` for gaps.

After editing `internal/store/queries.sql`, run `sqlc generate` (1.31.1). Never edit generated Go files. Regenerate protobuf code from the repository root with `buf generate --template proto/buf.gen.payment.yaml`. To export Huma OpenAPI without a running database, from the service directory run:

```bash
go run ./cmd/server openapi > ../../docs/api/openapi/payment.yaml
cd ../.. && make lint-api
```
