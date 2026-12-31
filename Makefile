# BookShop — developer entry points. Run `make` or `make help` to list targets.
# Targets marked "(Phase N)" are stubs until that roadmap phase implements them.

SHELL := /bin/bash
.DEFAULT_GOAL := help
COMPOSE ?= docker compose

# Contract tooling runs in pinned Docker images (versions: docs/adr/0002-tech-stack.md),
# so nothing has to be installed. A locally installed buf is used if present.
DOCKER_RUN := docker run --rm -v "$(CURDIR):/work" -w /work
REDOCLY    ?= $(DOCKER_RUN) redocly/cli:2.92.0
ASYNCAPI   ?= $(DOCKER_RUN) --entrypoint sh asyncapi/cli:6.3.0 -c
BUF        ?= $(shell command -v buf >/dev/null 2>&1 && echo buf || \
                echo 'docker run --rm -u "$(shell id -u):$(shell id -g)" -e HOME=/tmp -e XDG_CACHE_HOME=/tmp/.cache -v "$(CURDIR):/work" -w /work bufbuild/buf:1.76.0')

.PHONY: help env keys up down clean ps logs debug-ports debug-ports-off monitoring monitoring-off lint-monitoring verify seed warm-covers codespace test lint lint-api proto proto-gen \
        proto-breaking diagrams e2e e2e-web k8s-up k8s-build k8s-deploy k8s-e2e k8s-netpol k8s-hpa k8s-load-test k8s-down load-test docs-pdf

help: ## Show this help
	@echo "BookShop make targets:"
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

# ---------------------------------------------------------------- local stack
env: ## Create .env from .env.example (never overwrites an existing .env)
	@if [ -f .env ]; then echo ".env already exists"; else cp .env.example .env && echo "created .env from .env.example"; fi

keys: ## Create the local JWT key pair in .secrets/jwt (never overwrites)
	@./scripts/gen-jwt-keys.sh

up: env keys ## Start the local stack in the background (gateway, web, services, infra), then seed the catalog
	$(COMPOSE) up -d --build --wait
	@$(MAKE) --no-print-directory seed

down: ## Stop the local stack (data volumes are kept)
	$(COMPOSE) --profile "*" down

clean: ## Stop the stack AND delete its data volumes (fresh databases next time)
	$(COMPOSE) --profile "*" down -v

ps: ## Show containers and their health
	$(COMPOSE) ps

logs: ## Follow logs (one service: make logs s=postgres)
	$(COMPOSE) logs -f --tail=100 $(s)

debug-ports: ## Open the service ports (4001-4005, 5002, 5004, web 3000) on this computer, past Kong
	$(COMPOSE) --profile debug up -d debug-ports

debug-ports-off: ## Close the service ports again
	$(COMPOSE) --profile debug stop debug-ports

monitoring: env ## Start Prometheus, Alertmanager and Grafana (http://localhost:3001) next to the running stack
	$(COMPOSE) up -d --wait prometheus alertmanager grafana

monitoring-off: ## Stop the monitoring again (its data is kept)
	$(COMPOSE) stop prometheus alertmanager grafana

lint-monitoring: ## Check the Prometheus and Alertmanager config and test the alert rules (Docker)
	docker run --rm -v "$(CURDIR)/deploy/monitoring:/m:ro" -w /m --entrypoint sh prom/prometheus:v3.17.0 -c \
	  'promtool check config prometheus.yml && promtool test rules alerts_test.yml'
	docker run --rm -v "$(CURDIR)/deploy/monitoring:/m:ro" --entrypoint amtool prom/alertmanager:v0.35.1 check-config /m/alertmanager.yml

verify: ## Check container health, database isolation, services, gateway and web
	@./scripts/dev/verify-infra.sh

seed: ## Load the book catalog (scripts/seed/*.json) into product_db; safe to repeat, never resets stock
	$(COMPOSE) run --rm -T product-seed

warm-covers: ## Download all book covers once, so no visitor waits for Open Library (needs a running stack)
	node scripts/warm-covers.mjs

