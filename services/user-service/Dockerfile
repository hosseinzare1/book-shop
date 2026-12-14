# syntax=docker/dockerfile:1
# User Service image (the blueprint for every NestJS service). Build from the REPO ROOT:
#   docker build -f services/user-service/Dockerfile -t bookshop/user-service .                  # app
#   docker build -f services/user-service/Dockerfile --target migrate -t bookshop/user-service-migrate .
# Multi-arch: docker buildx build --platform linux/amd64,linux/arm64 ... (no arch-specific steps).
#
# Two targets keep the runtime image small: the Prisma CLI (only needed to apply migrations)
# lives in the one-shot `migrate` image, run before the app (compose service / K8s init container).

ARG NODE_VERSION=26.14.0

# ---------------------------------------------------------------- build stage
FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0
# Prisma's schema engine (used by `migrate deploy`) needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@12.26.0
WORKDIR /repo

# 1. Dependencies only (cached until the lockfile or package.json changes).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY services/user-service/package.json services/user-service/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bookshop/user-service

# 2. Source, build, then a self-contained production folder (/out) with prod deps only.
COPY services/user-service services/user-service
RUN pnpm --filter @bookshop/user-service build \
 && pnpm --filter @bookshop/user-service deploy --prod /out

# ------------------------------------------------- migrate target (one-shot job)
FROM build AS migrate
WORKDIR /repo/services/user-service
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

# --------------------------------------------------- runtime target (default)
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production PORT=4001
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Non-root (uid 1000, the "node" user of the official image).
USER node
EXPOSE 4001
# node is PID 1 and receives SIGTERM directly -> Nest's graceful shutdown hooks run.
CMD ["node", "dist/main.js"]
