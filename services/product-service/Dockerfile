# syntax=docker/dockerfile:1
# Product Service image (from the user-service blueprint). Build from the REPO ROOT:
#   docker build -f services/product-service/Dockerfile -t bookshop/product-service .
# Multi-arch: docker buildx build --platform linux/amd64,linux/arm64 ... (no arch-specific steps).
#
# MongoDB needs no migration image: the service creates its collections (with JSON Schema
# validators) and indexes at startup. The image also carries the gRPC contract (.proto,
# loaded at runtime) and the catalog seed files used by `make seed`.

ARG NODE_VERSION=26.14.0

# ---------------------------------------------------------------- build stage
FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0
RUN npm install -g pnpm@12.26.0
WORKDIR /repo

# 1. Dependencies only (cached until the lockfile or package.json changes).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY services/product-service/package.json services/product-service/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bookshop/product-service

# 2. Source, build, then a self-contained production folder (/out) with prod deps only.
COPY services/product-service services/product-service
RUN pnpm --filter @bookshop/product-service build \
 && pnpm --filter @bookshop/product-service deploy --prod /out

# --------------------------------------------------- runtime target (default)
FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production PORT=4002 GRPC_PORT=5002 GRPC_PROTO_DIR=/app/proto SEED_DIR=/app/seed
WORKDIR /app
COPY --from=build --chown=node:node /out ./
COPY --chown=node:node proto/product/v1/product.proto proto/product/v1/
COPY --chown=node:node scripts/seed/books.json scripts/seed/categories.json seed/
# Non-root (uid 1000, the "node" user of the official image).
USER node
EXPOSE 4002 5002
# node is PID 1 and receives SIGTERM directly -> Nest's graceful shutdown hooks run.
CMD ["node", "dist/main.js"]
