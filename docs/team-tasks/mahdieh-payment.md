# Track M — Payment simulation & API (Mahdieh)

> **Status: Done.** M1 to M4 are merged (PRs [#18](https://github.com/hosseinzare1/book-shop/pull/18) to [#21](https://github.com/hosseinzare1/book-shop/pull/21)). Only the warm-up row [M0](#m0--warm-up-any-time) is open.

**Goal:** turn the Payment Service from "approves almost everything" into a realistic **payment simulator** that fails on demand. This covers the brief's requirement *"Simulate payment errors for testing"* and powers the circuit-breaker demo (Part 3).

**Where:** `services/payment-service/` (Go). Hossein's Phase 4 core already provides the gRPC server, the database, idempotency, refunds, a `Simulator` interface with a `DefaultSimulator`, one reference REST endpoint (`GET /payments/{paymentId}`) and example tests. You extend these; you don't rebuild them.

**Review:** Hossein. **Tools:** Go, Docker, `grpcurl`, Cursor. See [README.md](README.md) for the workflow.

## Reference files and checks

Paths below are relative to `services/payment-service/`. Run `go test -race ./...`, `./coverage.sh` and `golangci-lint run` there. Docker must be running. Run `make up && make verify` at the repository root. See the [service README](../../services/payment-service/README.md) for a working grpcurl session. Use a fresh attempt key when changing the simulator, since completed payments replay.

- **M1** — Copy `DefaultSimulator.Decide` and `TestDefaultSimulator` in `internal/simulation/simulator.go` and `internal/simulation/simulator_test.go`. Add `configurable.go` and `configurable_test.go` beside them. Return an `Outcome` with status SUCCEEDED, DECLINED or FAILED, code, reason and delay. The payment core handles waiting and cancellation. Extend `Load` and `TestLoad` in `internal/config/config.go` and `internal/config/config_test.go`. Compose already forwards the four variables.
- **M2** — Copy `Handler.GetPayment`, `authenticate`, `Claims.IsAdmin` and `TestGetPayment` from `internal/api/payments.go` and `internal/api/payments_test.go` into new handlers and tests in `internal/api/simulation.go` and `internal/api/simulation_test.go`. Register them in `Router` in `internal/api/router.go`. Use `Handler.Queries` and `Handler.Defaults`. See `TestPaymentRPC` in `internal/grpcserver/server_test.go` for container setup.
- **M3** — Add `internal/api/list.go` and `internal/api/list_test.go`, reuse `view`, register in `Router`. Add metrics in `internal/observability/metrics.go` and tests in `internal/observability/metrics_test.go`. Set `Metrics.ObservePayment` in `New`. The core calls it once per committed simulation with mode, status, code and elapsed time. Replays are excluded.
- **M2 and M3** — Add SQL to `internal/store/queries.sql`, run `sqlc generate` and commit the regenerated `internal/store/queries.sql.go`. Export with `go run ./cmd/server openapi > ../../docs/api/openapi/payment.yaml`, then run `make lint-api` at the root. The full planned schemas are available with `git show v0.1.0-design:docs/api/openapi/payment.yaml`.
- **M4** — Use `coverage/functions.txt` to choose tests. Add the runbook section to `docs/runbooks/setup.md` at the repository root.

## Background in 5 minutes

- **Order Service** (TypeScript) calls **Payment Service** (Go) over **gRPC** with `ProcessPayment`. Payment answers *success* or an error.
- Two kinds of failure:
  - **Business failure** (card declined, not enough money): a final answer. Returned as gRPC `FAILED_PRECONDITION`. Order must **not** retry.
  - **Technical failure** (service broken, too slow): might work next time. Returned as `UNAVAILABLE`, or the call is simply too slow, so Order's 2-second deadline ends it with `DEADLINE_EXCEEDED`. Order **retries**, and after repeated failures its **circuit breaker opens**.
- Your simulator decides which outcome each payment gets, so we can demonstrate all of this on purpose.

## Simulation design (what you implement)

### Configuration

| Field | Type / range | Meaning |
|---|---|---|
| `mode` | `normal`, `always_fail`, `timeout`, `flaky`, `down` | overall behaviour, see below |
| `failureRate` | number 0–1 | in `flaky` mode: share of payments that fail technically |
| `latencyMs` | integer 0–10000 | delay added to every payment |
| `jitterMs` | integer 0–5000 | random extra delay, 0 to this value |

Defaults come from environment variables (`PAYMENT_SIM_MODE`, `PAYMENT_SIM_FAILURE_RATE`, `PAYMENT_SIM_LATENCY_MS`, `PAYMENT_SIM_JITTER_MS`). The admin API (task M2) overrides them at runtime and stores the override in the `simulation_config` table.

### Modes

| Mode | Behaviour | gRPC result | Order's reaction |
|---|---|---|---|
| `normal` | magic-card table decides; latency applied | per table | per table |
| `always_fail` | every payment declined | `FAILED_PRECONDITION` (`card_declined`) | no retry; order `PAYMENT_FAILED` |
| `timeout` | waits 5 s (longer than Order's 2 s deadline) | client sees `DEADLINE_EXCEEDED` | retries, then breaker opens |
| `flaky` | `failureRate` of payments fail technically, the rest follow `normal` | `UNAVAILABLE` for failures | retries; breaker may open |
| `down` | every call fails immediately | `UNAVAILABLE` | retries, breaker opens quickly |

### Magic test cards (used in `normal` and `flaky` mode)

Only the last 4 digits are ever stored. The numbers are final (Phase 1): [`docs/api/README.md` → Test payments](../api/README.md#test-payments). In requests they are sent without spaces (`4000000000009995`) and must pass the Luhn check. Amounts are in whole Iranian rials (`IRR`).

| Card number | Outcome | gRPC code |
|---|---|---|
| `4242 4242 4242 4242` (and any other valid number) | `success` | OK |
| `4000 0000 0000 0002` | `card_declined` *(already in core)* | `FAILED_PRECONDITION` |
| `4000 0000 0000 9995` | `insufficient_funds` | `FAILED_PRECONDITION` |
| `4000 0000 0000 0119` | `processing_error` | `UNAVAILABLE` |
| `4000 0000 0000 3220` | `timeout` (sleep 5 s) | client sees `DEADLINE_EXCEEDED` |

---

## M0 — Warm-up (any time)

**Goal:** a working machine and your first merged PR.

1. Do the one-time setup in [README.md](README.md). Install Go and `grpcurl` too.
2. Run `make up` and `make verify`.
3. Add your verified setup to the **Verified setups** table in `docs/runbooks/setup.md` (OS, Docker version, Go version, date).
4. Open the PR with scope `docs` (`docs(docs): add verified setup for macOS`). Request Hossein's review.

**Done when:** the PR is merged.

## M1 — Simulation engine

**Goal:** implement the modes, latency/jitter and the full magic-card table.

**Allowed files:** `services/payment-service/internal/simulation/**`, `services/payment-service/internal/config/**` (only the new env vars).

**Steps**

1. Read `DefaultSimulator` and its table-driven test. Your code follows the same pattern.
2. Add a `ConfigurableSimulator` that implements the `Simulator` interface using the configuration above.
3. Make the random parts (failure chance, jitter) **injectable**, for example a random source passed in. Tests must not be random or slow.
4. Load defaults from the new env vars, with validation; invalid values fail at startup with a clear message.
5. Switch the service to use `ConfigurableSimulator`. Return it from `New` in `internal/simulation/simulator.go`.
6. Write table-driven tests: every mode × the relevant cards, latency applied, `failureRate` 0 / 0.5 / 1 with a fixed random source.

**Acceptance criteria**

- [ ] Each mode and card behaves exactly as in the tables above.
- [ ] Tests run in well under a second and are deterministic. `go test -race ./...` passes.
- [ ] `grpcurl` with card `4000 0000 0000 9995` returns `FAILED_PRECONDITION`. With `PAYMENT_SIM_MODE=down` every call returns `UNAVAILABLE`.

**Agent prompt (Cursor)**

```text
Read AGENTS.md, docs/team-tasks/mahdieh-payment.md (section "Simulation design" and task
M1) and services/payment-service/README.md. Implement task M1 only: a
ConfigurableSimulator implementing the existing Simulator interface, following the
pattern of DefaultSimulator and its table-driven test. Inject randomness and return the delay without sleeping so tests are deterministic and fast. Only touch the allowed files listed in
M1. Plan first and show me the plan before changing code. I'm new to Go: explain any
Go pattern you use.
```

## M2 — Admin simulation API

**Goal:** an admin can read and change the simulator at runtime, without restarting.

**Allowed files:** `services/payment-service/internal/api/**` (new admin handlers + tests), `services/payment-service/internal/store/**` (queries for `simulation_config` only), `docs/api/openapi/payment.yaml` (regenerated by the export command, not edited by hand).

**Steps**

1. Copy the pattern of the reference endpoint `GET /payments/{paymentId}`: handler, Huma input/output types, auth, tests.
2. `GET /admin/simulation` returns the current config. `PUT /admin/simulation` validates and saves it. Both are **admin only**: 403 for normal users, 401 without a token.
3. On `PUT`, save to `simulation_config` and update the running simulator safely. Requests in progress must not crash. Implement `Queries.SimulationDefaults` in `internal/store/config.go` to read the singleton on every new attempt. This gives every replica the same settings.
4. Use the DB row when present and fall back to the environment defaults only on a missing row.
5. Integration tests (Testcontainers Postgres, same style as the existing ones): read the defaults, update, invalid values → 400/422 in `problem+json`, non-admin → 403.
6. Regenerate `docs/api/openapi/payment.yaml` with the export command from the service README.

**Acceptance criteria**

- [ ] With the stack running, `PUT /admin/simulation {"mode":"down"}` makes the next order fail fast with 503 at Order Service. Setting `normal` again fixes it, with no restart.
- [ ] Config survives a payment-service restart.
- [ ] Errors use `application/problem+json` (see `CLAUDE.md`).

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task M2 in docs/team-tasks/mahdieh-payment.md. Implement
GET/PUT /admin/simulation by copying the pattern of the existing GET /payments/{paymentId}
endpoint (handler, Huma types, auth, tests). Persist to the simulation_config table and
swap the running simulator config safely for concurrent requests. Add integration tests
in the same style as the existing ones. Only touch the allowed files. Plan first.
```

## M3 — Payment queries & metrics

**Goal:** look up payments by order, and expose simulator numbers to Prometheus.

**Allowed files:** `services/payment-service/internal/api/**`, `services/payment-service/internal/store/**` (new read query only), `services/payment-service/internal/observability/**` (new metrics only), regenerated `docs/api/openapi/payment.yaml`.

**Steps**

1. `GET /payments?orderId=<uuid>` returns that order's payments. The order's owner or an admin may read them; anyone else gets 403/404 as the reference endpoint does.
2. Metrics, registered like the existing ones:
   - `payments_total{status}` (counter): success / declined / failed.
   - `payment_simulated_failures_total{mode, reason}` (counter).
   - `payment_processing_seconds` (histogram).
3. Tests for the endpoint and a test that the counters increase.

**Acceptance criteria**

- [ ] `make debug-ports`, then `curl localhost:4004/metrics | grep payments_total` shows the counters after a few payments.
- [ ] Endpoint tests cover owner, admin, other user, unknown order.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task M3 in docs/team-tasks/mahdieh-payment.md. Add
GET /payments?orderId= following the GET /payments/{paymentId} pattern, and the three metrics
listed, registered the same way as the existing metrics. Add tests. Only touch the
allowed files. Plan first.
```

## M4 — Coverage, docs and chaos scripts

**Goal:** prove the service is solid and make the failure demo one command.

**Allowed files:** `services/payment-service/**/*_test.go`, `services/payment-service/README.md`, `scripts/chaos/payment-*.sh`, `docs/runbooks/` (one new section).

**Steps**

1. Run coverage (`./coverage.sh && cat coverage/functions.txt`) and add tests until the service total is **≥ 80%**. Focus on real behaviour, not lines.
2. README section **Simulation**: config fields, modes, magic cards, how to switch modes with `curl`, what Order does in each case.
3. Chaos scripts, plain bash calling the admin API through the gateway, with the admin token taken from an env var:
   - `scripts/chaos/payment-flaky.sh` sets `flaky` with `failureRate` 0.5, places 10 orders and prints how many succeeded or failed.
   - `scripts/chaos/payment-down-mode.sh` sets `down`, places orders until they fail fast with 503 (breaker open), restores `normal`, waits and shows that orders succeed again.
   - Each script prints what the viewer should expect to see.

**Acceptance criteria**

- [ ] CI shows payment-service coverage ≥ 80%.
- [ ] Both scripts run against `make up` and print the expected story.
- [ ] Hossein can link the scripts from the Part 3 communication report.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task M4 in docs/team-tasks/mahdieh-payment.md. First show me the
coverage report and which behaviours are untested, then add meaningful tests until
coverage is at least 80%. Then write the README "Simulation" section and the two chaos
scripts exactly as described. Only touch the allowed files. Plan first.
```
