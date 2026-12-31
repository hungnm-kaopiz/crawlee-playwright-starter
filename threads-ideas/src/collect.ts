import type { Comment } from './parse.ts';
import type { Result } from './report.ts';
import { isEligible, selectPosts, type SelectOptions, type TopicPost } from './select.ts';

/** Threads is refusing us. We stop instead of retrying or working around it. */
export class BlockedError extends Error {}

/** Threads answered normally, but this post or account is not there. */
export class NotFoundError extends Error {}

/** This many pages in a row without data means no network, a silent block or a changed site. */
const MAX_FAILURES_IN_A_ROW = 5;

/** One place to find posts: a search, or an account. */
export interface Source {
    label: string;
    /** `seen` counts all posts on the page, also those that fit no topic. */
    load: () => Promise<{ posts: TopicPost[]; seen: number }>;
}

export interface CollectOptions extends SelectOptions {
    sources: Source[];
    loadComments: (post: TopicPost) => Promise<Comment[]>;
    /** Called once the posts are chosen and again after each post, so that stopping early keeps the data. */
    save: (results: Result[]) => Promise<void>;
    /** How many pages to have open at once. */
    concurrency: number;
}

const message = (error: unknown) => (error instanceof Error ? error.message.split('\n')[0] : String(error));

/** A page that fails is skipped. Being blocked ends the run, keeping what we have. */
export async function collect(options: CollectOptions): Promise<{ results: Result[]; blocked: boolean }> {
    const { sources, loadComments, save, concurrency } = options;
    let blocked = false;
    let failuresInARow = 0;

    function countFailure() {
        if (++failuresInARow < MAX_FAILURES_IN_A_ROW || blocked) return;
        console.error(`Dừng: ${failuresInARow} trang liền không có dữ liệu. Kiểm tra mạng, hoặc Threads đã chặn hay đổi cấu trúc trang.`);
        blocked = true;
    }

    async function forEach<T>(items: T[], label: (item: T, index: number) => string, work: (item: T) => Promise<string>) {
        const queue = [...items.entries()];
        const worker = async () => {
            for (let next = queue.shift(); next && !blocked; next = queue.shift()) {
                const [index, item] = next;
                try {
                    console.log(`${label(item, index)}: ${await work(item)}`);
                } catch (error) {
                    console.error(`${label(item, index)}: ${message(error)}`);
                    if (error instanceof BlockedError) blocked = true;
                    else if (!(error instanceof NotFoundError)) countFailure();
                }
            }
        };
        await Promise.all(Array.from({ length: concurrency }, worker));
    }

    const found = new Map<Source, TopicPost[]>();
    await forEach(sources, (source) => source.label, async (source) => {
        const { posts, seen } = await source.load();
        found.set(source, posts);
        if (seen === 0) countFailure();
        else failuresInARow = 0;
        return `${posts.filter((post) => isEligible(post, options)).length} bài dùng được / ${seen}`;
    });

    // In the order of the sources, not of arrival, so that the same pages always give the same choice.
    const candidates = sources.flatMap((source) => found.get(source) ?? []);
    const results: Result[] = selectPosts(candidates, options).map((post) => ({ ...post, topComments: [], commentsLoaded: false }));
    console.log(`Chọn ${results.length} bài`);
    if (results.length > 0) await save(results);

    // One save at a time: they all write the same files. A failed save ends the run, there is no point in going on.
    let saving = Promise.resolve();
    await forEach(
        results,
        (result, index) => `[${index + 1}/${results.length}] ${result.topic} / ${result.subtopic}`,
        async (result) => {
            result.topComments = await loadComments(result);
            result.commentsLoaded = true;
            failuresInARow = 0;
            saving = saving.then(() => save(results));
            await saving.catch(() => (blocked = true));
            return `${result.topComments.length} comment`;
        },
    );
    await saving;
    return { results, blocked };
}
