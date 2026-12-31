# Web app

The BookShop website: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui and TanStack Query. Persian and right-to-left. It contains the shop (catalog, cart, checkout), login and registration, the customer's account pages (orders, profile, messages) and the admin panel (dashboard, books, orders, users, notifications, payment simulator).

Design decisions: [ADR-0016](../../docs/adr/0016-web-foundation-and-bff.md), look and covers: [ADR-0021](../../docs/adr/0021-website-redesign.md). Persian and English boundaries: [ADR-0011](../../docs/adr/0011-persian-ui-and-localization-boundaries.md).

## Run it

**With everything else (production build):**

```bash
make up       # from the repo root; the site is on http://localhost:8000
make verify   # includes the web checks
make warm-covers   # once: download all book covers, about 2 minutes
```

**While you change code (updates in the browser when you save):**

```bash
make up                        # databases, services and gateway
pnpm install                   # first time only
pnpm --filter web dev          # http://localhost:3000
```

The dev server needs no `.env` file. It calls the APIs through Kong on port 8000 and uses the public key in `.secrets/jwt/` that `make up` created.

Log in as admin with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the root `.env`. If your `.env` does not have them, the defaults are in `docker-compose.yml`.

- Open `localhost`, not `127.0.0.1`. Cookies belong to one name.
- Use Chrome, Edge or Firefox. Safari does not store `Secure` cookies on `http://localhost`.
- Port 8000 in use? Put `GATEWAY_PORT=8100` in `.env` and run `make up` again. The dev server then needs `API_URL=http://localhost:8100/api`.
- Port 3000 in use? `pnpm --filter web exec next dev -p 3100`.

| Command | What it does |
|---|---|
| `pnpm --filter web lint` | code style and common mistakes |
| `pnpm --filter web typecheck` | TypeScript check |
| `pnpm --filter web test` | tests (`test:cov` adds coverage, as in CI) |
| `pnpm --filter web build` | production build |
| `make e2e-web` (repo root) | a purchase and an account visit in a real browser against the running stack |
| `pnpm --filter web api:generate` | new API types after a file in `docs/api/openapi/` changed |

## Folders

```text
src/
  app/                    pages (a folder = a URL) and server routes
    (shop)/               the shop and the account pages: home, books, cart, checkout, orders, profile,
                          notifications (the brackets are not part of the URL)
    admin/<section>/      one folder per admin section
    bff/                  the server side the browser talks to
    covers/               book covers from Open Library, kept on this server
  features/<section>/     the code of one section: list, forms, queries
  components/ui/          shadcn/ui base components
  components/shared/      DataTable, PagedList, Section, StatusBadge, BookCover, ConfirmDialog, SearchInput, …
  components/form/        form fields
  components/admin/       sidebar and page frame
  components/shop/        header, footer, phone menu and account menu of the shop
  hooks/                  useListParams
  lib/api/                API functions and types; generated/ is never edited by hand
  lib/format/             money, numbers, Jalali dates
  lib/problem/            API error → Persian message
  messages/fa/            every Persian text
  server/                 server-only code: tokens, cookies, service URLs
  proxy.ts                runs before each request: token refresh, login and admin guard
test/                     tests
e2e/                      Playwright test (make e2e-web)
```

## How login and API calls work

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Web server (BFF)
    participant K as Kong
    participant S as Service
    B->>W: GET /bff/api/admin/users (cookies)
    Note over W: proxy.ts: token expired? refresh it at User Service
    Note over W: route: is this path allowed? is this user an admin?
    W->>K: GET /api/admin/users (Authorization: Bearer …)
    K->>S: GET /admin/users (token checked)
    S-->>W: JSON or problem+json
    W-->>B: the same answer, plus new cookies after a refresh
