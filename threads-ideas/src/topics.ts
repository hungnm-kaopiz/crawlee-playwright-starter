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
 * Matches whole words. A term with capitals must match exactly: "AI" is a topic, "ai" is
 * Vietnamese for "who". Between two other words in capitals it does not count ("CÓ AI BIẾT").
 */
function termPattern(term: string): RegExp {
    const word = `(?<![\\p{L}\\p{N}])${RegExp.escape(term.normalize('NFC'))}(?![\\p{L}\\p{N}])`;
    if (term === term.toLowerCase()) return new RegExp(word, 'iu');
    return new RegExp(`(?<!\\p{Lu}{2}\\s)${word}|${word}(?!\\s\\p{Lu}{2})`, 'u');
}

/** The file is edited by hand, so say where a mistake is. */
export function readTopics(file: TopicFile): Subtopic[] {
    const isGroup = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value);
    const fail = (path: string[], problem: string): never => {
        throw new Error(`File chủ đề, mục "${path.join(' > ')}": ${problem}`);
    };
    if (!isGroup(file) || Object.keys(file).length === 0) throw new Error('File chủ đề không có nhóm nào');

    const subtopics = Object.entries(file).flatMap(([group, topics]) => {
        if (!isGroup(topics)) fail([group], 'phải là một nhóm { ... }');
        return Object.entries(topics).flatMap(([topic, subtopics]) => {
            if (!isGroup(subtopics)) fail([group, topic], 'phải là một nhóm { ... }');
            return Object.entries(subtopics).map(([subtopic, terms]) => {
                if (!Array.isArray(terms) || terms.length === 0 || terms.some((term) => typeof term !== 'string' || !term.trim())) {
                    fail([group, topic, subtopic], 'cần danh sách từ, ít nhất một từ và không có từ trống');
                }
                return { group, topic, subtopic, search: terms[0], patterns: terms.map(termPattern) };
            });
        });
    });
    if (subtopics.length === 0) throw new Error('File chủ đề không có chủ đề con nào');
    return subtopics;
}

/** A single term further into a post than this is usually a passing mention, not what the post is about. */
const OPENING_LENGTH = 100;

interface Hit {
    start: number;
    end: number;
}

/** Where each term first appears. "concert" inside a matched "đi concert" is not a second hit. */
function findHits(text: string, patterns: RegExp[]): Hit[] {
    const hits = patterns.flatMap((pattern) => {
        const match = pattern.exec(text);
        return match ? [{ start: match.index, end: match.index + match[0].length }] : [];
    });
    return hits.filter(
        (hit) => !hits.some((other) => other !== hit && other.start <= hit.start && other.end >= hit.end),
    );
}

/**
 * Picks the topic with the most different terms in the post, then its best subtopic.
 * On a tie the subtopic whose search found the post wins. Returns null when no topic has
 * a term in the opening (or the tag) or at least two terms: Threads mixes unrelated
 * popular posts into search results.
 */
export function classify(post: Post, subtopics: Subtopic[], foundBy: Subtopic): Subtopic | null {
    const text = `${post.tag ?? ''}\n${post.text}`.normalize('NFC');
    const hits = new Map(subtopics.map((s) => [s, findHits(text, s.patterns)]));
    const topicHits = Map.groupBy(
        subtopics.flatMap((s) => hits.get(s)!.map((hit) => ({ topic: s.topic, ...hit }))),
        (hit) => hit.topic,
    );
    const topicScore = (s: Subtopic) => topicHits.get(s.topic)?.length ?? 0;
    const isAbout = (s: Subtopic) =>
        topicScore(s) >= 2 || (topicHits.get(s.topic) ?? []).some((hit) => hit.start < OPENING_LENGTH);
    const [best] = subtopics
        .filter((s) => hits.get(s)!.length > 0 && isAbout(s))
        .sort((a, b) =>
            topicScore(b) - topicScore(a) ||
            Number(b === foundBy) - Number(a === foundBy) ||
            hits.get(b)!.length - hits.get(a)!.length,
        );
    return best ?? null;
}
