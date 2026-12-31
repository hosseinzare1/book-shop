# UI/UX redesign plan (Phase 8d)

> **Status:** all six steps are built. Results: [reports/ui-redesign.md](reports/ui-redesign.md). Decisions: [ADR-0021](adr/0021-website-redesign.md).
> **Decided (2026-12-31):** bright colour blocks (the warm editorial version was rejected after a look at it) · light theme only · small API additions allowed · shop and admin redesigned to the same depth.
> **When:** before Phase 13, so the report screenshots and the demo video show the new UI.

## 1. What is wrong today

Seen on the running site (home, catalog, book page, login; desktop, and the first two on mobile). Cart, checkout, account and admin pages were reviewed in the code only.

| # | Problem | Evidence |
|---|---|---|
| 1 | **Covers arrive late, so the shop looks empty.** | Six medium covers took 1.4 to 5.2 s each from Open Library. After 4 s most cards were grey boxes. |
| 2 | **No visual identity.** | One pale teal, one font, the same thin-bordered white card everywhere. The logo is plain text. |
| 3 | **Weak hierarchy.** | Page titles are 20 px and section titles 18 px, close to body text. |
| 4 | **The home page sells nothing.** | A text banner, ten grey category buttons, one grid. No book is featured. |
| 5 | **Alignment breaks in cards.** | English titles sit on the left, Persian prices on the right. |
| 6 | **The book page ends early.** | No breadcrumb, no related books, a small buy button, half the page empty. |
| 7 | **The catalog hides what the API can do.** | `minPrice`, `maxPrice` and `author` exist in the API but not in the UI. No result count above the list. |
| 8 | **Loading is a spinner** and the page jumps when data arrives. | `LoadingState` is used on every page. |
| 9 | **The admin has no overview.** | `/admin` has no dashboard; it opens on a table. |

The base is good and stays: Next.js, Tailwind, shadcn/ui, the BFF, URL-based filters, forms, error handling and accessible labels. This is a new design on the same structure, not a rewrite.

## 2. Design direction: bright blocks, full of books

The first version (cream paper, one blue accent, Naskh headings) was built and rejected: it looked old and empty. The second one follows the *Bento Grid* and *Vibrant & Block-based* styles of the [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) guidelines, which it rates as fully suitable for right-to-left pages.

| Token | Value | Use |
|---|---|---|
| `background` | `#f5f5f8` | page |
| `card` | `#ffffff` | cards, search box |
| `foreground` | `#14141f` | text, dark blocks, footer |
| `primary` cobalt | `#2f3fee` | main block, buttons, links |
| `highlight` yellow | `#ffcb45` | cart counter, call to action on dark |
| `coral` `sun` `mint` `lilac` `sky` | `#ff7a50` `#ffcb45` `#b5efd0` `#d9d3ff` `#c5e3ff` | blocks and categories, always with dark text |

- **Type:** Estedad in weights 700 to 900 for headings, Vazirmatn for the rest.
- **Shape:** corners of 24 to 32 px on blocks and cards, no borders where colour or space already separates.
- **Density:** the first screen shows several books, prices and every category. A page never ends without more books to look at.
- **Covers:** on a coloured square, so bad scans and very different covers still look like one shop.
- **Motion:** covers lift under the mouse, author names run past. Both stop for visitors who ask for reduced motion.

## 3. Page by page

### Shop

| Page | New design |
|---|---|
| **Header** | Logo mark, large search, category menu, cart with count, account. On phones: menu drawer and full-width search. |
| **Home** | A grid of colour blocks: headline with covers, new books, cheap books with their lowest price, two categories. Then all categories with icons, new books, one book in full, books by category, authors, cheap books, and what the shop offers. |
| **Catalog** | Filter column on desktop, filter drawer on phones: category with counts, price range, in stock. Removable chips for active filters, "clear all", result count, sort. |
| **Book page** | Cover on its category colour, title, facts as tiles, a buy box with price and stock, a folded description, more by this author, similar books. |
| **Cart** | A drawer opens after "add to cart", so shopping continues. The full cart page stays. |
| **Checkout** | Clear steps (address, payment, review) on **one page**, card tiles for the test cards, summary with covers. The retry and "result unknown" logic is not touched. |
| **Confirmation** | A proper thank-you page: order number, what happens next, books, link to tracking. |
| **Login / register** | Two halves: form, and a wall of covers. |
| **Account** | Shared side menu, order cards with cover thumbnails, a visual tracking timeline. |
| **Footer, 404, errors, empty states** | Real footer with categories and account links, and friendly messages with a next step. |

### Admin

Calmer and denser than the shop, with the same colours and fonts.

| Page | New design |
|---|---|
| **Frame** | Grouped sidebar with a clear active item, page title with breadcrumb and main action, link to the shop. |
| **Dashboard (new)** | Four figures (sales, orders, waiting to ship, failed payments), sales of the last 14 days, latest orders, books low in stock, best sellers. |
| **Books** | Cover, title and author in one cell, coloured stock level, filters in one toolbar, better phone layout. |
| **Orders** | Status tabs, search by email or order number (the API supports it already), readable dates. |
| **Order detail** | Two columns: books and timeline, customer and actions. |
| **Users, notifications** | Same table and toolbar pattern. |
| **Payment simulator** | A large status banner: the video must show at a glance whether payments are failing. |

## 4. Components

**Restyle** all 12 files in `components/ui` and the shared ones (`DataTable`, `StatusBadge`, `BookCover`, `PageHeader`, states).

**Add from shadcn/ui:** breadcrumb, checkbox, radio group, separator, tooltip, avatar.

