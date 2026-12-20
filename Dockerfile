# Nuxt modules (nuxt-og-image) need real Node APIs at build time; Bun is only used to install and to run the output
FROM node:24-alpine AS builder

COPY --from=oven/bun:1-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app

COPY package.json bun.lock ./

# Skip postinstall (`nuxt prepare`): sources are not copied yet, `nuxt build` prepares on its own
RUN bun install --frozen-lockfile --ignore-scripts

COPY . .

ENV NITRO_PRESET=bun

ARG SITE_URL
ENV NUXT_MWAP_PUBLIC_SITE_URL=$SITE_URL

RUN bun run build

FROM oven/bun:1-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS runner

ARG VERSION
ARG BUILD_TIME
ARG SITE_URL

WORKDIR /app

COPY --from=builder --chown=bun:bun /app/.output ./.output

ENV NODE_ENV=production
# Read at runtime, so a container can be given another URL without a new build
ENV NUXT_PUBLIC_SITE_URL=$SITE_URL
ENV NUXT_SITE_URL=$SITE_URL
ENV NUXT_META_VERSION=$VERSION
ENV NUXT_META_BUILD_TIME=$BUILD_TIME

RUN mkdir -p /app/data/sites && chown -R bun:bun /app/data
VOLUME /app/data

USER bun

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["bun", ".output/server/index.mjs"]
