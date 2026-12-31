# Website redesign: before and after

Measured on 2026-12-31 on a laptop (8 CPUs, Docker with 8 GB) with the full stack in Docker Compose and the production build. Decisions: [ADR-0021](../adr/0021-website-redesign.md), [ADR-0022](../adr/0022-sold-count-and-order-statistics.md).

## Pictures

| | Before | After |
|---|---|---|
| Home | ![Old home page](assets/ui/before-home.jpg) | ![New home page](assets/ui/after-home.jpg) |
| Home on a phone | ![Old home page on a phone](assets/ui/before-home-phone.jpg) | ![New home page on a phone](assets/ui/after-home-phone.jpg) |
| Catalog | ![Old catalog](assets/ui/before-catalog.jpg) | ![New catalog](assets/ui/after-catalog.jpg) |
| Book page | ![Old book page](assets/ui/before-book.jpg) | ![New book page](assets/ui/after-book.jpg) |
| Admin | ![Old orders page, the admin had no dashboard](assets/ui/before-admin.jpg) | ![New dashboard](assets/ui/after-admin-dashboard.jpg) |

The covers belong to their publishers and come from Open Library. The orders in the pictures are test data.

## Measurements

| What | Before | After |
|---|---|---|
| One cover | 1.4 to 5.2 s from Open Library (6 covers) | about 20 ms from our server, once it is stored (18 covers, median) |
| Requests from the browser to other websites | one per cover | none |
| Largest element visible (LCP) | not measured | 72 to 288 ms (5 pages, desktop and phone, median of 3) |
| Layout shift (CLS, should stay under 0.1) | not measured | 0.023 at most |
| Accessibility rules broken (axe, WCAG 2.2 A and AA) | not measured | none on 23 pages, desktop and phone |
| Pages wider than the window | not measured | none at 375, 768 and 1280 px |

The times are from the same computer, without a real network in between. On the internet they are higher. Automatic accessibility tools find only part of all problems: we also bought a book with the keyboard alone, but did not test with a screen reader.

## Tests

| Suite | Result |
|---|---|
| Web app, unit tests | 240 passed, 93.0% of lines |
| Product Service, unit and integration | 86 passed, 96.8% of lines |
| Order Service, unit and integration | 41 passed, 97.5% of lines |
| End-to-end through Kong | 19 passed |
| Browser stories (Playwright) | 2 passed |