**Build ourselves:** `BookShelf`, `BookCard`, `FilterPanel`, `FilterChips`, `PriceRange`, `CartDrawer`, `StatCard`, `SalesChart`, and one skeleton per page type.

**Not adding:**

| Library | Why not |
|---|---|
| Embla (shadcn carousel) | CSS scroll snapping gives swipeable shelves and handles right-to-left by itself. |
| Recharts (shadcn chart) | We need one bar chart. A small SVG is enough. |
| shadcn Sidebar | shadcn lists it as needing manual right-to-left work. Our own frame already works. |

shadcn promises automatic right-to-left conversion only for its newer styles, and ours is `new-york`. So each added component gets checked by eye.

## 5. Fast covers (the biggest visible win)

1. The web app downloads each cover once, keeps it on disk and serves it itself (`/covers/…`). The visitor's browser no longer calls Open Library. (Next.js image optimization was tested first and refused, see the ADR.)
2. **Designed fallback cover:** title on a coloured background, always the same for one book. It shows while the image loads and when there is none. No more grey boxes.
3. A small script loads all covers once after a deploy, so the first visitor does not wait. In Compose the cache gets a volume to survive updates.

The covers are not committed to the public repo, because their copyright is not ours.

## 6. API additions

| Service | Change | Used by |
|---|---|---|
| **product** | `soldCount` on books. It goes up in `CommitStock` and down when a committed order is released, in the same atomic update as the stock. New sorts: `bestselling` and `stock_asc`. | Best sellers, low stock |
| **order** | `GET /admin/orders/stats?days=14`, admin only: sales total, orders per status, sales per day. Counts confirmed, shipped and delivered orders. | Dashboard |

- No new gateway or BFF route: both paths fall under existing prefixes.
- No proto, event or Postgres migration. `soldCount` is optional, so existing books count as 0. Past sales can be filled in once from the committed reservations.
- Both get tests, updated OpenAPI files and a regenerated web client.
- Sales per day needs one rule for when a day starts: midnight in Tehran, recorded in the ADR.

**Left out on purpose** (simplicity rule): ratings, reviews, wishlist, coupons, recommendations, dark mode. They go under "future improvements".

## 7. Steps

One branch and PR per step. The site works after each one.

| Step | Content | Size | Done when |
|---|---|---|---|
| **1. Foundation** | ADR-0021, colours, fonts, base components, fast covers, skeletons, header, footer and home page | L | **You approve the look in the browser.** Covers come from our own server. |
| **2. API additions** | `soldCount`, two sorts, order stats | M | Service tests pass, counts stay right after cancel and retry |
| **3. Browse** | Catalog and book page (built together with step 1), best sellers shelf | M | All filters work from the URL and with the back button |
| **4. Buy and account** | Cart drawer, checkout, confirmation, account (login and registration are built) | L | Declined card, retry and good card still give one order |
| **5. Admin** | Frame, dashboard, all sections | L | Restock, ship and simulator demo work as in the video script |
| **6. Finish** | Accessibility, phones, speed, screenshots, learning note, roadmap | M | Section 8 is all green |

Step 2 does not depend on step 1 and can run at the same time. If time gets short, stop after any step: the new colours and components already reach every page in step 1.

## 8. How we check it

- `lint`, `typecheck` and all web tests; `make test`, `make e2e`, `make e2e-web`, `make verify`.
- The browser tests find elements by Persian label and role. Labels stay the same where possible; where one must change, its test changes in the same PR.
- Every page at 375, 768 and 1280 px, with keyboard only, and with an automated accessibility check (axe).
- Targets on the local stack with a warm cache: largest element visible in under 2.5 s, layout shift under 0.1, and no request to Open Library from the browser.
- Before and after screenshots for the report.

## 9. Risks

| Risk | Answer |
|---|---|
| It delays the report, server and video | Steps are independent, and each leaves a finished site |
| Checkout breaks | Only its layout changes; its logic and tests stay |
| Dashboard and best sellers are empty on a fresh install | Best sellers is hidden until books are sold; the dashboard has a designed empty state. For the video, place orders beforehand. |
| Books with Japanese or very long titles | The first card in the catalog today is one of these, so it is part of every visual check |

## 10. Research behind the plan

| Finding | Source | Used in |
|---|---|---|
| Show a broad range of products on the home page; avoid auto-rotating carousels on mobile | [Baymard, best practices](https://baymard.com/learn/ecommerce-ux-best-practices) | Home |
| Show the active filters together, with a way to clear them (20% of sites don't) | [Baymard, product lists](https://baymard.com/research-articles/current-state-product-list-and-filtering) | Catalog |
| Show the delivery cost near the buy button (67% of sites don't) | [Baymard, product pages](https://baymard.com/blog/current-state-ecommerce-product-page-ux) | Book page |
| One clear main button; collapsible or stacked sections instead of tabs | [Baymard, best practices](https://baymard.com/learn/ecommerce-ux-best-practices) | Book page |
| Right-to-left support and its limits per component | [shadcn/ui, RTL](https://ui.shadcn.com/docs/rtl) | Components |
| Sidebar, top bar, few figures, dense tables with filters | [AdminLTE, dashboard design](https://adminlte.io/blog/admin-dashboard-design/) (vendor article, an opinion) | Admin |

Where we differ: Baymard prefers "load more" to page numbers. We keep page numbers, because they already work with the URL and the back button. Its advice on ratings and wishlists needs data we do not have.

**To confirm:** orders have no delivery charge today, so the book page would say "free delivery".
