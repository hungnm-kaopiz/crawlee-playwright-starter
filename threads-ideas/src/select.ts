import type { Post } from './parse.ts';

export interface TopicPost extends Post {
    group: string;
    topic: string;
    subtopic: string;
}

export interface SelectOptions {
    from: Date;
    to: Date;
    maxPosts: number;
    minComments: number;
    vietnameseOnly: boolean;
}

/** The same for copies of a viral text that differ only in their ending, case or punctuation. */
const textKey = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 60);

/** Has a letter that Vietnamese uses and other Latin languages rarely do. Misses unaccented text and a few very short posts. */
export const isVietnamese = (text: string) =>
    /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(text.normalize('NFC'));

export function isEligible(post: Post, options: SelectOptions): boolean {
    const postedAt = new Date(post.postedAt);
    return (
        postedAt >= options.from &&
        postedAt < options.to &&
        post.comments >= options.minComments &&
        (!options.vietnameseOnly || isVietnamese(post.text))
    );
}

/** Takes the first item of each list, then the second of each, and so on. */
function interleave<T>(lists: T[][]): T[] {
    const longest = Math.max(0, ...lists.map((list) => list.length));
    return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list.slice(i, i + 1))).flat();
}

/**
 * Most commented posts first, but taking turns between topics, and between subtopics within a topic,
 * so that one busy topic cannot fill the whole list. Reposts of the same text count once.
 */
export function selectPosts(posts: TopicPost[], options: SelectOptions): TopicPost[] {
    const seen = new Set<string>();
    const candidates = posts
        .filter((post) => isEligible(post, options))
        .sort((a, b) => b.comments - a.comments)
        .filter((post) => {
            const key = textKey(post.text) || post.code;
            if (seen.has(post.code) || seen.has(key)) return false;
            seen.add(post.code).add(key);
            return true;
        });

    const byTopic = [...Map.groupBy(candidates, (post) => post.topic).values()];
    return interleave(
        byTopic.map((topicPosts) => interleave([...Map.groupBy(topicPosts, (post) => post.subtopic).values()])),
    ).slice(0, options.maxPosts);
}
