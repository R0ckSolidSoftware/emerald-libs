# Native rendering base; application sources are deliberately supplied by later stages.
ARG SOURCE_DATE_EPOCH=1757289600
FROM node:24.8.0-bookworm-slim@sha256:cadbfafeb6baf87eaaffa40b3640209c4b7fd38cebde65059d15bc39cd636b85
ARG SOURCE_DATE_EPOCH
ENV SOURCE_DATE_EPOCH=$SOURCE_DATE_EPOCH LIBGL_ALWAYS_SOFTWARE=1 \
    PYTHONHASHSEED=0 PYTHONDONTWRITEBYTECODE=1 NODE_DISABLE_COMPILE_CACHE=1
WORKDIR /opt/qualification
COPY --chmod=0644 renderer-packages.txt /renderer-packages.txt
RUN printf '%s\n' \
    'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261002T000000Z bookworm main' \
    'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261002T000000Z bookworm-updates main' \
    'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/20261002T000000Z bookworm-security main' \
    > /etc/apt/sources.list \
    && rm /etc/apt/sources.list.d/debian.sources \
    && apt-get -o APT::Update::Error-Mode=any update \
    && xargs apt-get install -y --no-install-recommends < /renderer-packages.txt \
    && rm -rf /var/lib/apt/lists/* /var/log/* /var/cache/apt/archives/* \
    && rm -f /var/cache/ldconfig/aux-cache \
    && ln -s /usr/bin/python3 /usr/bin/python
COPY --chmod=0644 install-pnpm.mjs /tmp/install-pnpm.mjs
RUN node /tmp/install-pnpm.mjs /opt/pnpm && rm /tmp/install-pnpm.mjs
ENV PATH=/opt/pnpm:$PATH
COPY --chmod=0644 package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Rendering needs the installed modules, without pnpm's timestamped installation metadata.
RUN pnpm install --frozen-lockfile \
    && rm -rf /root/.local/share/pnpm/store /root/.local/state/pnpm /root/.cache /tmp/* /var/log/* \
    && rm -f node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json \
    && find node_modules -type f -name '*.log' -delete
ENV NODE_PATH=/opt/qualification/node_modules
WORKDIR /evidence
CMD ["xvfb-run", "-a", "node"]
