# Phase 1 — Architecture, Contracts & Data Design (plain-English notes)

> For: Parisa and Mahdieh. No coding knowledge needed.
> Read [README.md](README.md) and [phase-00-foundation.md](phase-00-foundation.md) first if you haven't.

## What was built, in one sentence

Before writing any service, we wrote down **exactly how every part of the shop talks to every other part** (the "contracts"), drew the architecture, designed every database, and recorded *why* we chose each technology. This is the whole of Part 1 of the assignment (10%).

No running service exists yet. Phase 1 is a **blueprint**: like an architect's drawings and the agreed list of what each room is for, before the builders arrive.

## Why "design first"?

Five services will be built separately (and two of them partly by you). If each builder guessed how the others work, nothing would fit. A **contract** is a written promise: "If you send me *this*, I answer *that*." Once it is written and agreed, Hossein can build Order Service while Mahdieh builds the payment simulator, and both are sure they will fit together.

Real-life analogy: a restaurant's **menu** is a contract between guests and the kitchen. The guest doesn't need to know how the kitchen works; the kitchen doesn't need to know who the guest is. They only need to agree on the menu.

## The three kinds of contract (and when we use each)

| Kind | Analogy | Used for in BookShop | File |
|---|---|---|---|
| **REST API** (OpenAPI) | Ordering at a counter: you ask, you wait, you get an answer | Browser / web app → services: "list books", "place an order" | `docs/api/openapi/*.yaml` (one per service) |
| **gRPC** (protobuf) | An internal phone line between two departments, with a fixed script | Order → Product ("reserve 2 copies"), Order → Payment ("charge this card") | `proto/product/v1/product.proto`, `proto/payment/v1/payment.proto` |
| **Events** (AsyncAPI, RabbitMQ) | Dropping a note in someone's inbox tray: you don't wait for them | Order → Notification ("order confirmed, please email the customer") | `docs/api/asyncapi.yaml` |

**Why not REST everywhere?** REST is perfect for the outside world (browsers understand it, Swagger UI shows it). Inside, gRPC gives us a typed contract that works the same in TypeScript (Order) and Go (Payment), plus built-in deadlines ("answer within 2 seconds or I give up").

**Why events for emails?** The customer must not wait while we talk to the email server, and a broken email server must never cancel an order. So Order drops an event into RabbitMQ and moves on; Notification picks it up when it can.

## What's in each place (with BookShop examples)

### 1. API specs — `docs/api/`

