# Scene: one image that serves the API, live editing at /collab, and the web client.

FROM oven/bun:1.4 AS bun

# Install every dependency and build the web client.
FROM node:26-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/script/package.json packages/script/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run --filter @scene/web build

# Install only what the server needs at run time. The hoisted layout keeps one flat
# node_modules, and the workspace links in it point at ../../apps and ../../packages.
FROM node:26-slim AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/script/package.json packages/script/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --filter @scene/server --linker hoisted

FROM node:26-slim
ENV NODE_ENV=production \
	PORT=3000 \
	DATA_DIR=/data
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/tsconfig.json apps/server/
COPY apps/server/src apps/server/src
COPY apps/server/drizzle apps/server/drizzle
COPY packages/script/package.json packages/script/tsconfig.json packages/script/
COPY packages/script/src packages/script/src
COPY packages/shared/package.json packages/shared/tsconfig.json packages/shared/
COPY packages/shared/src packages/shared/src
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
	CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/instance`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
