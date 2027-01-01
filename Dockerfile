# syntax=docker/dockerfile:1
#
# Everything of ours, one file:
#   docker build --target api -t palaloe-api .
#   docker build --target web -t palaloe-web .
#   docker build --target proxy -t palaloe-proxy .
#   docker build --target updater -t palaloe-updater .
# Nothing about a deployment is built in: everything is read when it starts.

FROM oven/bun:1.5.0-slim AS base
WORKDIR /app

# Only the manifests, so editing source does not reinstall everything.
FROM base AS manifests
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/site/package.json apps/site/
COPY packages/contracts/package.json packages/contracts/

# ---- Video thumbnails ----------------------------------------------------------
# WhatsApp shows a picture before a video plays, which takes ffmpeg. All of it is
# 150 MB; what draws one frame of an MP4, and the wave of a voice message, is 6.
# LGPL, built from its own source: ffmpeg.org.
FROM alpine:3.25 AS ffmpeg
RUN apk add --no-cache build-base nasm xz zlib-dev zlib-static
ARG FFMPEG_VERSION=8.1.4
ARG FFMPEG_SHA256=8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
RUN wget -qO /ffmpeg.tar.xz https://ffmpeg.org/releases/ffmpeg-$FFMPEG_VERSION.tar.xz \
  && echo "$FFMPEG_SHA256  /ffmpeg.tar.xz" | sha256sum -c - \
  && mkdir /src && tar xJf /ffmpeg.tar.xz -C /src --strip-components=1
RUN cd /src && ./configure --disable-everything --disable-autodetect --disable-doc \
    --disable-network --disable-debug --disable-ffplay --enable-small --enable-zlib \
    --extra-ldflags=-static \
    --enable-protocol=file,pipe \
    --enable-demuxer=mov,matroska,avi,mp3,ogg,aac,amr,wav \
    --enable-parser=h264,hevc,av1,vp9,mpeg4video,aac,opus,mpegaudio \
    --enable-decoder=h264,hevc,vp8,vp9,mpeg4,h263,mjpeg,opus \
    --enable-bsf=h264_mp4toannexb,hevc_mp4toannexb \
    --enable-filter=scale,format,null,fps,aresample,aformat,anull \
    --enable-encoder=png,pcm_s8 --enable-muxer=image2,pcm_s8 >/dev/null \
  && make -j"$(nproc)" >/dev/null 2>&1 && strip ffmpeg ffprobe \
  && mkdir /out && cp ffmpeg ffprobe /out/

# ---- WhatsApp by QR code -------------------------------------------------------
# From source, with calls in it (apps/api/engine). Takes a few minutes the first
# time, and none after that unless its folder changes.
FROM golang:1.27-alpine AS engine
RUN apk add --no-cache git
COPY apps/api/engine /engine
RUN mkdir /out && /engine/build.sh /out/gowa && rm -rf /root/.cache /go/pkg

# To have it on this machine: bun run whatsapp:build
FROM scratch AS engine-only
COPY --from=engine /out /

# ---- API ---------------------------------------------------------------------
# Everything it needs in one file, so nothing of node_modules comes along.
FROM manifests AS api-build
RUN bun install --frozen-lockfile --filter @palaloe/api
COPY tsconfig.base.json CHANGELOG.md ./
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN cd apps/api \
  && bunx --bun prisma generate \
  && bun build src/index.ts --target=bun --minify-whitespace --minify-syntax \
    --external '@evan/opus/*' --outfile=/out/index.js \
  && bun build src/pkg/scan/child.ts --target=bun --minify-whitespace \
    --minify-syntax --outfile=/out/scan.js \
  && mkdir -p /out/node_modules/@evan/opus \
  && cp -RL node_modules/@evan/opus/wasm node_modules/@evan/opus/package.json node_modules/@evan/opus/LICENSE /out/node_modules/@evan/opus/ \
  && cp -r prisma/migrations /out/ && mkdir -p /out/prisma && mv /out/migrations /out/prisma/ \
  && mkdir /files && touch /files/.keep

FROM oven/bun:1.5.0-distroless AS api
ENV NODE_ENV=production WHATSAPP_WEB_ENGINE=/app/gowa FILES_DIR=/data
WORKDIR /app
COPY --from=ffmpeg /out /usr/local/bin/
COPY --from=api-build /out ./
COPY --from=engine /out ./
# Photos and files, unless a bucket keeps them. A volume here outlives the image.
COPY --from=api-build --chown=65532:65532 /files /data
# Nobody: the image has no shell and no packages either.
USER 65532
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s CMD ["bun", "-e", "process.exit((await fetch(`http://127.0.0.1:${process.env.PORT || 8000}/health`)).ok ? 0 : 1)"]
# Applies its migrations, then serves.
CMD ["index.js"]

# ---- Web ---------------------------------------------------------------------
# Bun installs and Node builds: `next build` does not run on Bun.
FROM node:26-slim AS web-build
WORKDIR /app
COPY --from=base /usr/local/bin/bun /usr/local/bin/bun
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @palaloe/web
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1
# Pictures are shown as they are (next.config.ts): 35 MB of tools to resize them
# would come along for nothing.
RUN cd apps/web && npx --no-install next build \
  && rm -rf .next/standalone/node_modules/.bun/@img* .next/standalone/node_modules/.bun/sharp*

FROM node:26-alpine AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3002 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public apps/web/public
USER node
EXPOSE 3002
# wget, not node: starting node takes four times the work of what it checks.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s CMD wget -q --spider http://127.0.0.1:$PORT/brand/icon.svg
# Left alone, Node takes 300 MB before it cleans up after itself; 160 is plenty.
CMD ["node", "--max-old-space-size=160", "--max-semi-space-size=4", "apps/web/server.js"]

# ---- Proxy -------------------------------------------------------------------
# With its settings inside: a panel deploys from a copy of the repository that is
# gone, or moved, by the next deploy.
FROM caddy:2-alpine AS proxy
COPY Caddyfile /etc/caddy/Caddyfile

# ---- Updater -----------------------------------------------------------------
FROM docker:29-cli AS updater
COPY apps/updater/updater.sh /updater.sh
CMD ["/updater.sh"]
