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
make verify           # health, database isolation and service checks; expect "0 failed"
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
| Port 3000 is in use (website) | Add `WEB_PORT=3100` to `.env`, run `make up` and open <http://localhost:3100>. |
| Login on the website returns to the login page | Use Chrome, Edge or Firefox and open `localhost`, not `127.0.0.1`. Safari does not store `Secure` cookies on `http://localhost`. |
| `make: command not found` (Windows) | Use WSL 2, or install Make (`winget install GnuWin32.Make`). |
| `ERR_PNPM_UNSUPPORTED_ENGINE` | Wrong Node/pnpm version. `nvm use` (reads `.nvmrc`) and `npm i -g pnpm@12.26.0`. |

For checkout, declined payments and the local outage demo, see the [Order walkthrough](../../services/order-service/README.md).

For Payment Service examples, coverage, grpcurl and OpenAPI export, see the [Go walkthrough](../../services/payment-service/README.md).

## Payment simulation demo

After `make up`, an admin can fail payments on purpose without restarting Payment Service. Get an admin token from User Service (`ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`; do not commit the token).

```bash
export ADMIN_TOKEN=<admin access token>
# Current Compose stack has no Kong yet. Point the scripts at the service ports:
export GATEWAY_URL=
export PAYMENT_URL=http://127.0.0.1:4004
export ORDER_URL=http://127.0.0.1:4003
export USER_URL=http://127.0.0.1:4001
export PRODUCT_URL=http://127.0.0.1:4002
./scripts/chaos/payment-flaky.sh      # 10 checkouts at failureRate 0.5; expect a mix of 201 and 503
./scripts/chaos/payment-down-mode.sh  # down mode opens Order's breaker, then normal restores checkout
```

Both scripts restore `mode=normal` on exit (including Ctrl-C). They need `curl` and Python 3. Through the gateway, omit the per-service URLs and set `GATEWAY_URL=http://127.0.0.1:8000/api`. Modes, magic cards, metrics and curl examples: [Payment Service README](../../services/payment-service/README.md#simulation).

```bash
curl -fsS localhost:4004/metrics | grep -E '^(payments_total|payment_simulated_failures_total|payment_processing_seconds)'
```

## Verified setups

Each team member adds a row after `make up && make verify` passes on their machine (warm-up tasks M0 / P0). This is our reproducibility evidence.

| Who | OS | Docker | Node | Go | Date |
|---|---|---|---|---|---|
