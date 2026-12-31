import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium, type Page } from 'playwright';
import { parseComments, parseSearch, type Post } from './parse.ts';
import { aiPrompt, commentsCsv, markdown, postsCsv, type Result } from './report.ts';
import { matchesKeyword, selectPosts } from './select.ts';

const DELAY_MS = 4000;
const HOUR_MS = 3_600_000;

const { values: args } = parseArgs({
    options: {
        topics: { type: 'string', default: 'topics.json' },
        date: { type: 'string' },
        hours: { type: 'string', default: '24' },
        'max-posts': { type: 'string', default: '30' },
        'max-comments': { type: 'string', default: '30' },
        'min-comments': { type: 'string', default: '3' },
    },
});

function numberArg(name: 'hours' | 'max-posts' | 'max-comments' | 'min-comments'): number {
    const value = Number(args[name]);
    if (!Number.isInteger(value) || value < 0) throw new Error(`--${name} phải là số nguyên không âm`);
    return value;
}

/** Threads is refusing us. We stop instead of retrying or working around it. */
class BlockedError extends Error {}

async function loadHtml(page: Page, url: string): Promise<string> {
    await Bun.sleep(DELAY_MS);
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const status = response?.status() ?? 0;
    if (status === 401 || status === 403 || status === 429 || new URL(page.url()).pathname.startsWith('/login')) {
        throw new BlockedError(`Threads từ chối truy cập (HTTP ${status}, ${page.url()})`);
    }
    return page.content();
}

const now = new Date();
const from = args.date ? new Date(`${args.date}T00:00:00`) : new Date(now.getTime() - numberArg('hours') * HOUR_MS);
if (Number.isNaN(from.getTime())) throw new Error('--date phải có dạng YYYY-MM-DD');
const to = args.date ? new Date(from.getTime() + 24 * HOUR_MS) : now;
const label = args.date ?? now.toLocaleDateString('sv-SE');
const topics: Record<string, string[]> = await Bun.file(args.topics).json();
const maxComments = numberArg('max-comments');

const browser = await chromium.launch();
const results: Result[] = [];
let blocked = false;

try {
    const page = await browser.newPage({ locale: 'vi-VN' });
    await page.route('**/*', (route) =>
        ['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue(),
    );

    const byTopic = new Map<string, Post[]>();
    try {
        for (const [topic, keywords] of Object.entries(topics)) {
            const posts: Post[] = [];
            for (const keyword of keywords) {
                const found = parseSearch(
                    await loadHtml(page, `https://www.threads.com/search?q=${encodeURIComponent(keyword)}&serp_type=default`),
                );
                const matching = found.filter((post) => matchesKeyword(post, keyword));
                console.log(`${topic} / ${keyword}: ${matching.length}/${found.length} bài đúng từ khóa`);
                posts.push(...matching);
            }
            byTopic.set(topic, posts);
        }
    } catch (error) {
        if (!(error instanceof BlockedError)) throw error;
        blocked = true;
        console.error(error.message);
    }

    const selected = selectPosts(byTopic, {
        from,
        to,
        maxPosts: numberArg('max-posts'),
        minComments: numberArg('min-comments'),
    });
    console.log(`Chọn ${selected.length} bài`);

    for (const [index, post] of selected.entries()) {
        let topComments: Result['topComments'] = [];
        if (!blocked) {
            try {
                topComments = parseComments(await loadHtml(page, post.url), post.author, maxComments);
                console.log(`[${index + 1}/${selected.length}] ${post.topic}: ${topComments.length} comment`);
            } catch (error) {
                blocked = error instanceof BlockedError;
                console.error(`[${index + 1}/${selected.length}] ${post.url}: ${error instanceof Error ? error.message : error}`);
            }
        }
        results.push({ ...post, topComments });
    }
} finally {
    await browser.close();
}

if (results.length === 0) {
    console.error('Không có bài nào. Threads có thể đã chặn, đổi cấu trúc trang, hoặc không có bài khớp bộ lọc.');
    process.exit(1);
}

const dir = `output/${label}`;
await mkdir(dir, { recursive: true });
await Promise.all([
    Bun.write(`${dir}/data.json`, JSON.stringify(results, null, 2)),
    Bun.write(`${dir}/report.md`, markdown(results, label)),
    Bun.write(`${dir}/posts.csv`, postsCsv(results)),
    Bun.write(`${dir}/comments.csv`, commentsCsv(results)),
    Bun.write(`${dir}/ai-prompt.md`, aiPrompt(results, label)),
]);
console.log(`Đã lưu vào ${dir}/`);
if (blocked) process.exit(2);
