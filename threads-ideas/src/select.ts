import type { Post } from './parse.ts';

export interface TopicPost extends Post {
    topic: string;
}

export interface SelectOptions {
    from: Date;
    to: Date;
    maxPosts: number;
    minComments: number;
}

/**
 * Threads mixes popular but unrelated posts into search results, so we check the keyword ourselves.
 * A keyword with capitals must match exactly: "AI" is a topic, "ai" is Vietnamese for "who".
 */
export function matchesKeyword(post: Post, keyword: string): boolean {
    const flags = keyword === keyword.toLowerCase() ? 'iu' : 'u';
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(keyword.normalize('NFC'))}(?![\\p{L}\\p{N}])`, flags);
    return pattern.test(`${post.text}\n${post.tag ?? ''}`.normalize('NFC'));
}

/** The same for copies of a viral text that differ only in their ending, case or punctuation. */
const textKey = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 60);

/**
 * Takes the most commented post of each topic, then the second of each, and so on,
 * so that one busy topic cannot fill the whole list. Reposts of the same text count once.
 */
export function selectPosts(byTopic: Map<string, Post[]>, options: SelectOptions): TopicPost[] {
    const queues = [...byTopic].map(([topic, posts]) => ({
        topic,
        posts: posts
            .filter((post) => {
                const postedAt = new Date(post.postedAt);
                return postedAt >= options.from && postedAt < options.to && post.comments >= options.minComments && post.text;
            })
            .sort((a, b) => b.comments - a.comments),
    }));

    const seen = new Set<string>();
    const selected: TopicPost[] = [];
    while (selected.length < options.maxPosts && queues.some((queue) => queue.posts.length > 0)) {
        for (const { topic, posts } of queues) {
            let post = posts.shift();
            while (post && (seen.has(post.code) || seen.has(textKey(post.text)))) post = posts.shift();
            if (!post || selected.length >= options.maxPosts) continue;
            seen.add(post.code).add(textKey(post.text));
            selected.push({ ...post, topic });
        }
    }
    return selected;
}
