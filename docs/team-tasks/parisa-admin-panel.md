# Track P — Admin panel: Books & Orders (Parisa)

> **Status: Ready.** The web foundation (Phase 8a) is finished. Do [P0](#p0--warm-up-any-time) first if you haven't, then start P1 from the latest `main`, once the Phase 8a pull request is merged.

**Goal:** build the two admin sections the shop runs on. **Books & stock** manages the catalog; **Orders** moves orders through shipping. They appear in the demo video, where an admin restocks a book and ships an order.

**Where:** `apps/web/` (Next.js, TypeScript, React). These parts are ready for you:

- login, and the guard that keeps non-admins out of `/admin/**`,
- the sidebar with links to your two sections, and a placeholder page in each,
- API functions, shared components and form fields ([the toolbox](#your-toolbox) below),
- a finished example, **Admin → Users**, and the guide [How to add an admin page](../../apps/web/README.md#how-to-add-an-admin-page). Read both before P1.

You build pages from these parts. You don't write auth, API plumbing or new base components; if you need a new shared component, ask Hossein.

**Review:** Hossein. **Tools:** Node.js, pnpm, Docker, Cursor. See [README.md](README.md) for the workflow.

## Background in 5 minutes

- The admin UI never talks to databases. It calls **APIs**: Product Service for books, Order Service for orders, through the web app's server side (the "BFF").
- Money is sent in **Iranian rials**, for example `{ "amountMinor": 4500000, "currency": "IRR" }` = 4,500,000 rials. The site **shows prices in Toman** (rials ÷ 10, so 450,000 Toman) with Persian digits. Always display money with `formatMoney()`, and convert what the admin types (Toman) with `tomanToMoney()` before sending.
- The site is **Persian and right-to-left**. Your labels go in `src/messages/fa/admin-books.ts` and `admin-orders.ts`; dates are shown in the Jalali calendar. Book titles and authors stay in English (they come from Open Library).
- API errors come back as `problem+json` with English text and **stable codes** (`type`, and a `code` on each field error, e.g. `too_large`). Never show the English text: `getErrorMessage()` and `applyFieldErrors()` turn the codes into Persian messages. The full list is in [`docs/api/README.md`](../api/README.md#errors-rfc-9457-problem-details).
- Orders follow fixed **status rules**: `CONFIRMED → SHIPPED → DELIVERED`, and `CANCELLED` is allowed only from certain states. The server enforces them. The UI shows only the buttons that make sense and displays the server's error if one comes back.
- Run everything against the real services, as shown in [Run and check](#run-and-check).

## Run and check

```bash
make up                          # databases and services
docker compose stop web          # frees port 3000 for the next command
pnpm install
pnpm --filter web dev            # http://localhost:3000, updates when you save
```

Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`, in Chrome, Edge or Firefox. Before every PR:

```bash
pnpm --filter web lint && pnpm --filter web typecheck && pnpm --filter web test
```

## Your toolbox

All paths are inside `apps/web/src/`.

**API functions** (`lib/api/books.ts`, `lib/api/orders.ts`). They return the data or throw an `ApiError`.

| Purpose | Function | Endpoint |
|---|---|---|
| List / search books | `listBooks({ q, category, sort, page, limit })` | `GET /books` |
| Categories for filters | `listCategories()` | `GET /categories` |
| Get one book | `getBook(bookId)` | `GET /books/:id` |
| Create book | `createBook(input)` | `POST /books` |
| Update book | `updateBook(bookId, input)` | `PATCH /books/:id` |
| Delete book (soft) | `deleteBook(bookId)` | `DELETE /books/:id` |
| Adjust stock | `adjustBookStock(bookId, { delta, reason })` | `PATCH /books/:id/stock` |
| List orders | `adminListOrders({ status, q, page, limit })` | `GET /admin/orders` |
| Order detail + tracking history | `getOrder(orderId)` | `GET /orders/:id` |
| Change status | `adminUpdateOrderStatus(orderId, status, reason?)` | `PATCH /admin/orders/:id/status` |
| Cancel order | `cancelOrder(orderId, reason?)` | `POST /orders/:id/cancel` |

**Types** (`lib/api/types.ts`): `Book`, `Category`, `CreateBookInput`, `UpdateBookInput`, `StockAdjustmentInput`, `Order`, `OrderSummary`, `OrderStatus`, `Money`.

| Need | Use | From |
|---|---|---|
| Table with sorting, pages and all states | `DataTable`, `Column` | `components/shared/data-table` |
| Search box, filter, URL state | `SearchInput`, `FilterSelect`, `useListParams` | `components/shared/search-input`, `components/shared/filter-select`, `hooks/use-list-params` |
| Heading with buttons | `PageHeader` | `components/shared/page-header` |
| Status, cover image | `StatusBadge`, `BookCover` | `components/shared/status-badge`, `components/shared/book-cover` |
| Loading, empty, error | `LoadingState`, `EmptyState`, `ErrorState` | `components/shared/states` |
| Confirm a dangerous action | `ConfirmDialog` | `components/shared/confirm-dialog` |
| Form fields | `TextField`, `TextareaField`, `NumberField`, `MoneyField`, `SelectField`, `CheckboxGroupField` | `components/form` |
| Buttons, badges, a dialog with a form | `Button`, `Badge`, `Dialog` | `components/ui/…` |
| Money, numbers, dates | `formatMoney`, `tomanToMoney`, `rialsToToman`, `formatNumber`, `formatDate`, `formatDateTime` | `lib/format` |
| Error texts | `getErrorMessage`, `applyFieldErrors`, `getFieldErrorMessage` | `lib/problem` |
| Toast | `toast.success(…)`, `toast.error(…)` | the `sonner` package |

---

## P0 — Warm-up (any time)

**Goal:** a working machine and your first merged PR.

1. Do the one-time setup in [README.md](README.md).
2. Run `make up` and `make verify`.
3. Add your verified setup to the **Verified setups** table in `docs/runbooks/setup.md` (OS, Docker version, Node version, date).
4. Open the PR with scope `docs` (`docs(docs): add verified setup for Windows`). Request Hossein's review.

**Done when:** the PR is merged.

## P1 — Books list

**Allowed files:** `apps/web/src/app/admin/books/**`, `apps/web/src/features/admin-books/**`, `apps/web/src/messages/fa/admin-books.ts`, `apps/web/test/admin-books*.test.tsx`.

**Copy from:** `app/admin/users/page.tsx`, `features/admin-users/queries.ts`, `features/admin-users/users-list.tsx`. Replace the placeholder in `app/admin/books/page.tsx`.

**Build:** a table of books with columns cover thumbnail, title, authors, category, price, stock (red badge when 0); search box; category filter; pagination; sort by title or price (column ids `title` and `price`, so the sort values are `title_asc`, `price_desc`, …). Search, filter, sort and page are kept in the URL, so a refresh keeps them. Show the category's Persian name from `listCategories()`, not its slug. A row click opens the edit page `/admin/books/<id>` (you build it in P2).

**Acceptance criteria**

- [ ] Search "harry" narrows the list; clearing it restores it.
- [ ] Filters and page survive a browser refresh.
- [ ] Loading, empty (a Persian "no books match" text) and error states are shown, using the shared components.
- [ ] One test, copied from `apps/web/test/admin-users.test.tsx`, checks that a search changes the URL and the request.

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

**Pages:** `app/admin/books/new/page.tsx` and `app/admin/books/[bookId]/page.tsx`. **Form example:** `features/auth/login-form.tsx`.

**Build:** one form used for both "New book" and "Edit book": title, authors (several), ISBN, description, categories, publisher, year, language, pages, price (entered in Toman, sent as whole rials = Toman × 10), cover URL. Use one author per line in a `TextareaField` and split the text before sending. A new book also has a starting stock (`initialStock`). Validation rules match the API (required fields, ISBN format, price > 0). The API calls the price `price.amountMinor`, so pass that name to `applyFieldErrors` (example in the web README). Delete shows a confirmation dialog first (soft delete), then a toast and a return to the list. API validation errors appear next to the right field.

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
- [ ] Removing more copies than are available shows the Persian message for the server's `insufficient-stock` error.

**Agent prompt (Cursor)**

```text
Read AGENTS.md and task P3 in docs/team-tasks/parisa-admin-panel.md. Add an "Adjust
stock" dialog calling PATCH /books/:id/stock through the existing API client, reachable
from the books list and the edit page, refreshing the data on success and showing API
errors as toasts. Only touch the allowed files. Plan first.
```

## P4 — Orders list

**Allowed files:** `apps/web/src/app/admin/orders/**`, `apps/web/src/features/admin-orders/**`, `apps/web/src/messages/fa/admin-orders.ts`, `apps/web/test/admin-orders*.test.tsx`.

**Build:** a table of orders with columns order number (short id), date, customer email, item count, total, status (`StatusBadge`). Status filter, newest first (the API always sorts this way, so no column is sortable), pagination, state kept in the URL. A row click opens the order detail.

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

Use `adminUpdateOrderStatus` for shipped and delivered, and `cancelOrder` for cancel. Each action asks for confirmation, calls the API, then refreshes the timeline. If the server rejects a change (for example someone else already changed it), show `getErrorMessage(error)` as a toast.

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
