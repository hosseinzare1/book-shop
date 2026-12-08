# BookShop — developer entry points. Run `make` or `make help` to list targets.
# Targets marked "(Phase N)" are stubs until that roadmap phase implements them.

SHELL := /bin/bash
.DEFAULT_GOAL := help
COMPOSE ?= docker compose

.PHONY: help env up down clean ps logs verify seed test lint proto e2e \
        k8s-up k8s-deploy load-test docs-pdf

help: ## Show this help
	@echo "BookShop make targets:"
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

# ---------------------------------------------------------------- local stack
env: ## Create .env from .env.example (never overwrites an existing .env)
	@if [ -f .env ]; then echo ".env already exists"; else cp .env.example .env && echo "created .env from .env.example"; fi

up: env ## Start the local stack in the background (infra only in Phase 0)
	$(COMPOSE) up -d --wait

down: ## Stop the local stack (data volumes are kept)
	$(COMPOSE) down

clean: ## Stop the stack AND delete its data volumes (fresh databases next time)
	$(COMPOSE) down -v

ps: ## Show containers and their health
	$(COMPOSE) ps

logs: ## Follow logs (one service: make logs s=postgres)
	$(COMPOSE) logs -f --tail=100 $(s)

verify: ## Check infra health + per-service database isolation
	@./scripts/dev/verify-infra.sh

# ------------------------------------------------------------- stubs (later)
seed: ## Load the book catalog seed data (Phase 3)
	@echo "seed: not implemented yet — see ROADMAP Phase 3"

test: ## Run all unit/integration tests (Phases 2–6)
	@echo "test: not implemented yet — see ROADMAP Phases 2–6"

lint: ## Lint Markdown docs (code linters join in Phases 2–6)
	pnpm exec markdownlint-cli2

proto: ## Lint protobuf contracts and generate code with buf (Phase 1)
	@echo "proto: not implemented yet — see ROADMAP Phase 1"

e2e: ## Run the end-to-end checkout test through the gateway (Phase 7)
	@echo "e2e: not implemented yet — see ROADMAP Phase 7"

k8s-up: ## Start Minikube with the required addons (Phase 9a)
	@echo "k8s-up: not implemented yet — see ROADMAP Phase 9a"

k8s-deploy: ## Deploy to Minikube with Kustomize (Phase 9a)
	@echo "k8s-deploy: not implemented yet — see ROADMAP Phase 9a"

load-test: ## Run k6 load tests (Phase 12)
	@echo "load-test: not implemented yet — see ROADMAP Phase 12"

docs-pdf: ## Build the report and API docs PDFs (Phase 13)
	@echo "docs-pdf: not implemented yet — see ROADMAP Phase 13"