codespace: ## Start the public demo (only inside a GitHub Codespace, docs/runbooks/codespaces.md)
	@./scripts/codespace/start.sh

e2e: ## Run the end-to-end tests through the gateway (needs a running stack: make up)
	$(COMPOSE) run --rm -T e2e

load-test: ## Load test through the gateway: make load-test s=browse-search (or checkout, spike)
	./tests/load/run.sh $(or $(s),browse-search)

server-rehearsal: env keys ## Run the online server setup here over HTTPS and test it (make down first)
	./scripts/server/rehearse.sh

e2e-web: ## Buy a book in a real browser through the gateway (needs make up and pnpm install)
	pnpm --filter @bookshop/web exec playwright install chromium-headless-shell
	E2E_BASE_URL="http://localhost:$$($(COMPOSE) port kong 8000 | cut -d: -f2)" pnpm --filter @bookshop/web test:e2e

test: ## Run every service's unit + integration tests with coverage (needs Docker)
	pnpm -r --if-present test:cov
	cd services/payment-service && ./coverage.sh

lint: ## Lint Markdown docs and every service's code
	pnpm exec markdownlint-cli2
	pnpm -r --if-present lint

# ------------------------------------------------------------- contracts (Phase 1)
lint-api: ## Lint the OpenAPI specs (Redocly) and validate the AsyncAPI events file
	$(REDOCLY) lint
	$(ASYNCAPI) 'asyncapi config analytics --disable >/dev/null 2>&1; asyncapi validate docs/api/asyncapi.yaml --fail-severity=warn'

proto: ## Lint and format-check the gRPC contracts (buf)
	$(BUF) lint
	$(BUF) format --diff --exit-code

proto-gen: ## Generate gRPC stubs into the services (needs buf, Node.js and Go; Phase 3 on)
	@command -v buf >/dev/null || { echo "proto-gen needs buf installed locally (see docs/runbooks/setup.md)"; exit 1; }
	buf generate --template proto/buf.gen.product.yaml
	buf generate --template proto/buf.gen.order.yaml
	buf generate --template proto/buf.gen.payment.yaml

proto-breaking: ## Check the protos for breaking changes against main
	@if git cat-file -e main:buf.yaml 2>/dev/null; then \
	  $(BUF) breaking --against '.git#branch=main'; \
	else echo "main has no protos yet: nothing to compare against"; fi

diagrams: ## Export the Mermaid diagrams in docs/ to SVG + PNG (needs Docker)
	@./scripts/docs/render-diagrams.sh


# -------------------------------------------------- Kubernetes (Phase 9a)
# docs/runbooks/kubernetes.md. Stop the Compose stack first (make down).
k8s-up: ## Start Minikube with Calico, metrics-server and the Kong Ingress Controller
	./scripts/k8s/minikube-up.sh

k8s-build: env ## Build the images that Kubernetes runs (the same ones as Compose)
	$(COMPOSE) build user-service user-service-migrate product-service order-service order-service-migrate payment-service-migrate notification-service web

k8s-deploy: k8s-build ## Deploy everything to Minikube and seed the catalog
	./scripts/k8s/deploy.sh minikube

k8s-e2e: ## Run the end-to-end tests through the Kong ingress of the cluster
	./scripts/k8s/e2e.sh

k8s-netpol: ## Prove that only the right pods reach the databases
	./scripts/k8s/netpol-test.sh

k8s-hpa: ## Load the catalog and watch the autoscaler
	./scripts/k8s/hpa-demo.sh

k8s-load-test: ## The same load tests on Minikube: make k8s-load-test s=checkout
	./tests/load/run-k8s.sh $(or $(s),browse-search)

k8s-down: ## Stop Minikube (its data is kept; `minikube delete` removes it)
	minikube stop

# ------------------------------------------------------------- stubs (later)

docs-pdf: ## Build the report and API docs PDFs (Phase 13)
	@echo "docs-pdf: not implemented yet — see ROADMAP Phase 13"
