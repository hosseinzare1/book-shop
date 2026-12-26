# Setup — developer machine

Everything needed to work on BookShop, for macOS, Windows and Linux. Versions are pinned in [ADR-0002](../adr/0002-tech-stack.md). Newer patch versions are fine; stay on the same major (minor for Go/kubectl).

## What you need, and when

| Tool | Version | Needed for | Who |
|---|---|---|---|
| Git | any recent | everything | everyone |
| Docker Desktop (Docker Engine + Compose v2) | Engine ≥ 29, Compose ≥ v5 | `make up` (local stack) | everyone |
| GNU Make | 3.81+ | `make …` shortcuts | everyone |
| Node.js | 26 LTS | TypeScript services, web, commit hooks | Hossein, Parisa, Mahdieh |
| pnpm | 12.26.0 | installing TS dependencies, commit hooks | Hossein, Parisa, Mahdieh |
| Go | 1.27.x | Payment service (Phase 4, Track M) | Hossein, Mahdieh |
| buf | 1.76.0 | generating gRPC stubs (`make proto-gen`, Phase 3 on). Linting needs only Docker (`make proto`) | Hossein |
| kubectl | 1.37.x | Kubernetes (Phase 9) | Hossein |
| minikube | 1.39.0 | local Kubernetes (Phase 9a) | Hossein |
| Helm | 4.3.x | Kong + monitoring charts (Phases 9, 11) | Hossein |
| k6 | 2.4.x | load tests (Phase 12) | Hossein |
| grpcurl | latest | calling gRPC by hand (Track M) | Hossein, Mahdieh |
| Cursor | latest | AI coding agent for team tracks (reads `AGENTS.md`) | Parisa, Mahdieh |

> **Docker Desktop resources:** give it at least **8 GB RAM** and 4 CPUs (Settings → Resources). Phase 0 infra alone needs ~1 GB.

## macOS (Homebrew)

```bash
# Homebrew itself: https://brew.sh
brew install git make
brew install --cask docker            # then start Docker Desktop once
brew install nvm && nvm install 26    # or: brew install fnm && fnm install 26
npm install -g pnpm@12.26.0
brew install go                       # check: go version → go1.27.x
brew install bufbuild/buf/buf kubectl minikube helm k6
```

## Windows 10/11

Use **WSL 2 (Ubuntu)** for the command line and follow the Linux steps inside it. Make and the shell scripts assume a Unix shell.

