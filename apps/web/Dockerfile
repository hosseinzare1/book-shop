# syntax=docker/dockerfile:1
# Web app image. Build from the REPO ROOT:
#   docker build -f apps/web/Dockerfile -t bookshop/web .
# Multi-arch: docker buildx build --platform linux/amd64,linux/arm64 ... (no arch-specific steps).

ARG NODE_VERSION=26.14.0

# ---------------------------------------------------------------- build stage
FROM node:${NODE_VERSION}-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH HUSKY=0 NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.26.0
WORKDIR /repo

# 1. Dependencies only (cached until the lockfile or package.json changes).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @bookshop/web

# 2. Source and build. The API types are committed, so docs/ is not needed here.
COPY apps/web apps/web
RUN pnpm --filter @bookshop/web build

# --------------------------------------------------- runtime target (default)
FROM node:${NODE_VERSION}-slim AS runtime
# HOSTNAME: listen on every interface of the container, not only on its own name.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# "standalone" = the server plus only the dependencies it uses.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# Non-root (uid 1000, the "node" user of the official image).
USER node
# Book covers are kept here. The folder must exist, so that a volume on it belongs to this user.
RUN mkdir -p apps/web/.next/cache
EXPOSE 3000
# node is PID 1 and receives SIGTERM directly, so Next.js finishes open requests first.
CMD ["node", "apps/web/server.js"]
