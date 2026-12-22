# syntax=docker/dockerfile:1
# Notification Service image (from the user-service blueprint). Build from the REPO ROOT:
#   docker build -f services/notification-service/Dockerfile -t bookshop/notification-service .
# Multi-arch: docker buildx build --platform linux/amd64,linux/arm64 ... (no arch-specific steps).
#
# MongoDB needs no migration image: the service creates its indexes at startup.

ARG NODE_VERSION=26.14.0

# ---------------------------------------------------------------- build stage
FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0
RUN npm install -g pnpm@12.26.0
WORKDIR /repo

# 1. Dependencies only (cached until the lockfile or package.json changes).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY services/notification-service/package.json services/notification-service/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bookshop/notification-service

# 2. Source, build, then a self-contained production folder (/out) with prod deps only.
COPY services/notification-service services/notification-service
RUN pnpm --filter @bookshop/notification-service build \
 && pnpm --filter @bookshop/notification-service deploy --prod /out

# --------------------------------------------------- runtime target (default)
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production PORT=4005
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Non-root (uid 1000, the "node" user of the official image).
USER node
EXPOSE 4005
# node is PID 1 and receives SIGTERM directly -> Nest's graceful shutdown hooks run.
CMD ["node", "dist/main.js"]
