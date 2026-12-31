import type { Post } from './parse.ts';

/** Group > topic > subtopic > terms. The first term is searched on Threads, all of them classify posts. */
export type TopicFile = Record<string, Record<string, Record<string, [string, ...string[]]>>>;

export interface Subtopic {
    group: string;
    topic: string;
    subtopic: string;
    search: string;
    patterns: RegExp[];
}

/**
 * Matches whole words. A term with capitals must match exactly:
 * "AI" is a topic, "ai" is Vietnamese for "who".
 */
function termPattern(term: string): RegExp {
    const flags = term === term.toLowerCase() ? 'iu' : 'u';
    return new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(term.normalize('NFC'))}(?![\\p{L}\\p{N}])`, flags);
}

export function readTopics(file: TopicFile): Subtopic[] {
    return Object.entries(file).flatMap(([group, topics]) =>
        Object.entries(topics).flatMap(([topic, subtopics]) =>
            Object.entries(subtopics).map(([subtopic, terms]) => ({
                group, topic, subtopic, search: terms[0], patterns: terms.map(termPattern),
            })),
        ),
    );
}

/**
 * Picks the topic with the most different terms in the post, then its best subtopic.
 * On a tie the subtopic whose search found the post wins. Threads mixes unrelated popular
 * posts into search results; those match no term and return null.
 */
export function classify(post: Post, subtopics: Subtopic[], foundBy: Subtopic): Subtopic | null {
    const text = `${post.text}\n${post.tag ?? ''}`.normalize('NFC');
    const hits = new Map(subtopics.map((s) => [s, s.patterns.filter((pattern) => pattern.test(text)).length]));
    const topicScore = (s: Subtopic) =>
        subtopics.reduce((sum, other) => (other.topic === s.topic ? sum + hits.get(other)! : sum), 0);
    const [best] = subtopics
        .filter((s) => hits.get(s)! > 0)
        .sort((a, b) =>
            topicScore(b) - topicScore(a) || Number(b === foundBy) - Number(a === foundBy) || hits.get(b)! - hits.get(a)!,
        );
    return best ?? null;
}
