// For more information, see https://crawlee.dev/
import { PlaywrightCrawler } from 'crawlee';

import { router } from './routes.js';

const startUrls = ['https://crawlee.dev'];

const crawler = new PlaywrightCrawler({
    // proxyConfiguration: new ProxyConfiguration({ proxyUrls: ['...'] }),
    requestHandler: router,
    // Comment this option to scrape the full website.
    maxRequestsPerCrawl: 20,
    maxConcurrency: 5,
    headless: true,
    launchContext: {
        launchOptions: {
            // In Docker this needs seccomp_profile.json, see README.md.
            chromiumSandbox: true,
            // Playwright would close the browser on these signals and abort open pages.
            // We stop the crawler ourselves below, so in-flight requests can finish.
            handleSIGTERM: false,
            handleSIGINT: false,
            handleSIGHUP: false,
        },
    },
});

// Sent by `docker stop` and Kubernetes. Crawlee already handles SIGINT (Ctrl+C) itself.
process.once('SIGTERM', () => crawler.stop('Received SIGTERM'));

const stats = await crawler.run(startUrls);

process.exit(stats.requestsFailed > 0 ? 1 : 0);
