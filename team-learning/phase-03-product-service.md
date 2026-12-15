# Phase 3 — Product Service (the book catalog)

> For the whole team, no coding background needed.

## What was built

The **Product Service** is the shop's catalog. It knows every book: title, authors, description, price, how many copies are in the warehouse, and which category it belongs to. It does three jobs:

1. **Browsing for customers** (REST, public): search books by words ("harry potter"), filter (category, author, price range, "only in stock"), sort (relevance, newest, title, price) and page through results. It also lists the 10 categories with Persian names.
2. **Catalog management for admins** (REST, needs an admin login): add, edit and delete books, and add or remove copies.
3. **Stock for checkout** (gRPC, only for Order Service): "hold 2 copies of Dune for order X", "order X is paid, the copies are sold", "order X failed, put the copies back".

The catalog is filled with about **300 real books from Open Library** (an open, free book database). We downloaded them once with a script and saved them in the repository, so the demo never depends on Open Library being online. Prices (in rials) and stock are made up by the script.

## The ideas behind it

### MongoDB documents

User Service stores data in **tables** (PostgreSQL). Product Service uses **MongoDB**, which stores each book as one **document**: a JSON-like record that can hold lists (several authors, several categories) and nested parts (`price: { amountMinor, currency }`, `stock: { available, reserved }`). A book naturally looks like that, so the document model fits better than splitting it into several tables.

### Indexes and search

An **index** is like the index at the back of a book: it lets the database jump to the right records instead of reading all of them. We have indexes for ISBN (also guarantees no two books share an ISBN), slug, category + price, author, price and date.

The **text index** powers search. It splits titles, authors and descriptions into words, reduces words to their stem ("adventures" → "adventur") and gives each field a weight: a match in the title counts 10×, in the authors 5×, in the description 1×. That is how "hobbit" ranks *The Hobbit* above a book that only mentions a hobbit in its description.

### Caching with Redis

Most visitors look at the same popular pages. Instead of asking MongoDB every time, the service keeps a copy of the answer in **Redis** (a very fast in-memory store) for a short time. This is called **cache-aside**: look in the cache first; if it's not there (a "miss"), ask the database and store the answer in the cache for the next visitor (a "hit").

The hard part is never showing **stale** data:

- When an admin changes a book, or its stock changes, that book's cached page is deleted at once.
- For search pages we use a trick: every cached page's name contains a **generation number**. Any admin change increases the number, so all old pages are instantly ignored (they expire by themselves after 30 s).

**What if Redis breaks?** The shop must keep working. Every Redis call has a 100 ms time limit. After 5 failures in a row a **circuit breaker** "opens" (like a fuse) and the service stops trying Redis for 10 seconds, going straight to MongoDB. Then it tries once more. Customers notice nothing except slightly slower pages. A test switches Redis off in the middle of the run to prove it.

### Atomic updates: why we can never sell the same copy twice

Imagine 50 customers clicking "buy" on the last 10 copies at the same moment. A naive program does "read stock → it says 10 → subtract 1 → save" and several customers may read the same "10" before anyone saves, so we sell more than we have (**overselling**).

We use an **atomic conditional update** instead: one single database command that says "subtract 1 copy **only if** at least 1 is available". MongoDB runs the check and the change as one indivisible step, so it is impossible for two orders to take the same copy. Our concurrency test fires exactly that scenario: 50 orders at once for 10 copies. Exactly 10 succeed and 40 get "out of stock", every time.

### Reservations, idempotency and the sweeper

Checkout happens in steps (Phase 5 builds Order Service):

1. **Reserve**: the copies move from "available" to "reserved" while the customer pays.
2. **Commit**: payment succeeded, the copies are sold.
3. **Release**: payment failed or the order was cancelled, the copies go back to "available".

Networks are unreliable: Order Service may send "reserve" twice if the first answer got lost. **Idempotent** means doing it twice has the same effect as doing it once. Every call is identified by its order ID, so the second "reserve" just says "already reserved". It never holds the copies twice.

If an order has 3 books and the 3rd is out of stock, the first two are put back immediately (**all or nothing**).

And if Order Service crashes and never says "commit" or "release"? A **sweeper** runs every minute and releases reservations older than 5 minutes, so copies are never stuck forever.

### REST vs gRPC

Customers and the admin panel talk to the service with **REST** (normal web requests with JSON, like any website API). Order Service talks to it with **gRPC**: a faster, strictly typed way for services to call each other, described by a contract file (`product.proto`). Phase 5 will use it from the Order Service.

## How to see it working

```bash
make up        # starts everything and loads the 300 books
make verify    # all checks should say PASS
```

Then open:

- <http://localhost:4002/docs>: interactive API page. Try `GET /books` with `q=harry` or `category=fantasy`.
- <http://localhost:4002/categories>: the 10 categories with Persian names and book counts.
- <http://localhost:4002/metrics>: look for `cache_requests_total` (hits and misses) and `stock_operations_total`.

## What to check when reviewing the PR

- The PR description shows the test results, especially **"50 orders race for 10 copies: exactly 10 win"**.
- `make up` and `make verify` pass on your machine (all PASS).
- A search and a filter with curl return sensible books.
- `docs/adr/0013-…` explains the design and its known limits in plain words.
- No passwords or keys are committed (only `.env.example`).
- `scripts/seed/books.json` contains real books and Open Library is credited in `docs/references.md`.

## How to prompt an AI to build something similar

> "Build a catalog microservice in NestJS with MongoDB (Mongoose) and Redis, following the structure of `services/user-service`. Use the OpenAPI file X and the proto file Y as the contract. Stock changes must use atomic conditional updates (`$inc` with a filter `available >= qty`) and be idempotent by order ID, with a reservation document per order and a sweeper for expired reservations. Add a Redis cache-aside for single items and the first search pages, with a 100 ms timeout and a circuit breaker so the service works when Redis is down. Write a Testcontainers concurrency test proving stock can't be oversold. Show me the plan first, then verify everything by running it."

The important parts of that prompt: point to the **existing pattern to copy**, give the **contract**, name the **dangerous case** (overselling, Redis down) and ask for a **test that proves it**, and require the AI to **run** things rather than just write them.
