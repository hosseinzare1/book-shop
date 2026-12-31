# The online demo server

How to put BookShop on one small server with Docker Compose and HTTPS ([ADR-0019](../adr/0019-compose-online-kubernetes-on-minikube.md)). The pipeline that deploys to it is in [cicd.md](cicd.md).

Status: rehearsed on a laptop, not rented. The public demo runs in a [GitHub Codespace](codespaces.md) ([ADR-0023](../adr/0023-public-demo-in-codespaces.md)).

## What you need

| Item | Requirement |
|---|---|
| Server | 2 vCPU, 4 GB RAM, 40 GB disk (8 GB RAM is comfortable), Ubuntu 24.04 LTS, x86 or ARM |
| Name | a domain pointing to the server, or `<ip-with-dashes>.sslip.io` (free, no account) |
| Open ports | 22 (SSH), 80 and 443 (also 443/udp). Nothing else |
| Email | an SMTP account at a transactional email provider (host, port, user, password, sender address) |

## Set the server up (once)

Run these on the server as a user with `sudo`.

1. Updates, Docker and a swap file (memory spikes during updates):

   ```bash
   sudo apt-get update && sudo apt-get upgrade -y && sudo apt-get install -y curl openssl ca-certificates
   curl -fsSL https://get.docker.com | sudo sh
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

2. A user for deploys, with its own SSH key. Create the key pair on your computer (`ssh-keygen -t ed25519 -f bookshop-deploy -N ""`), then on the server:

   ```bash
   sudo adduser --disabled-password --gecos "" deploy
   sudo usermod -aG docker deploy
   sudo mkdir -p /opt/bookshop && sudo chown deploy: /opt/bookshop
   sudo -u deploy mkdir -m 700 -p /home/deploy/.ssh
   echo '<the content of bookshop-deploy.pub>' | sudo -u deploy tee -a /home/deploy/.ssh/authorized_keys
   ```

   A member of the `docker` group can do anything on the server, so keep that key only in GitHub.

3. Firewall: allow only 22, 80 and 443 in the provider's firewall. Docker publishes ports past `ufw`, so do not rely on `ufw` alone. The Compose setup publishes only 80 and 443.

4. Switch off password logins for SSH (`PasswordAuthentication no` in `/etc/ssh/sshd_config`, then `sudo systemctl restart ssh`). First make sure your own key works.

## Settings and secrets (once)

The first pipeline run copies the files to `/opt/bookshop` and then stops, because the settings are missing. Or copy them by hand:

```bash
git archive --format=tar.gz HEAD docker-compose.yml .env.example deploy/compose deploy/server scripts/server scripts/gen-jwt-keys.sh | ssh deploy@<server> 'tar -xzf - -C /opt/bookshop'
```

Then, on the server, as `deploy`:

```bash
cd /opt/bookshop && ./scripts/server/init-env.sh <your host name>
nano .env        # fill in SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM
```

`init-env.sh` writes random passwords and a new JWT key pair. The admin password is `ADMIN_PASSWORD` in `.env`. The file never leaves the server. `deploy.sh` refuses the example passwords of `.env.example`.

## Deploy

Normally the pipeline does it on every merge to `main`. It runs `scripts/server/deploy.sh <tag>`, which pulls the images, waits until every container is healthy, seeds the catalog and checks the site over HTTPS. If any step fails, it goes back to the previous tag by itself.

To go back by hand, either run the **deploy** workflow with an older tag, or on the server:

```bash
cd /opt/bookshop && ./scripts/server/deploy.sh sha-1a2b3c4
```

Database migrations only go forward. A migration must therefore keep the previous version of the code working.

Each update restarts containers, so the site is down for a few seconds. There is one copy of each service.

## Look at what runs

```bash
cd /opt/bookshop
export IMAGE_TAG=$(cat .current-tag)
docker compose -f docker-compose.yml -f deploy/server/compose.yml --env-file .env ps
docker compose -f docker-compose.yml -f deploy/server/compose.yml --env-file .env logs --tail=100 order-service
```

RabbitMQ's page, the databases and the services are not reachable from outside. There is no Mailpit and no Swagger UI on the server.

## Backup and restore

`scripts/server/backup.sh` dumps the five databases into `/opt/bookshop/backups/` and keeps seven. Run it every night (`crontab -e` as `deploy`):

```text
15 2 * * * cd /opt/bookshop && COMPOSE="docker compose -f docker-compose.yml -f deploy/server/compose.yml --env-file .env" ./scripts/server/backup.sh >>backups/backup.log 2>&1
```

A backup on the same disk does not survive losing the server. Copy it off now and then (`scp -r deploy@<server>:/opt/bookshop/backups .`). Keep a copy of `.env` and `.secrets/` in a password manager.

To restore, stop the application services, then:

```bash
export COMPOSE="docker compose -f docker-compose.yml -f deploy/server/compose.yml --env-file .env"
$COMPOSE stop user-service product-service order-service payment-service notification-service
./scripts/server/restore.sh backups/<time> --yes
$COMPOSE start user-service product-service order-service payment-service notification-service
```

## Rehearse on a laptop

```bash
make down              # the dev stack and the rehearsal do not fit in memory together
make server-rehearsal  # https://bookshop.test through Caddy, smoke test and end-to-end tests
./scripts/server/rehearse.sh down
```

It uses the same files as the server, with a local certificate, a fake inbox and images built here. It has its own volumes.

## Problems

| Symptom | Look at |
|---|---|
| No certificate, browser warns | The name must point to the server and ports 80 and 443 must be open. `logs caddy`. Let's Encrypt limits how often it issues a certificate, so fix the cause before retrying |
| `pull access denied` | The images are private. The pipeline logs the server in with a short-lived token. By hand: `docker login ghcr.io` with a token that has `read:packages` |
| Emails do not arrive | `logs notification-service`, then the provider's dashboard and the spam folder. The sender address must be verified at the provider |
| Login always answers 429 | All visitors share one address: Caddy must be the only way into Kong (no other proxy in front) |
