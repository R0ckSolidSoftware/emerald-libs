# Build through pnpm textures: its launcher verifies this independently qualified native base.
ARG RENDERER_IMAGE
FROM node:26.12.1-bookworm-slim@sha256:28147155d47dc31abe0a46e0d12b59b2fb3d0a2dcc5dc65fce76a074180b16fe AS dependencies
WORKDIR /build
ENV HUSKY=0
COPY packages/textures/install-pnpm.mjs /tmp/install-pnpm.mjs
RUN node /tmp/install-pnpm.mjs /opt/pnpm && rm /tmp/install-pnpm.mjs
ENV PATH=/opt/pnpm:$PATH
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/cli/package.json apps/cli/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/importer/package.json packages/importer/package.json
COPY .husky/install.mjs .husky/install.mjs
RUN pnpm install --frozen-lockfile

FROM dependencies AS asset-bundle
COPY tsconfig.json ./
COPY packages/core/src ./packages/core/src
COPY packages/importer/src ./packages/importer/src
COPY packages/textures ./packages/textures
RUN node node_modules/vite/bin/vite.js build --config packages/textures/bundle.config.ts

FROM ${RENDERER_IMAGE} AS asset-generation
ARG EMERALD_RENDERER_IMAGE
ENV EMERALD_RENDERER_IMAGE=$EMERALD_RENDERER_IMAGE \
    EMERALD_RENDERER_LOCK=/opt/qualification/pnpm-lock.yaml
COPY --from=asset-bundle /build/build/icon-generator/ /opt/qualification/generator/
# Only what the export reads, so a snapshot-only change keeps this layer and the export cached.
COPY packages/core/data/icon-manifest.json packages/core/data/LICENSE* /data/
COPY --from=minecraft-seed / /seed/
# The cache has one writer; publication/export remains outside it and fails before packaging.
ARG ASSET_RUN=0
ARG ICON_CACHE_ID=emerald-official-icons-v1
RUN --mount=type=cache,id=${ICON_CACHE_ID},target=/icon-cache,sharing=locked \
    ASSET_RUN=$ASSET_RUN xvfb-run -a node /opt/qualification/generator/export.mjs

FROM scratch AS asset-export
COPY --from=asset-generation /export/ /