```

- `POST /bff/auth/login` and `/bff/auth/register` store both tokens in `httpOnly`, `Secure`, `SameSite=Lax` cookies. Page JavaScript can never read them.
- `/bff/api/<path>` forwards through Kong to the service that owns `<path>`. The list of allowed paths and who may use them is [`src/server/bff/routes.ts`](src/server/bff/routes.ts). A new API path must be added there.
- The admin rule is checked in `proxy.ts`, in the admin layout, in the BFF route and again by each service.
- The web app adds two error types of its own: `service-unavailable` (503, a service did not answer) and `network-error` (only in the browser, no connection).

Environment variables (set in `docker-compose.yml`): `API_URL` (the gateway), `JWT_PUBLIC_KEY_FILE`. Health: `/health/live`, `/health/ready`.

## How the shop works

- **Catalog:** search, filters, sort and page are in the URL, through the same `useListParams()` as the admin lists. The search box is in the header.
- **Cart:** [`cart-store.ts`](src/features/cart/cart-store.ts) saves only book ids and quantities in `localStorage`. Titles, prices and stock always come from the API, so an old cart never shows an old price.
- **Checkout:** `/checkout` needs a login; the cart is still there afterwards. The customer picks one of the [test cards](../../docs/api/README.md#test-payments).
- **No double orders:** [`attempt.ts`](src/features/checkout/attempt.ts) decides what the next click sends.

| What happened | Next click |
|---|---|
| First try | new order with a new `Idempotency-Key` |
| Card declined or Payment Service down | `POST /orders/:id/pay` for the same order |
| Same, but the cart or address changed | new order |
| No answer, so the result is unknown | exactly the same request again; the form is locked until then |

The attempt lives in memory. After a page reload the next click is a new order. A failed order holds no stock and takes no money.

## How the account pages work

| Page | Code | Good to know |
|---|---|---|
| `/orders` | [`account-orders/my-orders-list.tsx`](src/features/account-orders/my-orders-list.tsx) | the signed-in customer's orders |
| `/orders/{id}` | [`account-orders/my-order.tsx`](src/features/account-orders/my-order.tsx) | the emails link to it, so the address must not change |
| `/profile` | [`profile/`](src/features/profile/), [`addresses/`](src/features/addresses/) | the checkout uses the same address fields and can fill in a saved address |
| `/notifications` | [`notifications/my-notifications-list.tsx`](src/features/notifications/my-notifications-list.tsx) | names of the messages; their text is only in the email |

- **Login:** `proxy.ts` sends signed-out visitors to the login page and back to the same address. A new account page must be added to `SIGNED_IN_PAGES`.
- **Paying again** uses `POST /orders/:id/pay`, never a new order. The page loads the order again after every answer, also after an error, so it shows what Order Service saved.
- **Not found:** someone else's order (404), a malformed id (422), and for an admin an order of another customer. An admin opens those in the admin panel.
- **New password:** User Service ends every session. The page logs in again with the new password, and other devices are signed out within 15 minutes.
- **New name:** the header and new orders take the name from the access token, so they follow within 15 minutes.

## Notifications and payments in the admin panel

- **Notifications:** only `FAILED` ones can be sent again. The API answers before the result is known, so the list reloads every 3 seconds while something on the page is being sent, and for 30 seconds after a resend ([`queries.ts`](src/features/admin-notifications/queries.ts)). The column "last error" shows the technical English text on purpose: an admin needs the cause. Customers never see it.
- **Payments:** the control panel of the [payment simulator](../../services/payment-service/README.md#simulation). A change works from the next payment on, for every customer. The API sets a number that is not sent to 0, so "back to normal" sends only the mode and also removes a delay. After an outage mode, payments can fail for up to 15 more seconds, until Order Service tries Payment again.

## How to add an admin page

Copy **Admin → Users**. It has five small files:

| File | Job |
|---|---|
| [`app/admin/users/page.tsx`](src/app/admin/users/page.tsx) | the URL, the browser title and the page heading; nothing else |
| [`features/admin-users/queries.ts`](src/features/admin-users/queries.ts) | loading data and saving changes |
| [`features/admin-users/users-list.tsx`](src/features/admin-users/users-list.tsx) | filters, columns and the table |
| [`features/admin-users/change-role-button.tsx`](src/features/admin-users/change-role-button.tsx) | an action: button → confirm → save → toast |
| [`messages/fa/admin-users.ts`](src/messages/fa/admin-users.ts) | the texts |

### 1. Names

- URL and folder: plural, kebab-case (`admin/books`, `features/admin-books`). A detail page is `app/admin/books/[bookId]/page.tsx`.
- Files: kebab-case (`books-list.tsx`). Components: PascalCase (`BooksList`). Hooks: `useBooks`, `useCreateBook`.
- Code and comments are English. Every text a user can see is in `messages/fa/`.

### 2. Load data

Import functions from `@/lib/api/…` and types from `@/lib/api/types`. Never call `fetch` yourself.

```ts
const booksKey = ['admin-books'];

