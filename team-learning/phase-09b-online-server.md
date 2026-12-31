# Phase 9b — Putting the shop on the internet

> Read [the ADR](../docs/adr/0019-compose-online-kubernetes-on-minikube.md) first. The short version: free Kubernetes in the cloud asked for a payment card, so the public demo uses Docker Compose on one small server, and Kubernetes runs on a laptop.

**Where we are:** the server setup below is ready and rehearsed on a laptop, but we did not rent a server. We only need the shop online while we present it, so it runs in a **GitHub Codespace**: a free, temporary Linux machine that we switch on with one command and stop afterwards ([ADR](../docs/adr/0023-public-demo-in-codespaces.md), [how to start it](../docs/runbooks/codespaces.md)).

## What we built

The same containers as `make up`, with three differences:

| Laptop (`make up`) | Server |
|---|---|
| builds the images | downloads finished images from GitHub |
| `http://localhost:8000` | `https://your-name`, with a real certificate |
| example passwords, fake inbox | random passwords, real email provider |

**Caddy** is a new, small program in front of Kong. It gets an HTTPS certificate from Let's Encrypt by itself and passes visitors on. Why HTTPS matters here: our login cookies are marked `Secure`, so a browser sends them only over HTTPS.

## One idea worth understanding: who is calling?

Kong limits how often one address may try to log in. With Caddy in front, every visitor reaches Kong *from Caddy*. If Kong counted Caddy's address, one impatient visitor would lock out everybody. So Caddy writes the visitor's real address in a header, and Kong believes that header only on an internal port that nobody outside can reach. A visitor who invents the header gets it overwritten. One of the end-to-end tests checks exactly this.

## See it working

```bash
make down              # both setups do not fit in memory together
make server-rehearsal  # https://bookshop.test, all end-to-end tests through HTTPS
./scripts/server/rehearse.sh down
```

You should see four `PASS` lines and then `fail 0`.

## Deploys that undo themselves

`scripts/server/deploy.sh` starts the new version and then asks the site real questions: is the book list there, is the login page Persian, is a private page refused? If any answer is wrong, it starts the previous version again. This limits damage; it does not undo database changes. We tried it on a laptop with a deliberately broken website: the deploy failed and the previous version came back.

## What to check when reviewing the PR

- In `deploy/server/compose.yml`: which services publish a port? Only Caddy should.
- Is any password written in a file that is committed?
- What would you lose if the server's disk broke today? (Read "Backup and restore" in the [runbook](../docs/runbooks/server.md).)

## How you would ask an AI to build this

> Make our Docker Compose project deployable to one small server: HTTPS with automatic certificates, only web ports public, images from a registry, random secrets created on the server, a deploy script that rolls back when a health check fails, and backups. Rehearse it locally and run the end-to-end tests through HTTPS.
