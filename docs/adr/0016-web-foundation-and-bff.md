# ADR-0016: Keep browser sessions in a small Next.js BFF under `/bff`

- **Status:** Accepted
- **Date:** 2026-12-22
- **Phase:** 8a

## Context

The browser must use five services without its JavaScript ever seeing a token ([ADR-0009](0009-jwt-rs256.md)). Access tokens live 15 minutes, and User Service accepts each refresh token once. Kong arrives in Phase 7 and will route `/api/*` straight to the services. Parisa builds two admin sections by copying one example with an AI agent, so the foundation must be small and regular.

## Decision

- **BFF in the web app.** `/bff/auth/login` and `/bff/auth/logout` are the only routes that handle tokens. `/bff/api/<path>` forwards an allowlist of paths with the access token from the cookie. The prefix is `/bff`, because Kong will send `/api/auth` and `/api/books` past the web app. The paths after `/bff/api` equal the gateway paths, so in Phase 7 only the service URLs change.
- **Cookies:** `httpOnly`, `Secure`, `SameSite=Lax`, also on `http://localhost`. Writes must also come from our own origin (`Sec-Fetch-Site`, or `Origin` in older browsers), because another app on `localhost` counts as the same site.
- **Refresh in one place.** `proxy.ts` (Next.js 16's name for middleware) refreshes an expired token before a page or BFF route runs. Requests with the same refresh token share one call, and its result is kept for 30 seconds. If User Service is down, the cookies are kept and the user sees a 503 message.
- **Admin rule on the server, four times:** proxy, admin layout, BFF route, and the service itself. The web app verifies tokens with the public key only.
- **Types from the contracts.** `openapi-typescript` generates types from `docs/api/openapi/`, `openapi-fetch` (about 6 kB, same authors) uses them, and pages import small named functions such as `listUsers`. The generated files are committed.
- **Little else.** Persian texts are plain TypeScript objects. `Intl` formats Jalali dates and Persian digits. `DataTable` is our own component, because the APIs do the sorting and paging. The Vazirmatn font is served by us. Tests use Vitest.

**Added in Phase 8b:** `/bff/auth/register` is the third route that handles tokens, because User Service logs a new customer in at once. It shares its code with the login route. `proxy.ts` also sends signed-out visitors from `/checkout` to the login page.

**Added in Phase 8c:** `proxy.ts` keeps one list of pages that need a login: `/checkout`, `/orders`, `/profile` and `/notifications`. After the login the visitor returns to the same address, so the order links in the emails work. The BFF also forwards `GET /notifications/me` for customers and `/admin/notifications` for admins. A password change ends every session at User Service. The browser then logs in again with the new password through `/bff/auth/login`, so no new token route was needed. The name in the header comes from the access token, so a new name appears after the next refresh.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Tokens in `localStorage`, browser calls Kong directly** | Any injected script could steal a session. Rejected in ADR-0009. |
| **Auth.js (NextAuth)** | Made for external identity providers. Our User Service already issues and rotates tokens, so it would add a second session model. |
| **Refresh in the browser after a 401** | Page loads on the server would still need their own refresh, and parallel requests race for a single-use token. |
| **Redis lock for refreshes** | Correct with several web replicas, but gives the web app a data store for a rare case. |
| **next-intl, a Jalali date library, TanStack Table** | One language, built-in calendar support and server-side paging make them unnecessary. |
| **Jest, as in the NestJS services** | Vitest runs our ES module dependencies and TypeScript without extra setup. |

## Consequences

- Page code never handles tokens or service addresses. A new API path needs one line in `src/server/bff/routes.ts`.
- **Several web replicas:** the shared refresh works inside one process. If two replicas refresh the same token at the same moment, one is refused and that user must log in again. In Phase 9, run one replica or use sticky sessions. A grace period in User Service would solve it fully (future work).
- A changed role takes effect at the next refresh, at most 15 minutes later (ADR-0009).
- Safari does not store `Secure` cookies on `http://localhost`. Use another browser locally. HTTPS in the cloud is not affected.
- Our services now see the web server as the caller. It passes on `X-Forwarded-For`, so the login limit still counts per customer. Kong must overwrite that header in Phase 7, or a caller could invent addresses.
