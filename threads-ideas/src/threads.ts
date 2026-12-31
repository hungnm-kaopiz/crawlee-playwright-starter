import type { Browser, BrowserContext, Page } from 'playwright';
import { BlockedError, NotFoundError, type Source } from './collect.ts';
import { parseAccount, parseComments, parseSearch, type Comment } from './parse.ts';
import type { TopicPost } from './select.ts';
import { classify, type Subtopic } from './topics.ts';

/** Time between the starts of two page loads, across all open pages. */
const START_INTERVAL_MS = 1000;
const TIMEOUT_MS = 30_000;
const SCROLL_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 2000;
/** Posts that an account page contains before scrolling. */
const FIRST_POSTS = 4;

const SITE = 'https://www.threads.com';

/** Accepts "zuck", "@zuck" and a link to the account. */
export function accountName(value: string): string {
    const name = value.trim().replace(/^https?:\/\/(www\.)?threads\.(com|net)\//i, '').replace(/^@/, '').split(/[/?#]/)[0]!;
    if (!/^[\w.]+$/.test(name)) throw new Error(`Tên tài khoản không hợp lệ: "${value}"`);
    return name.toLowerCase();
}

/** Reads what Threads shows to visitors who are not logged in. */
export class Threads {
    private nextStart = 0;

    private constructor(
        /** The first HTML already has the data of search and post pages, so nothing else is loaded. */
        private readonly documents: BrowserContext,
        private readonly scripted: BrowserContext,
    ) {}

    static async open(browser: Browser): Promise<Threads> {
        const documents = await browser.newContext({ locale: 'vi-VN', javaScriptEnabled: false });
        await documents.route('**/*', (route) =>
            route.request().resourceType() === 'document' ? route.continue() : route.abort(),
        );
        const scripted = await browser.newContext({ locale: 'vi-VN' });
        await scripted.route('**/*', (route) =>
            ['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue(),
        );
        return new Threads(documents, scripted);
    }

    searchSource(searched: Subtopic, subtopics: Subtopic[]): Source {
        return {
            label: `${searched.topic} / ${searched.subtopic} (${searched.search})`,
            load: () =>
                this.withPage(this.documents, async (page) => {
                    const html = await this.goto(page, `${SITE}/search?q=${encodeURIComponent(searched.search)}&serp_type=default`);
                    const found = parseSearch(html);
                    const posts = found.flatMap((post) => {
                        const match = classify(post, subtopics, searched);
                        return match ? [{ ...post, group: match.group, topic: match.topic, subtopic: match.subtopic }] : [];
                    });
                    return { posts, seen: found.length };
                }),
        };
    }

    accountSource(name: string): Source {
        return {
            label: `@${name}`,
            load: () =>
                this.withPage(this.scripted, async (page) => {
                    const html = await this.goto(page, `${SITE}/@${name}`);
                    const first = parseAccount([html], name);
                    const more = first.length < FIRST_POSTS ? '' : await scrollForMore(page);
                    const posts = parseAccount([html, more], name).map((post) => ({
                        ...post, group: 'Tài khoản', topic: `@${name}`, subtopic: 'Bài viết',
                    }));
                    if (posts.length === 0) throw new NotFoundError('tài khoản không có bài công khai');
                    return { posts, seen: posts.length };
                }),
        };
    }

    comments(post: TopicPost, max: number): Promise<Comment[]> {
        return this.withPage(this.documents, async (page) => {
            const html = await this.goto(page, post.url);
            // Threads sends visitors of a deleted post to its home page, which has comments of other posts.
            if (!page.url().includes(post.code)) throw new NotFoundError('bài đã bị xóa hoặc không còn công khai');
            if (!html.includes(`"code":"${post.code}"`)) throw new Error('trang không có dữ liệu');
            return parseComments(html, post.author, max);
        });
    }

    private async withPage<T>(context: BrowserContext, work: (page: Page) => Promise<T>): Promise<T> {
        const start = Math.max(Date.now(), this.nextStart);
        this.nextStart = start + START_INTERVAL_MS;
        await Bun.sleep(start - Date.now());
        const page = await context.newPage();
        try {
            return await work(page);
        } finally {
            await page.close();
        }
    }

    private async goto(page: Page, url: string): Promise<string> {
        // Not 'commit': reading the body of a stalled response has no timeout of its own.
        const open = () => page.goto(url, { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS });
        const response = await open().catch(async () => {
            await Bun.sleep(RETRY_DELAY_MS);
            return open();
        });
        const status = response?.status() ?? 0;
        if ([401, 403, 429].includes(status)) throw new BlockedError(`Threads từ chối truy cập (HTTP ${status})`);
        if (new URL(page.url()).pathname.startsWith('/login')) {
            // Threads also does this for accounts that do not exist, so there it is not a sign of being blocked.
            if (new URL(url).pathname.match(/^\/@[^/]+$/)) throw new NotFoundError('tài khoản không tồn tại hoặc không cho khách xem');
            throw new BlockedError('Threads đòi đăng nhập');
        }
        return (await response?.text()) ?? '';
    }
}

/** Threads loads about 20 more posts on the first scroll, then asks visitors to log in. */
async function scrollForMore(page: Page): Promise<string> {
    let done = false;
    const more = page
        .waitForResponse(
            async (response) => response.url().includes('/graphql') && (await response.text()).includes('"like_count"'),
            { timeout: SCROLL_TIMEOUT_MS },
        )
        .then((response) => response.text())
        .catch(() => '')
        .finally(() => (done = true));
    while (!done) {
        await page.mouse.wheel(0, 5000);
        await Bun.sleep(300);
    }
    return more;
}
