# ADR-0022: Count sold copies in Product and compute order statistics on request

- **Status:** Accepted
- **Date:** 2026-12-31
- **Phase:** 8d

## Context

The redesigned shop shows best sellers, and the admin dashboard shows low stock and sales ([ui-redesign-plan.md](../ui-redesign-plan.md), section 6). Product Service owns books, Order Service owns orders, and no service reads another service's database.

## Decision

- **Sold copies live on the book** as `soldCount`. It changes in the same atomic update as the stock: up on `CommitStock`, down when a committed reservation is released. The reservation's status change already makes both calls count once. `GET /books` gets the sorts `bestselling` and `stock_asc`.
- **Old data:** the seed command fills in `soldCount` once, from the committed reservations, for books that have none. It never changes an existing value. Releasing a sale that was never counted only returns the copies.
- **Order statistics are computed on request** by `GET /admin/orders/stats`, in SQL. Sales are the `CONFIRMED`, `SHIPPED` and `DELIVERED` orders created in the period.
- **A day starts at midnight in Asia/Tehran**, the day the admin and the customers see in the shop. The API still returns plain dates and rials.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Ask Order Service for best sellers** | Product would need a new call to Order for every sorted page and could not sort or page in its own database. |
| **A counter in Product fed by order events** | A new consumer with its own duplicate handling, when Product already learns of every sale through `CommitStock`. |
| **Stored daily totals** | A second copy to keep correct after cancellations. The shop has few orders and the query uses the `(status, created_at)` index. |
| **UTC days** | An order at 01:00 in Tehran would count for the day before. |

## Consequences

- Cancelling an order lowers `soldCount`, and removes the order from the sales of the day it was created.
- A commit does not make cached list pages stale, so a best-seller list may be up to the list-cache TTL old. The book page is current.
- Run `make seed` after deploying on an existing database. A book sold between the deployment and the seed keeps only the count since the deployment.
- If orders grow large, store daily totals and serve the dashboard from them.
