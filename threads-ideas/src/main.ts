import { mkdir, rename } from 'node:fs/promises';
import { chromium } from 'playwright';
import { collect } from './collect.ts';
import { HELP, readOptions } from './options.ts';
import { aiPrompt, commentsCsv, markdown, postsCsv, type Result } from './report.ts';
import { Threads } from './threads.ts';
import { readTopics, type Subtopic } from './topics.ts';

const CONCURRENCY = 3;

async function loadTopics(path: string): Promise<Subtopic[]> {
    const file = Bun.file(path);
    if (!(await file.exists())) throw new Error(`Không thấy file chủ đề: ${path}`);
    const content = await file.json().catch((error) => {
        throw new Error(`File chủ đề ${path} sai cú pháp JSON: ${error.message}`);
    });
    return readTopics(content);
}

/** Stopping in the middle of a write leaves the previous version, not half a file. */
async function writeWhole(path: string, content: string): Promise<void> {
    await Bun.write(`${path}.tmp`, content);
    await rename(`${path}.tmp`, path);
}

async function run(): Promise<number> {
    const now = new Date();
    const options = readOptions(process.argv.slice(2), now);
    if (options.help) {
        console.log(HELP);
        return 0;
    }
    const { accounts, label, maxComments } = options;
    const subtopics = await loadTopics(options.topicsFile);
    const dir = `output/${label}_${now.toLocaleTimeString('sv-SE').replaceAll(':', '-')}`;

    const save = async (results: Result[]) => {
        await mkdir(dir, { recursive: true });
        await Promise.all([
            writeWhole(`${dir}/data.json`, JSON.stringify(results, null, 2)),
            writeWhole(`${dir}/report.md`, markdown(results, label)),
            writeWhole(`${dir}/posts.csv`, postsCsv(results)),
            writeWhole(`${dir}/comments.csv`, commentsCsv(results)),
            writeWhole(`${dir}/ai-prompt.md`, aiPrompt(results, label, subtopics)),
        ]);
    };

    const browser = await chromium.launch();
    try {
        const threads = await Threads.open(browser);
        const { results, blocked } = await collect({
            ...options,
            sources:
                accounts.length > 0
                    ? accounts.map((name) => threads.accountSource(name))
                    : subtopics.map((searched) => threads.searchSource(searched, subtopics)),
            loadComments: (post) => threads.comments(post, maxComments),
            save,
            concurrency: CONCURRENCY,
        });

        const seconds = Math.round((Date.now() - now.getTime()) / 1000);
        if (results.length > 0) console.log(`Đã lưu vào ${dir}/ sau ${seconds} giây`);
        else if (!blocked) console.error('Không có bài nào khớp. Thử --hours lớn hơn hoặc --min-comments nhỏ hơn.');
        return blocked ? 2 : results.length > 0 ? 0 : 1;
    } finally {
        await browser.close();
    }
}

try {
    process.exitCode = await run();
} catch (error) {
    console.error(`Lỗi: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
}
