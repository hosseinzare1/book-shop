# Phase 2 — User Service (plain-English notes)

> For Mahdieh and Parisa. You don't need to read code to follow this.

## What was built

The **User Service** is the part of BookShop that knows who you are. It handles:

- **Sign up** (`POST /auth/register`) and **log in** (`POST /auth/login`).
- **Staying logged in** (`POST /auth/refresh`) and **logging out** (`POST /auth/logout`).
- **Your profile** (name, phone), **changing your password**, and your **shipping addresses** (up to 10).
- **Admin tools**: list users, search them, and promote a customer to admin (or back).

It runs on port **4001**, stores its data in its own PostgreSQL database `user_db`, and sends a "someone registered" message to RabbitMQ so that the Notification Service (Phase 6) can send a welcome email.

## Key ideas, explained

### What is a "service"?

A small program with **one job**, **its own database**, and a **public contract** (its API). Other parts of the system may only talk to it through that contract, never by reading its database. If the User Service crashes, the book catalog still works. That independence is the point of microservices.

### Passwords: never stored, only "fingerprinted"

We never store your password. We store an **argon2id hash**, a one-way fingerprint. To check a login, we hash what you typed and compare. argon2id is deliberately slow and memory-hungry (about 19 MB per check), so an attacker who steals the database can't try billions of guesses. The OWASP security guide recommends it.

The login also gives **the same answer** ("email or password is incorrect") for a wrong email and a wrong password, and takes the same time. Otherwise an attacker could find out which emails have accounts.

### Tokens: the "wristband" model

After login you get two things:

| | Like… | Lives | Stored by us? |
|---|---|---|---|
| **Access token** (a JWT) | a festival wristband: shows who you are and your role | 15 minutes | No. Anyone with the public key can check it |
| **Refresh token** | a ticket to get a new wristband | 7 days | Only its fingerprint (SHA-256) |

The access token is **signed** with a private key that only the User Service has (RS256). Every other service checks the signature with the matching **public key**. So they don't have to ask the User Service on every request, and the shop keeps working even if the User Service is down for a moment.

Every refresh **swaps** the old refresh token for a new one ("rotation"). An old one can never be used twice. Logging out or changing your password cancels them.

Trade-off: if an admin changes your role, it takes effect at your next refresh (≤ 15 min), because your current wristband still says the old role.

### Errors everyone can translate

Every error looks the same (a standard called **RFC 9457**):

```json
{ "type": "https://bookshop.example/problems/email-taken", "title": "Email already registered", "status": 409, "requestId": "…" }
```

The website looks at `type` (and, for form errors, each field's `code` such as `invalid_format`) and shows a **Persian** message. The API itself stays in English.

### The "blueprint"

This service is the **template** for the other NestJS services (Product, Order, Notification). They will copy the same building blocks:

- **Logs** as one JSON line per event, each with a `requestId` so one request can be followed through the system.
- **Health checks**: `/health/live` ("I'm running") and `/health/ready` ("my database answers"). Kubernetes uses these to restart or route around a broken copy.
- **Metrics** at `/metrics` (how many requests, how fast, how many errors) for Prometheus and Grafana (Phase 11).
- **Security by default**: every route needs a valid token unless it's explicitly marked public.

## How to see it working yourself

1. Start everything: `make up` (first time: a few minutes to build). Then `make verify`. You should see `48 passed, 0 failed`.
2. Open the live API docs: <http://localhost:4001/docs>. Click **POST /auth/register → Try it out**, choose the server `http://localhost:4001`, and send:

   ```json
   { "email": "you@example.com", "password": "a-long-password", "fullName": "Your Name", "phone": "+989121234567" }
   ```

   You get `201` and two tokens.
3. Click **Authorize** (top right), paste the `accessToken`, then try **GET /users/me**.
4. Send the same registration again: you get `409` with `email-taken`.
5. See the welcome message waiting for the Notification Service: RabbitMQ UI <http://localhost:15672> → Exchanges → `bookshop.events` (no queue is bound yet, so it shows the publish rate only).
6. Admin: log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your `.env` and try **GET /admin/users**.

## What to check when reviewing the PR

- **How to test** in the PR description works for you, step by step.
- No real secrets: only `.env.example` placeholders. The JWT keys are in `.secrets/`, which git ignores.
- `docs/api/openapi/user.yaml` is now **generated** from code. It should still list the same endpoints as the Phase 1 design.
- The deviations from the design are written down in `docs/adr/0012-nestjs-service-blueprint.md` (e.g. readiness doesn't depend on RabbitMQ).
- CI checks on the PR are green (lint, tests, Docker build).

## How you would prompt an AI to build something similar

> "Build a NestJS service for user accounts with PostgreSQL (Prisma). Follow the OpenAPI contract in `<file>` exactly. Hash passwords with argon2id. Issue RS256 JWT access tokens (15 min) and opaque refresh tokens stored as SHA-256 hashes, rotated on every refresh. Return all errors as RFC 9457 problem+json with these slugs: `<list>`. Add JSON logs with a request ID, `/health/live`, `/health/ready`, `/metrics`. Write unit tests and integration tests against a real database with Testcontainers, aim for ≥ 70% coverage, and prove it works by running it in Docker Compose and calling it with curl. Show me your plan before writing code."

Good prompts name the **contract**, the **security rules**, and **how to prove it works**. Then always check the evidence yourself.