export function useBooks(params: ListBooksParams) {
  return useQuery({
    queryKey: [...booksKey, params], // a new key = a new request
    queryFn: () => listBooks(params),
    placeholderData: keepPreviousData,
  });
}
```

After a change, `queryClient.invalidateQueries({ queryKey: booksKey })` reloads every list of the section.

### 3. Show a list

- `useListParams()` keeps search, filters, sort and page in the URL. Use `get('q')`, `page` and `setParams({ q: value })`. An empty value removes the filter, and every change except `page` goes back to page 1.
- `<DataTable query={books} …>` shows the loading, empty and error states and the page buttons for you.
- For a sortable column set `sortable: true`, give it the API's name as `id` (`title` sorts by `title_asc` and `title_desc`), and pass `sort={get('sort')}` and `onSortChange={(sort) => setParams({ sort })}`. The server sorts. If the API has no sort option, the column cannot be sortable.
- `onRowClick` opens a detail page. Buttons inside the row still work on their own. Also make the title a `<Link>`, so the keyboard can open it.

### 4. Build a form

[`features/auth/login-form.tsx`](src/features/auth/login-form.tsx) is the example: react-hook-form for the values, zod for the rules, `useMutation` for saving.

| Field (from `@/components/form`) | Value in the form |
|---|---|
| `TextField`, `TextareaField` | text |
| `NumberField` | number, or `null` when empty |
| `MoneyField` | price **in Toman**, or `null` when empty |
| `SelectField` | one of `options` |
| `CheckboxGroupField` | list of texts, e.g. category slugs |

- Use `dir="ltr"` on fields for English text (title, ISBN, URL, email).
- Take messages from `getFieldErrorMessage('required')`, so your form and the API use the same words.
- Money: `tomanToMoney(values.priceToman)` before sending, `rialsToToman(book.price.amountMinor)` to fill the form.

### 5. Show errors

Never show `title`, `detail` or `message` from the API. They are English and meant for developers.

```ts
onError: (error) => {
  // `price.amountMinor` is the API's name for our field `priceToman`.
  const shown = applyFieldErrors(error, form, { 'price.amountMinor': 'priceToman' });
  if (!shown) toast.error(getErrorMessage(error));
},
```

For an action without a form, `toast.error(getErrorMessage(error))` is enough. For a page that loads one thing, use `<LoadingState />` and `<ErrorState error={error} onRetry={refetch} />` inside a `<Section>`, and keep the `PageHeader` above them (see [`order-detail.tsx`](src/features/admin-orders/order-detail.tsx)). If the page has a form, show the error only while there is no data (see [`book-editor.tsx`](src/features/admin-books/book-editor.tsx)): the data reloads in the background, and a failed reload must not throw away what was typed.

### 6. Ask before a dangerous action

Use `<ConfirmDialog>`, with `destructive` for delete and cancel. It stays open while `isPending` is true. Close it in `onSettled`. Decide what the dialog will do when it opens, not from data that can change while it is open (see `change-role-button.tsx`).

### 7. Show values

| Value | Use |
|---|---|
| Price | `formatMoney(book.price)` → ۴۵۰٬۰۰۰ تومان |
| Number | `formatNumber(12)` → ۱۲ |
| Date, date and time | `formatDate(iso)`, `formatDateTime(iso)` (Jalali, Tehran) |
| Status | `<StatusBadge type="order" status={order.status} />` |
| Cover | `<BookCover url={book.coverUrl} title={book.title} />`, with `size="L"` when it is wider than about 100 px |
| English text such as a title or email | `<bdi>{book.title}</bdi>`, so it does not mix up the Persian around it |

For spacing use `ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-` and `text-start`, never `ml-`, `left-` or `text-left`. They turn around by themselves in a right-to-left page.

### 8. Check it

1. `pnpm --filter web lint`, `typecheck` and `test` pass. Copy [`test/admin-users.test.tsx`](test/admin-users.test.tsx) for your list and one action.
2. In the browser: search, change page, refresh. The list stays the same.
3. `docker compose stop product-service`: the page shows a Persian error with a retry button. `docker compose start product-service`, then retry.
4. A narrow window (375 px): only the table scrolls sideways, not the page.
