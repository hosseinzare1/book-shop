# Phase 10 — Robots that test and ship our code

> Keep the [CI/CD runbook](../docs/runbooks/cicd.md) open: it has the picture and the list of workflows.

## Two words

**CI** (continuous integration): every change is built and tested automatically before it can be merged.
**CD** (continuous delivery): every merged change is packaged and sent to the server automatically.

GitHub runs both. Each file in `.github/workflows/` is one pipeline: *when* it runs, on *which* machine, and a list of steps.

## What happens to a change

1. You open a pull request. Only the checks for the files you touched run.
2. If the running system can be affected, the `pr` pipeline starts the whole shop twice: once with Docker Compose, once on a small Kubernetes cluster called **kind** that exists for a few minutes.
3. You merge. The `deploy` pipeline builds the images for two processor types, stores them in GitHub's registry with the tag `sha-<commit>`, and tells the server to run that tag.
4. The server checks itself. If the site does not answer correctly, it goes back to the previous tag.

Until the server exists, step 4 is switched off with a setting (`DEPLOY_ENABLED`).

## One idea worth understanding: a tag is an address in time

`sha-1a2b3c4` always means exactly the code of commit `1a2b3c4`. Going back is therefore not "undo", but "run yesterday's package again". Nothing is rebuilt.

## See it working

On GitHub, open **Actions**. Click a run, then a job, then a step. To see a failure without breaking anything important, open a draft PR that changes a test's expected value and watch which job turns red.

## How to read a red run

Red job → first red step → read upwards from the last line. The message usually names a file or a test. If it looks like a network problem, use **Re-run failed jobs**.

## What to check when reviewing the PR

- Which secrets does the deploy job read, and who can see them? (Nobody: GitHub only gives them to the `production` environment.)
- Why is one action pinned to a long commit number instead of a version? (A tag can be moved to other code. A commit cannot.)
- Which workflow costs the most minutes, and what stops it from running for a typo fix?

## How you would ask an AI to build this

> Add GitHub Actions: path-filtered tests per service, a PR pipeline that deploys our Kubernetes manifests to a throwaway kind cluster and runs the end-to-end tests, and a main pipeline that builds multi-arch images, pushes them to GHCR, deploys to my server over SSH and rolls back when a health check fails. Keep the minutes low and pin third-party actions that can write or delete.
