import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { BlockedError, collect } from './collect.ts';
import { aiPrompt, commentsCsv, markdown, postsCsv, type Result } from './report.ts';
import { readTopics } from './topics.ts';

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

const now = new Date();
const from = args.date ? new Date(`${args.date}T00:00:00`) : new Date(now.getTime() - numberArg('hours') * HOUR_MS);
if (Number.isNaN(from.getTime())) throw new Error('--date phải có dạng YYYY-MM-DD');
const to = args.date ? new Date(from.getTime() + 24 * HOUR_MS) : now;
const [today, time = ''] = now.toLocaleString('sv-SE').split(' ');
const label = args.date ?? today ?? '';
const dir = `output/${label}_${time.replaceAll(':', '-')}`;
const subtopics = readTopics(await Bun.file(args.topics).json());

async function save(results: Result[]): Promise<void> {
    await mkdir(dir, { recursive: true });
    await Promise.all([
        Bun.write(`${dir}/data.json`, JSON.stringify(results, null, 2)),
        Bun.write(`${dir}/report.md`, markdown(results, label)),
        Bun.write(`${dir}/posts.csv`, postsCsv(results)),
        Bun.write(`${dir}/comments.csv`, commentsCsv(results)),
        Bun.write(`${dir}/ai-prompt.md`, aiPrompt(results, label, subtopics)),
    ]);
}

const browser = await chromium.launch();
try {
    const page = await browser.newPage({ locale: 'vi-VN' });
    await page.route('**/*', (route) =>
        ['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue(),
    );

    const { results, blocked } = await collect({
        subtopics,
        from,
        to,
        maxPosts: numberArg('max-posts'),
        minComments: numberArg('min-comments'),
        maxComments: numberArg('max-comments'),
        save,
        load: async (url) => {
            await Bun.sleep(DELAY_MS);
            const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
            const status = response?.status() ?? 0;
            if ([401, 403, 429].includes(status) || new URL(page.url()).pathname.startsWith('/login')) {
                throw new BlockedError(`Threads từ chối truy cập (HTTP ${status}, ${page.url()})`);
            }
            return page.content();
        },
    });

    if (results.length > 0) console.log(`Đã lưu vào ${dir}/`);
    else console.error('Không có bài nào. Threads có thể đã chặn, đổi cấu trúc trang, hoặc không có bài khớp bộ lọc.');
    process.exitCode = blocked ? 2 : results.length > 0 ? 0 : 1;
} finally {
    await browser.close();
}
