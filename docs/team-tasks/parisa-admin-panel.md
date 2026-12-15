# Track P — Admin panel: Books & Orders (Parisa)

> **Status: Draft.** Hossein finalizes paths, component names and API-client function names at the end of Phase 8a and marks this **Ready**. Start [P0](m1-handoff.md#parisa) now. Wait for Phase 8a to merge before P1.

**Goal:** build the two admin sections the shop runs on. **Books & stock** manages the catalog; **Orders** moves orders through shipping. They appear in the demo video, where an admin restocks a book and ships an order.

**Where:** `apps/web/` (Next.js, TypeScript, React). Hossein's Phase 8a will provide the following.

- admin login and the guard that keeps non-admins out of `/admin/**`,
- the typed API client (functions generated from the services' OpenAPI specs),
- shared components: `DataTable`, form fields (react-hook-form + zod), `StatusBadge`, `ConfirmDialog`, toasts, loading/empty/error states, a helper that turns API errors (`problem+json`) into messages, a money formatter,
- the admin layout with sidebar and placeholder pages for your sections,
- a finished reference page, **Admin → Users**, plus "How to add an admin page" in `apps/web/README.md`.

You build pages from these parts. You don't write auth, API plumbing or new base components; if you need a new shared component, ask Hossein.

**Review:** Hossein. **Tools:** Node.js, pnpm, Docker, Cursor. See [README.md](README.md) for the workflow.

## Background in 5 minutes

- The admin UI never talks to databases. It calls **APIs**: Product Service for books, Order Service for orders, through the web app's server side (the "BFF").
- Money is sent in **Iranian rials**, for example `{ "amountMinor": 4500000, "currency": "IRR" }` = 4,500,000 rials. The site **shows prices in Toman** (rials ÷ 10, so 450,000 Toman) with Persian digits. Always display money with the money formatter, and convert what the admin types (Toman) back to rials (× 10) before sending.
- The site is **Persian and right-to-left**. Labels and messages come from the shared translation files; dates are shown in the Jalali calendar. Book titles and authors stay in English (they come from Open Library).
- API errors come back as `problem+json` with English text and **stable codes** (`type`, and a `code` on each field error, e.g. `too_large`). Never show the English text: the shared error helper turns the codes into Persian messages. The full list is in [`docs/api/README.md`](../api/README.md#errors-rfc-9457-problem-details).
- Orders follow fixed **status rules**: `CONFIRMED → SHIPPED → DELIVERED`, and `CANCELLED` is allowed only from certain states. The server enforces them. The UI shows only the buttons that make sense and displays the server's error if one comes back.
- Run everything against the real services: `make up`, then the web app (exact command in `apps/web/README.md`). Log in with the seeded admin account from `.env`.

## APIs you'll use (confirmed in Phase 8a)

| Purpose | Endpoint |
|---|---|
| List / search books | `GET /books?q=&category=&page=&limit=&sort=` |
| Categories for filters | `GET /categories` |
| Get one book | `GET /books/:id` |
| Create book | `POST /books` |
| Update book | `PATCH /books/:id` |
| Delete book (soft) | `DELETE /books/:id` |
| Adjust stock | `PATCH /books/:id/stock` |
| List orders | `GET /admin/orders?status=&page=&limit=` |
| Order detail + tracking history | `GET /orders/:id` |
| Change status | `PATCH /admin/orders/:id/status` |
| Cancel order | `POST /orders/:id/cancel` |

---

## P0 — Warm-up (any time)

**Goal:** a working machine and your first merged PR.

1. Do the one-time setup in [README.md](README.md).
2. Run `make up` and `make verify`.
3. Add your verified setup to the **Verified setups** table in `docs/runbooks/setup.md` (OS, Docker version, Node version, date).
4. Open the PR with scope `docs` (`docs(docs): add verified setup for Windows`). Request Hossein's review.

**Done when:** the PR is merged.

## P1 — Books list

**Allowed files (provisional):** `apps/web/src/app/admin/books/**`, `apps/web/src/features/admin-books/**`.

**Build:** a table of books with columns cover thumbnail, title, authors, category, price, stock (red badge when 0); search box; category filter; pagination; sort by title or price. Search, filter and page are kept in the URL, so a refresh keeps them. A row click opens the edit page.

**Acceptance criteria**

- [ ] Search "harry" narrows the list; clearing it restores it.
- [ ] Filters and page survive a browser refresh.
- [ ] Loading, empty ("No books match") and error states are shown, using the shared components.

**Agent prompt (Cursor)**

```text
Read AGENTS.md, apps/web/README.md ("How to add an admin page") and task P1 in
docs/team-tasks/parisa-admin-panel.md. Build the admin books list by copying the
pattern of the Admin → Users page: same folder structure, data fetching, DataTable,
URL-based search/filter/pagination, loading/empty/error states. Use only the existing
shared components and API client. Only touch the allowed files. Plan first and show me
the plan.
```

## P2 — Create, edit and delete a book

**Allowed files:** same as P1.

**Build:** one form used for both "New book" and "Edit book": title, authors (several), ISBN, description, categories, publisher, year, language, pages, price (entered in Toman, sent as whole rials = Toman × 10), cover URL. Validation rules match the API (required fields, ISBN format, price > 0). Delete shows a confirmation dialog first (soft delete), then a toast and a return to the list. API validation errors appear next to the right field.

**Acceptance criteria**

- [ ] Creating a book makes it appear in the list (and on the storefront, once Phase 8b is merged).
- [ ] Invalid input shows field errors without a page reload; server errors show as toasts.
- [ ] Deleting asks for confirmation and removes the book from the list.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P2 in docs/team-tasks/parisa-admin-panel.md. Build one book
form for create and edit using the shared form components with a zod schema matching
the Product API, price entered in Toman and sent as rials, server validation errors mapped to
fields, and soft delete with ConfirmDialog. Follow the Users page patterns. Only touch
the allowed files. Plan first.
```

## P3 — Stock adjustment

**Allowed files:** same as P1.

**Build:** an "Adjust stock" dialog, reachable from the list row and the edit page. It shows the current available and reserved stock and accepts a positive or negative change with an optional reason. On success the list updates without a full reload.

**Acceptance criteria**

- [ ] Adding 5 copies updates the stock column immediately.
- [ ] Removing more copies than are available shows the server's error message.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P3 in docs/team-tasks/parisa-admin-panel.md. Add an "Adjust
stock" dialog calling PATCH /books/:id/stock through the existing API client, reachable
from the books list and the edit page, refreshing the data on success and showing API
errors as toasts. Only touch the allowed files. Plan first.
```

## P4 — Orders list

**Allowed files (provisional):** `apps/web/src/app/admin/orders/**`, `apps/web/src/features/admin-orders/**`.

**Build:** a table of orders with columns order number (short id), date, customer email, item count, total, status (`StatusBadge`). Status filter, newest first, pagination, state kept in the URL. A row click opens the order detail.

**Acceptance criteria**

- [ ] Filtering by "PAYMENT_FAILED" shows only failed orders, which is useful in the demo after switching the payment simulator to failure mode.
- [ ] Filters and page survive a refresh.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P4 in docs/team-tasks/parisa-admin-panel.md. Build the admin
orders list following the same patterns as the admin books list you built (DataTable,
URL state, StatusBadge, money formatter). Only touch the allowed files. Plan first.
```

## P5 — Order detail and status actions

**Allowed files:** same as P4.

**Build:** the order page shows items (title, quantity, unit price, line total), totals, customer, shipping address, payment status, and a **tracking timeline** from the status history (status, time, reason). Action buttons appear only when valid:

| Current status | Buttons |
|---|---|
| `CONFIRMED` | Mark shipped · Cancel |
| `SHIPPED` | Mark delivered |
| `PAYMENT_FAILED` | Cancel |
| others | none |

Each action asks for confirmation, calls the API, then refreshes the timeline. If the server rejects a change (for example someone else already changed it), show its message as a toast.

**Acceptance criteria**

- [ ] An order can be moved `CONFIRMED → SHIPPED → DELIVERED` from the UI. Once Phase 6 (notifications) is merged, the customer also receives the matching emails (check Mailpit at `http://localhost:8025`).
- [ ] Cancelling a confirmed order shows `CANCELLED` in the timeline.
- [ ] Invalid buttons never appear.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P5 in docs/team-tasks/parisa-admin-panel.md. Build the admin
order detail page: items, totals, customer, address, payment status, a tracking
timeline from the status history, and action buttons shown only for the valid
transitions in the table, each with ConfirmDialog, an API call, data refresh and
problem+json errors as toasts. Only touch the allowed files. Plan first.
```

## P6 — Polish

**Allowed files:** your two sections only.

**Do:**

- Check every page in three states: loading (slow network in browser dev tools), empty, and error (stop a service with `docker compose stop product-service`).
- Check a narrow window (~375 px wide) and a wide one. Tables scroll or collapse sensibly.
- Use the keyboard only once: can you reach and press every button?
- Take screenshots of each page for the PR (Hossein may use them in the report).

**Acceptance criteria**

- [ ] No page shows a blank screen or a raw error message in any of the three states.
- [ ] Screenshots attached to the PR.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P6 in docs/team-tasks/parisa-admin-panel.md. Review my admin
books and orders pages for loading, empty and error states, small-screen layout and
keyboard access. List the problems you find first, then fix them using only the shared
components. Only touch the allowed files.
```
