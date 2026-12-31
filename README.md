# Crawlee + PlaywrightCrawler + Bun

Starter for running `PlaywrightCrawler` on Bun in production. Pinned to Bun 1.5.0, Crawlee 4.0.2 and Playwright 1.66.1.

## Local

```sh
bun install
bun run browsers   # once, downloads Chromium
bun run dev
bun run typecheck
```

## Production

```sh
docker build -t crawler .
docker run --init --ipc=host -m 2g \
  --security-opt seccomp=seccomp_profile.json \
  -v crawler-data:/home/myuser/storage \
  crawler
```

- `seccomp_profile.json` comes from [Playwright](https://playwright.dev/docs/docker) (Apache-2.0). It lets Chromium run its sandbox as a non-root user; without it the browser does not start.
- `--ipc=host` gives Chromium enough shared memory. On Kubernetes, mount a memory-backed `/dev/shm` instead.
- On SIGTERM the crawler finishes its open pages, then exits. Allow time for that, e.g. `docker stop -t 60`.
- Each start clears the default storage. Set `CRAWLEE_PURGE_ON_START=false` to resume a stopped crawl.
- The exit code is 1 if any request failed.
- When upgrading Playwright, change it in `package.json` and in the `Dockerfile` image tag together.

## Also in this repo

- [`threads-ideas/`](threads-ideas/): a standalone tool that collects public Threads posts for content ideas. It has its own `package.json`.

## Links

- [Documentation](https://crawlee.dev/js/api/playwright-crawler/class/PlaywrightCrawler)
- [Examples](https://crawlee.dev/js/docs/examples/playwright-crawler)