1. Install WSL: open PowerShell as admin → `wsl --install -d Ubuntu`, then reboot.
2. Install **Docker Desktop for Windows** and enable *Settings → Resources → WSL integration → Ubuntu*.
3. Open the Ubuntu terminal and follow the **Linux** section below.
4. Clone the repo **inside** WSL (e.g. `~/code/book-shop`), not under `C:\`. That avoids slow file access and line-ending problems.

Native alternative (PowerShell, without WSL): `winget install Git.Git Docker.DockerDesktop CoreyButler.NVMforWindows GoLang.Go Kubernetes.kubectl Kubernetes.minikube Helm.Helm k6.k6 bufbuild.buf GnuWin32.Make`, then `nvm install 26` and `npm i -g pnpm@12.26.0`. Some `scripts/*.sh` then need Git Bash.

## Linux (Ubuntu/Debian)

```bash
sudo apt-get update && sudo apt-get install -y git make curl ca-certificates
# Docker Engine + Compose plugin: https://docs.docker.com/engine/install/ubuntu/
#   then: sudo usermod -aG docker "$USER"  (log out/in)
# Node via nvm: https://github.com/nvm-sh/nvm#installing-and-updating
nvm install 26
npm install -g pnpm@12.26.0
# Go: https://go.dev/doc/install  (download go1.27.x linux tarball)
# buf:      https://buf.build/docs/cli/installation/
# kubectl:  https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/
# minikube: https://minikube.sigs.k8s.io/docs/start/
# helm:     https://helm.sh/docs/intro/install/
# k6:       https://grafana.com/docs/k6/latest/set-up/install-k6/
```

## Check your setup

```bash
git --version
docker version --format '{{.Server.Version}}' && docker compose version
make --version | head -1
node --version        # v26.x
pnpm --version        # 12.26.0
go version            # go1.27.x        (Hossein, Mahdieh)
buf --version         # 1.76.x          (Hossein)
kubectl version --client; minikube version; helm version; k6 version   # later phases
```

## First run

```bash
git clone <repo-url> book-shop && cd book-shop
pnpm install          # dev tooling + the git hook that checks commit messages (everyone)
make up               # creates .env and local JWT keys (.secrets/, gitignored), builds services, starts everything
make verify           # health, database isolation, service and gateway checks; expect "0 failed"
make e2e              # a customer's story through the gateway; expect "fail 0"
make e2e-web          # a purchase in a real browser (downloads a small Chromium once); expect "1 passed"
make test             # all services, requires Docker, pnpm and Go 1.27.4
```

### Troubleshooting

| Symptom | Fix |
|---|---|
| `port is already allocated` / `address already in use` | Another program (e.g. a locally installed Postgres/Redis) uses that port. Change the matching `*_PORT` in `.env` (e.g. `POSTGRES_PORT=15432`) and run `make up` again. |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says *running*. |
| Changed a DB init script but nothing happened | Init scripts only run on an empty volume. `make clean && make up` (deletes local data). |
| A service is unhealthy / keeps restarting | `make logs s=user-service`. A config error lists every bad variable on the last line. Missing JWT keys: `make keys`. |
| Integration tests hang at the start | Testcontainers needs Docker running. The first run downloads `postgres:18.7-alpine`. |
| Port 8000 is in use | Add `GATEWAY_PORT=8100` to `.env`, run `make up` and open <http://localhost:8100>. "Try it out" in Swagger UI expects port 8000. |
| `localhost:3000` or `localhost:4001` does not answer | Since Phase 7 everything goes through <http://localhost:8000>. For direct access: `make debug-ports`. |
| Login answers 429 | More than 20 logins in a minute from one address, or 5 for one email. Wait a minute. |
| Login on the website returns to the login page | Use Chrome, Edge or Firefox and open `localhost`, not `127.0.0.1`. Safari does not store `Secure` cookies on `http://localhost`. |
| `make: command not found` (Windows) | Use WSL 2, or install Make (`winget install GnuWin32.Make`). |
| `ERR_PNPM_UNSUPPORTED_ENGINE` | Wrong Node/pnpm version. `nvm use` (reads `.nvmrc`) and `npm i -g pnpm@12.26.0`. |

For checkout and declined payments, see the [Order walkthrough](../../services/order-service/README.md).

For Payment Service examples, coverage, grpcurl and OpenAPI export, see the [Go walkthrough](../../services/payment-service/README.md).

## Payment simulation demo

After `make up`, an admin can fail payments on purpose without restarting Payment Service. The scripts need `curl` and Python 3.

```bash
export ADMIN_TOKEN=$(./scripts/dev/admin-token.sh)   # valid for 15 minutes; do not commit it
./scripts/chaos/payment-flaky.sh      # 10 checkouts at failureRate 0.5; expect a mix of 201 and 503
./scripts/chaos/payment-down-mode.sh  # down mode opens Order's breaker, then normal restores checkout
```

Both scripts call the gateway and restore `mode=normal` on exit (including Ctrl-C). Modes, magic cards, metrics and curl examples: [Payment Service README](../../services/payment-service/README.md#simulation).

## Chaos tests

```bash
./scripts/chaos/payment-outage.sh        # stops Payment: retries, open breaker, recovery (about 60 s)
./scripts/chaos/poison-notification.sh   # broken message: dead-letter queue + 1, the queue goes on
./scripts/chaos/cpu-load.sh              # two minutes of load on product-service
```

What they prove, with real output: [communication report](../reports/communication-strategies.md). The alerts they fire: [monitoring runbook](monitoring.md).

## Direct access to one service

Only Kong is published. For `/docs`, `/metrics`, `/health` or gRPC of one service:

```bash
make debug-ports       # 4001 user, 4002 + 5002 product, 4003 order, 4004 + 5004 payment, 4005 notification, 3000 web
curl -fsS localhost:4004/metrics | grep -E '^(payments_total|payment_simulated_failures_total|payment_processing_seconds)'
make debug-ports-off
```

Port 3000 in use? Put `WEB_PORT=3100` in `.env` first. The other ports have a `*_PORT` value as well.

## Verified setups

Each team member adds a row after `make up && make verify` passes on their machine (warm-up tasks M0 / P0). This is our reproducibility evidence.

| Who | OS | Docker | Node | Go | Date |
|---|---|---|---|---|---|
| Parisa | Windows 10 | 29.10.1 | 26.15.1 | — | 2026-12-26 |
