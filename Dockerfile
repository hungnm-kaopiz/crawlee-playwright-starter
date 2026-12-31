FROM oven/bun:1.5.0 AS bun

# The Playwright version in this tag must match the one in package.json.
FROM apify/actor-node-playwright-chrome:24-1.66.1-slim

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

COPY --chown=myuser package.json bun.lock ./
RUN bun install --frozen-lockfile --production

COPY --chown=myuser src ./src

# Created here so that a volume mounted on it is writable by myuser.
RUN mkdir -p storage

ENV NODE_ENV=production \
    CRAWLEE_AVAILABLE_MEMORY_RATIO=0.75

# Replaces the image's xvfb entrypoint, which does not forward SIGTERM.
# Headful browsers need xvfb, so this image runs headless only.
ENTRYPOINT ["bun", "src/main.ts"]
