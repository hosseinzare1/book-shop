# Phase 0 — Foundation (plain-English notes)

> For: Teammate A (reviewer of this phase) and Teammate B. No coding knowledge needed.
> Read [README.md](README.md) in this folder first if you haven't.

## What was built, in one sentence

We set up the "empty building" for the BookShop: the folder layout, the rules everyone follows, the databases and the message queue that the services will use later, and the automatic checks that run on every change. **There is no shop yet**, only the foundation it stands on.

---

## 1. What is a monorepo?

A **repository** ("repo") is a project folder whose full history is tracked by **Git**. It's like a shared Google Drive folder where every change is recorded with who made it, when and why.

A **monorepo** means *one* repo holds *everything*: all five services, the website, the contracts between them, the deployment files and the documentation.

```text
book-shop/
├── apps/web/            ← the website (later)
├── services/            ← one folder per "desk" of the shop
│   ├── user-service/        membership desk
│   ├── product-service/     bookshelves
│   ├── order-service/       checkout counter
│   ├── payment-service/     card machine (the one written in Go)
│   └── notification-service/  letter clerk
├── proto/               ← the written contracts between desks
├── docs/                ← design documents, decisions, reports, how-to guides
├── deploy/              ← instructions for running everything (Docker, Kubernetes)
├── tests/               ← end-to-end and load tests (later)
└── scripts/             ← helper scripts
```

**Why one repo instead of five?** The instructor gets one link. A change to a contract and the services that use it can be reviewed together in one pull request. It's also much less admin for a small team.

**But isn't that a "monolith"?** No. *Living in the same building* is different from *being one person*. The rules (in [ADR-0003](../docs/adr/0003-monorepo.md)) keep the services independent:

- Each service has its own dependencies, its own Dockerfile and its own database password.
- Services **never import each other's code**. They only share *contracts* (the agreed "menu" of requests and answers).
- Automatic checks only test the service you changed.

---

## 2. Git and the Pull Request (PR) workflow

| Word | Plain meaning |
|---|---|
| **commit** | A saved snapshot of changes with a short message, like a labelled save point in a game. |
| **branch** | A parallel copy where you make changes without touching the official version. |
| **main** | The official version. Protected: nobody changes it directly. |
| **pull request (PR)** | "I made changes on my branch, please review them and merge them into main." This is where you review. |
| **merge** | Accepting the PR, so the changes become part of main. |
| **CI** | Robots (GitHub Actions) that automatically check every PR. They show a green ✓ or red ✗. |

The flow for every phase:

```mermaid
flowchart LR
    A[Create branch<br/>chore/phase-0-foundation] --> B[Make commits]
    B --> C[Open Pull Request]
    C --> D{CI checks}
    D -- red ✗ --> B
    D -- green ✓ --> E[Teammate reviews<br/>+ runs it]
    E -- questions --> B
    E -- approve --> F[Merge into main]
```

### Commit messages have a format: "Conventional Commits"

Every commit message looks like `type(scope): what changed`, for example:

- `feat(order): add outbox relay` (a new feature in the order service)
- `fix(payment): handle timeout` (a bug fix)
- `docs(adr): add monorepo decision` (documentation only)

A tool called **commitlint** rejects messages that don't follow this format. Why bother? The assignment grades "meaningful commits". With this format, anyone can scan the history and see what happened in each step.

---

## 3. Docker and Docker Compose

**Docker** packages a program together with everything it needs into a **container**: a standardized portable cubicle that runs the same on every laptop. Without Docker, each of us would have to install PostgreSQL, MongoDB, Redis and RabbitMQ by hand, in slightly different versions, and "it works on my machine" problems would follow.

**Docker Compose** starts several containers together from one recipe file, `docker-compose.yml`. One command brings up the whole set.

What's in our recipe right now (infrastructure only):

| Container | What it is | Bookshop analogy |
|---|---|---|
| `postgres` | PostgreSQL database server with 3 databases: `user_db`, `order_db`, `payment_db` | A filing cabinet with 3 locked drawers |
| `mongo` | MongoDB database server with 2 databases: `product_db`, `notification_db` | A second cabinet with 2 locked drawers |
| `redis` | Very fast in-memory cache | A "most asked questions" sticky-note board next to the bookshelves |
| `rabbitmq` | Message queue | The inbox tray between desks |
| `mailpit` | Fake email server with a web inbox | A mailbox that catches all letters so nothing is really sent |

### "Database per service" made light: the locked drawers

Each service gets **its own database and its own key** (username + password). The User service's key opens `user_db` and nothing else. Running one cabinet with locked drawers, instead of five separate cabinets, saves a lot of memory on our 16 GB laptops. The rule "nobody reads another desk's drawer" still holds.

This phase **proves** the locks work with an automatic check (`make verify`). It tries every key on every drawer:

