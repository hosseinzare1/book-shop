# ADR-0011: Build a Persian website and keep all contracts in English

- **Status:** Accepted
- **Date:** 2026-12-14
- **Phase:** 1

## Context

BookShop is an Iranian online shop: customers read Persian, right to left, use the Solar Hijri (Jalali) calendar and think in Toman, while prices are legally in rials. The catalog comes from Open Library (English titles and authors). Developers, logs, tests, the course report and the teammates' AI agents work in English. We must decide where Persian appears and where it does not, so that every service stays simple.

## Decision

| Layer | Language and format |
|---|---|
| REST APIs, gRPC, events, logs, database values | **English**. UTC ISO-8601 times. Money in **whole rials** (`IRR`). |
| API errors | English `title`/`detail`/`message` for developers, plus **stable codes** clients translate: the problem `type` slug and a `code` on every field error ([catalogue](../api/README.md#errors-rfc-9457-problem-details)). |
| Web app (Phase 8) | **Persian, RTL** (`lang="fa" dir="rtl"`). Maps problem types and field codes to Persian messages in one place. Dates in the **Jalali calendar, Asia/Tehran**; prices in **Toman** (rials ÷ 10); Persian digits. |
| Emails and SMS (Phase 6) | **Persian**: RTL HTML templates in Notification Service, same date and price formatting. Events carry data only, never display text. |
| Catalog data | Open Library as fetched (English titles/authors). Category display names are Persian (`categories.name`), slugs English. |
| Customer data | Iranian formats: mobile `+989xxxxxxxxx` (E.164), 10-digit postal code, `country` default `IR`. |

All localization (translation, calendar, digits, currency display) happens **only at the edges**: the web app and Notification's templates.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **APIs return Persian messages** (`Accept-Language: fa`) | Every service needs translation files; logs and tests get Persian strings; Huma/NestJS validators would need custom messages everywhere. |
| **English website** | Unnatural for the target users. |
| **Persian book catalog** | Open Library has few Persian records with covers and clear terms; a hand-curated set would be small and uncited. |
| **Prices stored in Toman** | Toman is a display convention; rials are the official unit and avoid a second conversion. |

## Consequences

- Services and contracts stay identical to an English shop; only the web app and email templates need Persian skills.
- The web app needs an RTL-capable component library, a Jalali date library and an error-code → Persian message map (chosen in Phase 8).
- Mixed-direction text (English book titles inside Persian sentences) needs bidi-aware markup in the UI and emails.
- Adding another language later means adding translations at the edges only.
