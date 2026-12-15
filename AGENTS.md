# AGENTS.md — rules for AI coding agents (Cursor and others)

This repository is **BookShop**, a microservices online book shop for an MSc *Scalable Systems* assignment. Claude Code sessions read `CLAUDE.md`. Other agents (Parisa and Mahdieh use Cursor) read this file. **The conventions in [`CLAUDE.md`](CLAUDE.md) apply to you too.** Read it before changing anything: naming, error format (`application/problem+json` with stable error codes), money in whole Iranian rials (`IRR`), UUIDs, UTC timestamps, logging, health/metrics endpoints, commit rules. The website is **Persian and right-to-left**, but code, APIs, logs and commit messages stay in English. API conventions and the error-code catalogue: [`docs/api/README.md`](docs/api/README.md).

## Who you are working for

You are helping **Parisa** or **Mahdieh**. They are learning, and each works on one track:

| Track | Owner | Brief |
|---|---|---|
| M — Payment simulation & API (Go, `services/payment-service/`) | Mahdieh | [`docs/team-tasks/mahdieh-payment.md`](docs/team-tasks/mahdieh-payment.md) |
| P — Admin panel: Books & Orders (Next.js, `apps/web/`) | Parisa | [`docs/team-tasks/parisa-admin-panel.md`](docs/team-tasks/parisa-admin-panel.md) |

Workflow for both: [`docs/team-tasks/README.md`](docs/team-tasks/README.md).

## Rules

1. **Work on one task from the brief at a time.** Plan first: list the files you'll create or change and how you'll test them, and wait for approval before editing.
2. **Only edit the task's "Allowed files".** Do not edit, even to "fix" something:
   - `proto/`, `docs/api/` by hand (generated OpenAPI files are updated only by the export command in the service README)
   - database migrations of existing tables, `docker-compose.yml`, `deploy/`, `.github/`, `Makefile`
   - shared web code: auth/BFF, the generated API client, `components/ui` and other shared components
   - other services or other admin sections

   If the task seems to need one of these, stop and say so. The owner asks Hossein.
3. **Copy the reference code.** Each brief names an existing example (Payment: `GET /payments/:id` and the `DefaultSimulator` tests; Web: the Admin → Users page). Match its structure, naming and style. Don't introduce new libraries without asking.
4. **Explain as you go.** The owner is a beginner. After changes, summarise what changed and why in plain language, and explain any non-obvious pattern.
5. **Verify by running.** Run the task's tests and checks and show the output. Never claim something works without running it. Never weaken or delete a test to make it pass.
6. **No secrets.** Never write real passwords, tokens or keys into files. Use env vars and `.env.example` placeholders.
7. **Commits:** Conventional Commits, enforced by a hook, e.g. `feat(payment): add flaky simulation mode`, `feat(web): add admin books list`. Small, meaningful commits; one task = one PR.
8. The [learning notes](team-learning/README.md) are tracked. Include a phase note with each phase PR. Track M and P tasks follow their allowed files.

## Useful commands

```bash
make up && make verify                 # start the local stack and check it
make help                              # all shortcuts
cd services/payment-service && go test -race ./...    # payment tests
pnpm --filter web lint && pnpm --filter web typecheck  # web checks (final names in apps/web/README.md)
```