- ✅ `user_svc` can create a table in `user_db`
- ✅ `user_svc` is **refused** when it tries to open `order_db`, `payment_db` or the admin database
- ✅ a wrong password is refused
- ✅ the same for the MongoDB users, plus "they can't even *see* the other database's name"
- ✅ Redis refuses anyone without the password
- ✅ the RabbitMQ and Mailpit web pages answer

Result on the lead's machine: **38 passed, 0 failed**, including a run from completely empty databases.

> 💡 **A lesson from building this:** the first version of the check said "wrong password refused ✗". That wasn't a broken lock. The test had come in through the *back door*: the database trusts connections from inside its own container without asking for a password. Real services never use that door, so the test was changed to use the same door the services will use. Afterwards the wrong password was correctly refused. This is exactly why we **verify by running**, and why a check must fail for the *right reason*: the script now also checks the error message.

---

## 4. Other things added in this phase (one line each)

| File | What it's for |
|---|---|
| `Makefile` | Short commands: `make up`, `make verify`, `make help`. Later phases fill in the rest. |
| `.env.example` | Template of settings and local-only passwords. Copied to `.env`, which is **never** committed. |
| `CLAUDE.md` | The rulebook: naming, ports, error format, money in cents, time in UTC, etc. The AI reads it at the start of every session. |
| `docs/adr/0001…0003` | "Architecture Decision Records": *why* we chose what we chose. |
| `docs/runbooks/setup.md` | How to install the tools on macOS, Windows and Linux. |
| `docs/references.md` | Sources we used + our **AI-usage disclosure** (required for academic honesty). |
| `.github/workflows/ci.yml` | The CI robots: check docs formatting, scan for leaked passwords (**gitleaks**), check commit messages. |
| `.github/dependabot.yml` | A robot that proposes version updates every week. |
| `.github/pull_request_template.md` | The form every PR fills in, including **"How to test this"** for you. |

---

## 5. See it working yourself

You need Docker Desktop running (8 GB RAM in its settings) and the repo cloned. Then in a terminal, inside the project folder:

```bash
make up       # starts the 5 containers, waits until they are healthy
make ps       # every line should say "(healthy)"
make verify   # the lock test — last line should be "Result: 38 passed, 0 failed"
```

Then open in your browser:

- **RabbitMQ**: <http://localhost:15672> (username/password: `RABBITMQ_USER` / `RABBITMQ_PASSWORD` in the `.env` file). Empty for now. Queues appear in Phase 6.
- **Mailpit**: <http://localhost:8025>. An empty inbox. Emails arrive here from Phase 6.

When done: `make down` (stops everything, keeps data) or `make clean` (also wipes the data).

**If `make up` says "port is already allocated" / "address already in use":** another program on your laptop already uses that port. Open `.env` and change the matching number, e.g. `POSTGRES_PORT=15432`, then `make up` again. (This happened on the lead's laptop too, because it already had databases installed.)

---

## 6. Reviewing the Phase 0 PR: your checklist (Teammate A)

1. **Purpose:** the PR description says Phase 0 and has a "How to test" section.
2. **CI is green:** Markdown & YAML lint, Secret scan (gitleaks) and Conventional Commits all show ✓.
3. **Run it:** follow section 5 above. Do you get 5 × healthy and "38 passed, 0 failed"?
4. **No secrets:** in "Files changed" there is a `.env.example` but **no `.env`** file. The passwords in `.env.example` are obviously local placeholders (`local-…-pw`).
5. **Learning notes** are tracked from milestone M1 onward. Check examples for secrets before committing.
6. **Folder layout matches** ROADMAP §6 (the tree in section 1 above).
7. **Docs:** README has a quick start; `docs/runbooks/setup.md` covers your operating system; ADRs 0001–0003 exist.
8. **ROADMAP §13** shows Phase 0 progress.
9. **Commit messages** follow `type(scope): message`.
10. **Questions worth asking as PR comments**, e.g. *"Why one Postgres server for three services instead of three servers?"* or *"Why are the ports bound to 127.0.0.1?"* (Answer: so other devices on the café Wi-Fi can't reach our databases.)

---

## 7. How you'd prompt an AI to build something similar

For your own practice project (e.g. a cinema booking app):

> "I'm starting a microservices project with these services: … Create the repository foundation only — no service code yet. I want: a monorepo folder layout, a docker-compose.yml with one PostgreSQL server where each service has its own database and its own user that cannot access the others, healthchecks for every container, a .env.example with placeholder passwords, a Makefile with `up`, `down`, `verify`, and a script that **proves** each database user can only access its own database. Plan first and show me the plan. Then run it and show me the verification output."

Then ask the follow-ups that matter:

- *"How did you prove the isolation? Could your test pass even if the database were down?"* (A good test fails for the *right* reason.)
- *"Which files must never be committed, and how is that enforced?"*
- *"Explain each container in the compose file in one line."*

## 8. What's next

**Phase 1 — Design & Contracts** (reviewer: Teammate B). We write down *every* interface before building: architecture diagrams, the API "menus" (OpenAPI), the service-to-service contracts (gRPC `.proto` files), the event formats and the database designs.
