# BookShop — Team Learning Guide (start here)

> Start with the [M1 handoff](../docs/team-tasks/m1-handoff.md). These notes are versioned with BookShop. Each describes the project at the time of that phase. Use the [current quick start](../README.md#run-locally-with-docker-compose) for today's stack. Since Phase 7 the website and all APIs are on port 8000; links to ports 4001–4005 in older notes need `make debug-ports` first.
>
> Goal: you don't need to write code line by line. You need to **understand how a system like this is put together** well enough to **direct an AI to build, run, debug and explain it** — and to judge whether its output is right.

**Your role in this project:** Hossein builds most of the system with Claude Code. Each of you also **owns one real part** and builds it with Cursor, inside code that already works:

- **Mahdieh: Track M, payment simulation & API** (Go). You make the Payment Service fail on purpose in controlled ways, which is how we demonstrate retries and circuit breakers. Brief: `docs/team-tasks/mahdieh-payment.md`.
- **Parisa: Track P, admin panel Books & Orders** (Next.js). You build the pages an admin uses to manage the catalog and ship orders. Brief: `docs/team-tasks/parisa-admin-panel.md`.

Your tracks start once the "initial version" is ready (Milestone M1; for Parisa, after Phase 8a). Until then: do the warm-up task (M0 / P0) and read these notes so the code makes sense when you get there. The workflow is in `docs/team-tasks/README.md` (in the repo); the rules Cursor follows are in `AGENTS.md`.

After each phase, a new note `phase-XX-<name>.md` appears here explaining what was built, how to see it working, and what to check when reviewing that phase's PR. Read them in order (Phase 8 has four notes: `phase-08-frontend.md`, `phase-08b-storefront.md`, `phase-08c-account-and-admin.md` and `phase-08d-redesign.md`).

---

## 1. The big picture in one story

Imagine a real bookshop that grew too big for one person:

| Real shop | Our system | Technical name |
|---|---|---|
| Front door & receptionist who checks your membership card | **Kong** | API Gateway |
| Membership desk (sign up, ID cards) | **User Service** | Authentication service, issues JWTs |
| Bookshelves & stock room | **Product Service** | Catalog service |
| Checkout counter that coordinates everything | **Order Service** | Orchestrator (saga) |
| Card machine | **Payment Service** | (simulated) payment processor |
| Clerk who sends "your order is ready" letters | **Notification Service** | Async consumer |
| Inbox tray where notes are dropped for the clerk | **RabbitMQ** | Message queue |
| Each desk's own locked drawer in two shared filing cabinets | **PostgreSQL / MongoDB** | Database per service (own database + own key, shared server) |
| Security cameras & alarm | **Prometheus / Grafana / alerts** | Monitoring & alerting |
| Building where all desks sit, with a manager who replaces sick staff | **Kubernetes** (on a laptop: Minikube; the public demo uses Docker Compose on one server) | Container orchestrator |
| Standardized portable office cubicles | **Docker containers** | Containerization |
| Factory line that checks new cubicles in a test building, then installs them in the real one | **GitHub Actions** | CI/CD |

**Why split into desks (microservices) instead of one person doing everything (monolith)?**

- Each desk can be **scaled** separately (more shelf staff during a sale, not more card machines).
- If the letter clerk is sick, **people can still buy books** (failure isolation).
- Each desk can use the **best tools** for its job (most of ours use NestJS/TypeScript; the payment desk uses Go — and they still work together because they agree on a written contract).
- The price: desks must **communicate** reliably, which is what most of this assignment is about.

---

## 2. Follow one order through the system

This describes the planned system. Since Phase 8b you can run all of it on the website, except the dashboards (Phase 11).

1. You click **"Buy"** in the browser. The request goes to **Kong**, which checks your token (your "membership card", a JWT).
2. Kong forwards it to the **Order Service**.
3. Order asks **Product** (over **gRPC**, a fast phone line between services): "What do these books cost? Please reserve 2 copies."
4. Order asks **Payment** (gRPC): "Charge 4,500,000 rials." If Payment is slow or down, Order **retries** a few times, and if it keeps failing, a **circuit breaker** "trips" like a fuse so we stop hammering a broken service.
5. If payment fails, Order **undoes** the reservation (a **compensation** — this pattern is called a **saga**).
6. If payment succeeds, Order saves "CONFIRMED" **and** a note "send confirmation email" in its database **in one step** (the **outbox** — so we never lose the note).
7. A background worker posts that note to **RabbitMQ**. You already got your "Order confirmed" response — you don't wait for the email.
8. **Notification** picks up the message, sends an email (on a laptop we catch it in **Mailpit**, a fake inbox; on the public version a real email arrives) and an SMS (mocked). If sending fails it retries later; after several failures the message goes to a **dead-letter queue** for humans to look at.
9. Meanwhile **Prometheus** records numbers (requests, errors, latency) from every service; **Grafana** draws them; alerts email us if something breaks.

If you can retell this story in your own words, you understand 80% of the architecture.

---

## 3. Vocabulary you'll hear every day

| Term | One-line meaning |
|---|---|
| **API** | The "menu" a service offers: what you can ask and what you get back. |
| **REST** | APIs over HTTP using URLs + verbs (`GET /books`, `POST /orders`). Used by browsers. |
| **OpenAPI / Swagger** | A file that formally describes a REST API; Swagger UI turns it into a clickable web page. |
| **gRPC / Protobuf** | Fast, strictly-typed service-to-service calls; the contract is a `.proto` file. |
| **Message queue** | A mailbox between services so they don't have to wait for each other. |
| **Event** | A fact that happened (`order.confirmed`), published for whoever cares. |
| **JWT** | A signed digital ID card. Services verify the signature instead of calling the User Service every time. |
| **Database per service** | Each service owns its data; others must ask through its API. |
| **SQL vs NoSQL** | Tables with strict relations (PostgreSQL) vs flexible JSON-like documents (MongoDB). |
| **Container / Image** | A packaged app with everything it needs / the recipe-snapshot it's started from. |
| **Docker Compose** | Start many containers on your laptop with one command. |
| **Kubernetes (K8s)** | Runs containers across machines, restarts failed ones, scales them. Pod, Deployment, Service, Ingress are its building blocks. |
| **Ingress / Gateway** | The single public entrance that routes requests to the right service. |
| **HPA** | Kubernetes feature that adds/removes copies of a service based on load. |
| **Retry / Timeout / Circuit breaker** | Try again / don't wait forever / stop calling something that's clearly broken. |
| **Idempotency** | Doing the same request twice has the same effect as once (no double charge!). |
| **CI / CD** | Automatically test every change / automatically deliver it to the environment. |
| **Metrics / Logs / Traces** | Numbers over time / text records of events / the path of one request across services. |
| **Load test (k6)** | Simulate many users to see how the system behaves under pressure. |

---

## 4. How to build things like this with AI (the actual skill)

This is how Hossein builds BookShop with Claude Code, and how you build your track with Cursor. The loop is the same with any good AI agent.

### 4.1 The working loop

1. **Understand the goal** — read the phase in `ROADMAP.md`. Ask your agent: *"Explain task M1 to me like I'm new to Go. What will exist when it's done?"*
2. **Plan before code** — ask for a plan first (plan mode). Read it. Ask "why" for anything unclear. A good plan lists files, steps and how it will be verified.
3. **Small steps** — one service / one feature at a time. Commit after each working step.
4. **Verify by running, not reading** — "Run the tests", "start it with docker compose and show me the output", "call the endpoint with curl". If it wasn't run, it isn't done.
5. **Ask for explanations** — *"Explain what you just changed and why, in 5 bullet points."* *"Draw a Mermaid diagram of this flow."*
6. **Review like a manager, not a programmer** — Does it match the roadmap? Are there tests? Did tests actually run and pass? Are secrets kept out of git? Is the README updated?

### 4.2 Prompt patterns that work

- **Context first:** *"Read AGENTS.md and task P2 in docs/team-tasks/parisa-admin-panel.md before doing anything."* (Each task in your brief has a ready-made agent prompt.)
- **Clear definition of done:** *"Done means: Grafana shows data from all 5 services and the ServiceDown alert fires when I stop payment-service."*
- **Constraints:** *"Don't change the API contracts in docs/api. Use the existing Go blueprint."*
- **Debugging:** paste the **exact** error and what you ran: *"I ran `make k8s-deploy` and got this: <error>. Find the root cause, explain it, then fix it."*
- **Learning mode:** *"Before you write the manifest, tell me what each field does in one line."*
- **Checking yourself:** *"What could be wrong with what you just did? What did you not verify?"*

### 4.3 Red flags in AI output

- Says "done" but never ran tests or commands.
- Tests that were changed so they pass instead of fixing the code.
- Passwords/keys written into files that will be committed.
- Big unrelated changes you didn't ask for.
- Confident explanations that contradict what you see on screen — trust the screen.

---

## 5. Checking a pull request (yours before you submit it, or anyone's)

Hossein reviews and merges your PRs, but go through this list on your own PR before asking him. You're not checking every line of code. You're checking that the change **does what the roadmap says, is proven to work, and is safe**. Open the PR on GitHub and go through this list:

1. **Purpose:** read the PR description. Which roadmap phase/tasks does it cover? Does it say how to test it?
2. **Checks are green:** at the bottom of the PR, all CI checks pass (green ✓). If one is red, open it and paste the error into an AI chat: *"Explain this CI failure in simple terms."*
3. **Tests exist:** the "Files changed" tab includes test files (`*.spec.ts`, `*_test.go`, `tests/…`) for the new behaviour.
4. **Run it yourself:** pull the branch and follow the PR's "how to test" steps (usually `make up`, then a URL or command). Does it behave as described?
5. **Docs updated:** README / runbooks / ROADMAP progress changed if behaviour or setup changed.
6. **No secrets:** no passwords, keys or tokens in the changed files (`.env.example` with placeholder values is fine).
7. **Nothing unexpected:** big changes in unrelated folders deserve a question.
8. **Ask "why" questions** as PR comments — e.g. *"Why does this retry 3 times and not 5?"* Good answers belong in the docs; that improves the project too.

Approve when everything holds; otherwise leave a comment. Questions are a valid review.

---

## 6. Your learning path (matches the roadmap)

| When | Read / do | Hands-on exercise |
|---|---|---|
| Now (Phases 0–7) | Sections 1–5 of this guide; `phase-00` … `phase-07` notes as they appear | Warm-up task M0 / P0: install tools + Cursor, `make up`, first PR. Open Swagger UI and explain one endpoint in your own words |
| Phase 4 note (both, **Mahdieh especially**) | `phase-04-payment-service.md`, `services/payment-service/README.md` | Call `ProcessPayment` with `grpcurl` using a success card and the decline card; explain the two results |
| M1 walkthrough (both) | 30–45 min session with Hossein | Place an order through the API and follow it across services |
| **Mahdieh:** Track M | your brief, tasks M1 → M4 | One task per PR; finish with the chaos scripts that make the circuit breaker open |
| Phase 8a note (both, **Parisa especially**) | `phase-08-frontend.md`, `apps/web/README.md` "How to add an admin page" | Read the Admin → Users page code with Cursor: *"Walk me through this page file by file"* |
| **Parisa:** Track P | your brief, tasks P1 → P6 | One task per PR; finish with screenshots of all your pages |
| Phases 6–13 | notes as they appear | Follow the README on your own machine from scratch (reproducibility check); proofread the final report |

**Self-check at the end:** could you, with an AI assistant, plan a *different* system (e.g., a cinema booking app) with the same architecture? You should be able to name the services, choose databases with reasons, decide what is sync vs async, and list the phases. That's the target skill.

---

## 7. Tools to install (all free)

- Git + a GitHub account (send your username to the lead; the repo is private)
- Docker Desktop (give it ≥ 8 GB RAM in settings)
- Cursor (your AI coding agent)
- Node.js + pnpm (both of you: commit hooks; Parisa: the web app)
- Go + `grpcurl` (Mahdieh)

Exact versions and install commands are in `docs/runbooks/setup.md` (the **Who** column names you).
