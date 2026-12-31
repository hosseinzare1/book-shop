# ADR-0023: Show the public demo from a GitHub Codespace

- **Status:** Accepted
- **Date:** 2026-12-31
- **Phase:** 9b

## Context

[ADR-0019](0019-compose-online-kubernetes-on-minikube.md) planned one small rented server for the public demo. The offers we compared that are always on and have 4 GB of memory cost money or ask for a payment card. The shop only has to be online while we present it.

## Decision

- **The public demo runs in a GitHub Codespace**, started before a presentation and stopped after it. It is a temporary Linux machine (4 cores, 16 GB RAM, 32 GB disk) with a public HTTPS address.
- **It runs the normal Compose stack**, with the images built there. `make codespace` creates random passwords, starts everything, makes port 8000 public and runs the smoke test.
- **Only Kong's port 8000 is public.** Mailpit is the inbox, on a port that only the owner of the codespace can open.
- **The server setup stays in the repository** (`deploy/server/`, `scripts/server/`), rehearsed but unused. The pipeline still builds and pushes the images; its deploy job stays off (`DEPLOY_ENABLED`).

The rest of ADR-0019 does not change: Kubernetes runs on Minikube.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Small rented server** (ADR-0019) | A monthly cost for a demo that is needed for a few hours. |
| **Oracle Cloud Always Free** | Needs a payment card. |
| **Cloudflare Quick Tunnel from a laptop** | Free without an account, but the demo then depends on the presenter's laptop and its connection. Kept as the backup plan. |

## Consequences

- No cost and no card. The free allowance is 120 core-hours a month, about 30 hours on this machine; without a card, GitHub blocks further use instead of charging.
- The link works only while the codespace runs. It stops after its idle timeout (at most 4 hours) and is deleted after 30 days without use, with its data.
- A new codespace has a new address and an empty shop with the seeded catalog.
- Kong sees all visitors as one address, so they share the limit of 20 logins per minute.
- Emails go to Mailpit, not to real inboxes.
- The pipeline does not deploy to a public site by itself. Its automatic deploy is shown on the throwaway kind cluster.
