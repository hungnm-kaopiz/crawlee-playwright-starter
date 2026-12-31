import { parseComments, parseSearch } from './parse.ts';
import type { Result } from './report.ts';
import { isEligible, selectPosts, type SelectOptions, type TopicPost } from './select.ts';
import { classify, type Subtopic } from './topics.ts';

/** Threads is refusing us. We stop instead of retrying or working around it. */
export class BlockedError extends Error {}

export interface CollectOptions extends SelectOptions {
    subtopics: Subtopic[];
    maxComments: number;
    load: (url: string) => Promise<string>;
    /** Called once the posts are chosen and again after each post, so that stopping early keeps the data. */
    save: (results: Result[]) => Promise<void>;
}

const message = (error: unknown) => (error instanceof Error ? error.message.split('\n')[0] : String(error));

/** A page that fails is skipped. Being blocked ends the run, keeping what we have. */
export async function collect(options: CollectOptions): Promise<{ results: Result[]; blocked: boolean }> {
    const { subtopics, maxComments, load, save } = options;
    const candidates: TopicPost[] = [];
    let blocked = false;

    for (const searched of subtopics) {
        const label = `${searched.topic} / ${searched.subtopic} (${searched.search})`;
        try {
            const url = `https://www.threads.com/search?q=${encodeURIComponent(searched.search)}&serp_type=default`;
            const found = parseSearch(await load(url));
            const classified = found.flatMap((post) => {
                const match = classify(post, subtopics, searched);
                return match ? [{ ...post, group: match.group, topic: match.topic, subtopic: match.subtopic }] : [];
            });
            const usable = classified.filter((post) => isEligible(post, options)).length;
            console.log(`${label}: ${usable} bài dùng được / ${found.length}`);
            candidates.push(...classified);
        } catch (error) {
            console.error(`${label}: ${message(error)}`);
            blocked = error instanceof BlockedError;
            if (blocked) break;
        }
    }

    const results: Result[] = selectPosts(candidates, options).map((post) => ({ ...post, topComments: [] }));
    console.log(`Chọn ${results.length} bài`);
    if (results.length > 0) await save(results);

    for (const [index, result] of results.entries()) {
        if (blocked) break;
        const label = `[${index + 1}/${results.length}] ${result.topic} / ${result.subtopic}`;
        try {
            result.topComments = parseComments(await load(result.url), result.author, maxComments);
            console.log(`${label}: ${result.topComments.length} comment`);
            await save(results);
        } catch (error) {
            console.error(`${label}: ${message(error)}`);
            blocked = error instanceof BlockedError;
        }
    }
    return { results, blocked };
}
