# CI/CD

GitHub Actions builds, tests and deploys BookShop. Workflows are in `.github/workflows/`.

## Pipelines

```mermaid
flowchart LR
    pr([Pull request]) --> ci["ci: docs, YAML,<br/>secrets, commit messages"]
    pr --> svc["ci-&lt;service&gt; / ci-web:<br/>lint, tests, image, Trivy"]
    pr --> api["contracts:<br/>OpenAPI, AsyncAPI, buf"]
    pr --> run["pr: Compose e2e<br/>+ kind deploy, e2e, k6"]
    merge([Merge to main]) --> build["deploy: build amd64 + arm64,<br/>push sha-&lt;commit&gt; to GHCR"]
    build --> dep["deploy over SSH,<br/>health checks, smoke test"]
    dep -->|fails| back["previous tag again"]
    cron([Weekly]) --> clean["ghcr-cleanup:<br/>keep the newest builds"]
```

| Workflow | Runs when | What it proves |
|---|---|---|
| `ci` | every PR and push to `main` | Markdown and YAML are clean, no secrets, Conventional Commits |
| `ci-<service>`, `ci-web` | files of that service change | lint, unit and integration tests with coverage, the image builds and has no fixable critical vulnerability |
| `contracts` | `docs/api/` or `proto/` change | the contracts are valid and not broken |
| `pr` | a PR can change the running system | **compose:** the whole stack, end-to-end and browser tests, `make verify`, chaos scripts. **kind:** the Kubernetes manifests deploy, end-to-end tests through the Kong ingress, NetworkPolicies, a k6 smoke test |
| `deploy` | merge to `main` that changes the system, or by hand | images in GHCR; the server runs the new tag and passes the smoke test |
| `ghcr-cleanup` | Mondays | old images are deleted |

## Turn on the deployment

Until the server exists, `deploy` only builds and pushes the images; its deploy job is skipped. To turn it on:

1. Set up the server ([server.md](server.md)).
2. In GitHub: *Settings → Environments → New environment* `production`, with the secrets:

   | Secret | Value |
   |---|---|
   | `SSH_HOST` | the server's address |
   | `SSH_USER` | `deploy` |
   | `SSH_PRIVATE_KEY` | the private half of the deploy key, including the BEGIN and END lines |
   | `SSH_KNOWN_HOSTS` | the output of `ssh-keyscan <server>`, after comparing its fingerprint with the server's (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server) |

3. *Settings → Secrets and variables → Actions → Variables*: `SITE_URL` = `https://<host name>` and `DEPLOY_ENABLED` = `true`.
4. *Actions → deploy → Run workflow* (empty tag).

The server pulls the private images with the job's own token, which expires with the job. No personal access token is stored anywhere. SMTP and database passwords stay in `.env` on the server, not in GitHub.

## Roll back

A failed health check or smoke test rolls back by itself. To go back by choice: *Actions → deploy → Run workflow* and type the older tag (`sha-1a2b3c4`, shown in earlier runs). Nothing is rebuilt.

## Read a failed run

1. *Actions* → the red run → the red job → the first red step. Read upwards from the end of its log.
2. A failed test names the test and the expected value. A failed `docker build` shows the Dockerfile line.
3. `pr` jobs print container states and logs in the last step. A Playwright failure also stores a trace under *Artifacts*.
4. `kind` job: `kubectl get pods` shows which pod is not ready, and the events show why (image, probe, memory).
5. `deploy`: the server's output says which step failed and whether it rolled back.
6. Re-run only the failed jobs (*Re-run failed jobs*) if the failure was the network.

## Minutes and storage

The repository is public. For public repositories GitHub currently says (checked on 2026-12-26):

| What | Rule | Our use |
|---|---|---|
| Minutes on standard runners (`ubuntu-latest`) | [free, without a monthly limit](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Larger runners always cost money | only standard runners |
| Jobs at the same time | [20 on the Free plan, at most 6 hours per job](https://docs.github.com/en/actions/reference/limits) | our own limit is 15 to 30 minutes per job |
| Cache | [10 GB per repository](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | full: GitHub removes the entries that were not used for the longest time, so some image builds start without a cache |
| Images in GHCR | [storage and traffic are currently free](https://docs.github.com/en/billing/concepts/product-billing/github-packages) | `ghcr-cleanup` keeps the newest builds |
| Workflows of pull requests from forks | [a person must approve the first run of a new contributor](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository) | the default is on. Read the changes to `.github/` and the scripts before approving |

We still save time, because a fast pipeline is easier to work with: path filters skip unrelated jobs, a new push cancels the older PR run, images are cached, and only `deploy` builds for two architectures. The `pr` pipeline takes the longest.

Public also means that everybody can read the logs and download the artifacts of every run. Never print a secret or real customer data in a workflow. Making the repository public did not make the images public: that is a separate setting of each package.
