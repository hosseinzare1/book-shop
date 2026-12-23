# ADR-0018: Trust the customer address only on an internal gateway port

- **Status:** Accepted
- **Date:** 2026-12-23
- **Phase:** 7

## Context

[ADR-0007](0007-kong-gateway.md) chose Kong, and [ADR-0016](0016-web-foundation-and-bff.md) lets the web app call the APIs through it. A login from the website therefore passes Kong twice: browser → Kong → web app → Kong → User Service. Login limits must count per customer on that way too.

Kong normally appends the caller to `X-Forwarded-For`. User Service believes private addresses such as Kong's, so an invented first entry would become "the customer", and every request could claim a new one. If Kong always overwrites the header instead, all website customers share the web app's address. Kong's `trusted_ips` cannot separate the two cases: in Docker, the web app and outside callers both have changing private addresses.

## Decision

- **Two ports.** Port 8000 is public and always replaces `X-Forwarded-For` with the address of the connection. Port 8010 is not published. Only the web app uses it, and only there the header is kept.
- **Two login limits.** Kong allows 20 logins per minute and address, for all emails together. User Service keeps its 5 per minute, address and email.
- **Few lines of Lua** in `kong.yml` (`pre-function`, `post-function`) set the address, remove `/api`, replace strange request IDs and turn Kong's own errors into `problem+json`. Everything else is a standard plugin.
- **New problem type `service-unavailable` (503)** for a service that does not answer. The web app already used it.
- **Nothing else is published.** `make debug-ports` starts a small forwarder for direct access. The web app is included, because a direct caller could send it any address.
- **Kong 3.9.5**, the last open-source line with ready-made images.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Web app calls the services directly** | Simple, but skips the gateway's token check, limits and metrics, and changes ADR-0016. |
| **`trusted_ips` with a fixed address for the web app** | Needs a fixed subnet, which breaks two stacks on one computer and does not exist in Kubernetes. |
| **A secret header from the web app** | One more secret to create, share and rotate. |
| **A second Compose file that publishes the ports** | Recreates every service when switched on or off. The forwarder touches none. |

## Consequences

- Any container in the Docker network could use port 8010. In Phase 9 a NetworkPolicy must allow only the web app.
- Kong counts in memory. Several gateway replicas would each allow 20 logins; a shared Redis counter would fix that.
- On a laptop all browsers have the same address (Docker's), so they share the limit of 20.
- In the cloud a load balancer stands in front of Kong. Kong must then read the address from it (`trusted_ips`), otherwise all customers look like one.
- After a restart of a service, Kong may answer 503 for a few seconds until it asks DNS again.
