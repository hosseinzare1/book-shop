# Setup — developer machine

Everything needed to work on BookShop, for macOS, Windows and Linux. Versions are pinned in [ADR-0002](../adr/0002-tech-stack.md). Newer patch versions are fine; stay on the same major (minor for Go/kubectl).

## What you need, and when

| Tool | Version | Needed for | Who |
|---|---|---|---|
| Git | any recent | everything | everyone |
| Docker Desktop (Docker Engine + Compose v2) | Engine ≥ 29, Compose ≥ v5 | `make up` (local stack) | everyone |
| GNU Make | 3.81+ | `make …` shortcuts | everyone |
| Node.js | 26 LTS | TypeScript services, web, commit hooks | lead |
| pnpm | 12.26.0 | installing TS dependencies | lead |
| Go | 1.27.x | Payment service (Phase 4) | lead |
| buf | 1.76.0 | gRPC contracts (Phase 1) | lead |
| kubectl | 1.37.x | Kubernetes (Phase 9) | lead, Teammate A |
| minikube | 1.39.0 | local Kubernetes (Phase 9a) | lead, Teammate A |
| Helm | 4.3.x | Kong + monitoring charts (Phases 9, 11) | lead |
| k6 | 2.4.x | load tests (Phase 12) | lead, Teammate B |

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
go version            # go1.27.x        (lead, from Phase 4)
buf --version         # 1.76.x          (lead, from Phase 1)
kubectl version --client; minikube version; helm version; k6 version   # later phases
```

## First run

```bash
git clone <repo-url> book-shop && cd book-shop
pnpm install          # dev tooling + git hooks (lead only; teammates can skip)
make up               # creates .env from .env.example, starts infra, waits until healthy
make verify           # health + database isolation checks; expect "0 failed"
```

### Troubleshooting

| Symptom | Fix |
|---|---|
| `port is already allocated` / `address already in use` | Another program (e.g. a locally installed Postgres/Redis) uses that port. Change the matching `*_PORT` in `.env` (e.g. `POSTGRES_PORT=15432`) and run `make up` again. |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says *running*. |
| Changed a DB init script but nothing happened | Init scripts only run on an empty volume. `make clean && make up` (deletes local data). |
| `make: command not found` (Windows) | Use WSL 2, or install Make (`winget install GnuWin32.Make`). |
| `ERR_PNPM_UNSUPPORTED_ENGINE` | Wrong Node/pnpm version. `nvm use` (reads `.nvmrc`) and `npm i -g pnpm@12.26.0`. |