- **`docs/api/README.md`** is the most useful page for you: the rules every API follows.
  - Money: `{ "amountMinor": 4500000, "currency": "IRR" }` = 4,500,000 **rials**. The website shows **Toman** (÷ 10 → 450,000 Toman).
  - Errors always look the same (`problem+json`) and carry **stable codes**, e.g. `type: …/out-of-stock`, or a field error `code: too_large`. The Persian website turns those codes into Persian messages. (Parisa: this is how your forms will show "قیمت باید بیشتر از صفر باشد" next to the right field.)
  - The **test card numbers** that decide what the payment simulator does (Mahdieh: this is your table — it's final now).
- **The five OpenAPI files** list every endpoint, every field and its rules, example requests and every possible error.

### 2. gRPC contracts — `proto/`

Two small files. Each "rpc" line is one internal call, with comments explaining when it fails and whether a retry is allowed. Example: `ReserveStock` either reserves *all* books of an order or none, and calling it twice for the same order is harmless ("idempotent").

### 3. Events — `docs/api/asyncapi.yaml`

Six events (`user.registered`, `order.confirmed`, `order.payment_failed`, `order.shipped`, `order.delivered`, `order.cancelled`), the "envelope" every event has (`id`, `type`, `source`, `time`, `correlationId`, `data`), and the queues: main queue → retry queue (wait 30 s) → dead-letter queue after 5 failures.

### 4. Diagrams — `docs/architecture/`

- **C4 diagrams** (`c4.md`): level 1 = "BookShop and the outside world", level 2 = "the boxes inside BookShop and the arrows between them".
- **Deployment** (`deployment.md`): how the same boxes run on Minikube and in the cloud.
- **Sequence diagrams** (`sequences.md`): step-by-step stories, e.g. what happens when a card is declined, or when the Payment Service is down and the **circuit breaker** opens (like a fuse that trips so the whole house doesn't burn).
- **`services.md`**: one section per service — what it does, what data it owns, what it sends and receives.
- **`README.md`**: the table of **changes from the ROADMAP**, with reasons.

GitHub draws these diagrams automatically when you open the file. PNG/SVG copies are in `img/` for the report.

### 5. Databases — `docs/database/`

**SQL vs NoSQL, the BookShop way:**

| Question | SQL (PostgreSQL) | NoSQL (MongoDB) |
|---|---|---|
| Shape of the data | Fixed columns, like a spreadsheet with strict rules | Flexible "documents", like a folder of forms where each form can have extra fields |
| Strength | Rules the database itself enforces (unique email, "no payment without an order row"), transactions over several tables | Reading one whole thing in one go, built-in text search, flexible fields |
| We use it for | **Users** (unique email), **Orders** (status change + event saved together), **Payments** (never charge twice) | **Books** (1–n authors, optional fields from Open Library, search), **Notifications** (different shapes, auto-delete after 90 days) |

**One server, separate locked drawers:** we run one PostgreSQL and one MongoDB server, but each service has its own database and its own key. `make verify` proves no service can open another's drawer.

### 6. Decisions — `docs/adr/0004` … `0011`

One short page per big decision: the problem, what we chose, what else we considered and why not. New in this phase: **ADR-0011, Persian website**: the website and emails are Persian (right-to-left, Jalali dates, Toman), but code, APIs and logs stay English.

## How to see it working

1. `git fetch && git switch feat/phase-1-design`
2. `make up` — wait until all containers say *Healthy*.
3. Open **<http://localhost:8081>** (Swagger UI). Use the **"Select a definition"** box at the top right to switch between the 5 services. Click an endpoint (e.g. Order Service → `POST /orders`) to see the example request and every possible error. ("Try it out" won't work yet — the services are built in Phases 2–6.)
4. On GitHub, open `docs/architecture/sequences.md` in the PR's branch: the diagrams appear as pictures.
5. Optional checks (they only need Docker): `make lint-api` and `make proto` should end without errors.

## What to check when reviewing this PR

You are not checking YAML syntax (the tools do that). Check that the design **makes sense to you**:

- [ ] Read `docs/architecture/sequences.md` → "Checkout — payment declined". Does the story match what you'd expect a shop to do?
- [ ] Mahdieh: in `docs/api/README.md` → *Test payments* and in `docs/api/openapi/payment.yaml`, do the card table and the simulation modes match your brief (`docs/team-tasks/mahdieh-payment.md`)?
- [ ] Parisa: in Swagger UI → Product Service (`POST /books`, `PATCH /books/{bookId}/stock`) and Order Service (`GET /admin/orders`, `PATCH /admin/orders/{orderId}/status`) — is every field your admin pages need there? Do the order statuses match the buttons table in your brief (P5)?
- [ ] `docs/architecture/README.md` → "Changes from the ROADMAP": does each reason make sense?
- [ ] The PR's **Evidence** section shows the lint tools and `make verify` passing.

## Words you met in this phase

| Word | Meaning |
|---|---|
| **Contract** | Written agreement on how two parts talk (requests, answers, errors) |
| **OpenAPI / Swagger** | Standard format for describing REST APIs / the web page that displays them |
| **Protobuf / gRPC** | Compact, typed format for internal calls / the system that carries them |
| **AsyncAPI** | Like OpenAPI, but for events and queues |
| **Idempotent** | Doing it twice has the same effect as doing it once (safe to retry) |
| **Saga** | A multi-step process across services where each step has an "undo" (e.g. release stock if payment fails) |
| **Outbox** | Saving "an event to send" in the same database transaction as the change, so it can never get lost |
| **Dead-letter queue (DLQ)** | Where messages go after failing too many times, so a human can look |
| **ADR** | Architecture Decision Record — one page explaining one decision |
| **RTL** | Right-to-left text direction (Persian, Arabic) |

## How you would prompt an AI to build something similar

> Design the contracts for a small microservice system before writing code. The services are X, Y, Z (describe each in one line). For every external API write an OpenAPI 3.1 file with examples and RFC 9457 errors that carry stable error codes; for internal calls write .proto files and lint them with buf; for events write an AsyncAPI file with the queues and retry rules. Draw C4 and sequence diagrams in Mermaid, design each service's database and explain SQL vs NoSQL per service, and write one ADR per decision. Ask me questions about anything the requirements don't settle (currency, language, how payment details flow) before writing files. Then run the linters and show me the output.

Tips: give the AI your requirements document, ask it to **show a plan and ask questions first**, and insist that it **runs the linters** instead of saying "this should be valid".
