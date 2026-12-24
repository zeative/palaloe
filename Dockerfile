# syntax=docker/dockerfile:1
#
# Both services, one file:
#   docker build --target api -t palaloe-api .
#   docker build --target web -t palaloe-web .
# Nothing about a deployment is built in: everything is read when it starts.

FROM oven/bun:1.5.0-slim AS base
WORKDIR /app

# Only the manifests, so editing source does not reinstall everything.
FROM base AS manifests
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/

# ---- API ---------------------------------------------------------------------
FROM manifests AS api-build
RUN bun install --frozen-lockfile --production --filter @palaloe/api
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN cd apps/api && bunx --bun prisma generate

FROM base AS api
ENV NODE_ENV=production
COPY --from=api-build --chown=bun:bun /app ./
USER bun
WORKDIR /app/apps/api
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s CMD ["bun", "-e", "process.exit((await fetch(`http://127.0.0.1:${process.env.PORT || 8000}/health`)).ok ? 0 : 1)"]
# Migrates, then becomes the server, so it gets the stop signal itself.
CMD ["sh", "-c", "bunx --bun prisma migrate deploy && exec bun src/index.ts"]

# ---- Web ---------------------------------------------------------------------
# Bun installs and Node builds: `next build` does not run on Bun.
FROM node:24-slim AS web-build
WORKDIR /app
COPY --from=base /usr/local/bin/bun /usr/local/bin/bun
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @palaloe/web
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN cd apps/web && npx --no-install next build

FROM node:24-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3002 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public apps/web/public
USER node
EXPOSE 3002
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/icon.svg`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
