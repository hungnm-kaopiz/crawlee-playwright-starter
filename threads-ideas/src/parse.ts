export interface Post {
    code: string;
    url: string;
    author: string;
    text: string;
    likes: number;
    comments: number;
    postedAt: string;
    tag: string | null;
}

export interface Comment {
    text: string;
    likes: number;
    replies: number;
    /** The comment this one answers, or null when it answers the post itself. */
    replyTo: string | null;
    postedAt: string;
}

/** The parts of a Threads post object that we read. */
interface RawPost {
    pk: string;
    code: string;
    like_count: number | null;
    taken_at: number;
    user: { username: string };
    caption: { text: string } | null;
    text_post_app_info: {
        is_reply?: boolean;
        reply_to_post_id?: string | null;
        direct_reply_count?: number | null;
        tag_header?: { display_name?: string } | null;
    } | null;
}

function isRawPost(value: object): value is RawPost {
    return 'code' in value && 'like_count' in value && 'taken_at' in value && 'user' in value;
}

function parseJson(json: string): unknown {
    try {
        return JSON.parse(json);
    } catch {
        // One broken block should not lose the rest of the page.
        return null;
    }
}

/** Threads puts its data in <script type="application/json"> tags. Data loaded later is plain JSON, one or more lines. */
function readJson(source: string): unknown[] {
    if (source.startsWith('{')) return source.split('\n').map(parseJson);
    return [...source.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)]
        .map((match) => match[1] ?? '')
        .filter((json) => json.includes('"like_count"'))
        .map(parseJson);
}

/** Finds every post in a page or JSON response, once each. */
function findRawPosts(source: string): RawPost[] {
    const found = new Map<string, RawPost>();
    const walk = (value: unknown): void => {
        if (typeof value !== 'object' || value === null) return;
        if (isRawPost(value) && value.user && !found.has(value.code)) found.set(value.code, value);
        for (const child of Object.values(value)) walk(child);
    };
    readJson(source).forEach(walk);
    return [...found.values()];
}

const toIso = (seconds: number) => new Date(seconds * 1000).toISOString();

function toPost(raw: RawPost): Post {
    return {
        code: raw.code,
        url: `https://www.threads.com/@${raw.user.username}/post/${raw.code}`,
        author: raw.user.username,
        text: raw.caption?.text.trim() ?? '',
        likes: raw.like_count ?? 0,
        comments: raw.text_post_app_info?.direct_reply_count ?? 0,
        postedAt: toIso(raw.taken_at),
        tag: raw.text_post_app_info?.tag_header?.display_name ?? null,
    };
}

export function parseSearch(html: string): Post[] {
    return findRawPosts(html)
        .filter((raw) => !raw.text_post_app_info?.is_reply)
        .map(toPost);
}

/** The account's own posts, without its replies and the posts of others that it quotes or reposts. */
export function parseAccount(sources: string[], username: string): Post[] {
    const posts = sources.flatMap(parseSearch).filter((post) => post.author.toLowerCase() === username);
    return [...new Map(posts.map((post) => [post.code, post])).values()];
}

/** Most liked comments first, without the post author's replies and the usual noise: no likes, no text, or a link. */
export function parseComments(html: string, postAuthor: string, max: number): Comment[] {
    const replies = findRawPosts(html).filter((raw) => raw.text_post_app_info?.is_reply);
    const textById = new Map(replies.map((raw) => [raw.pk, raw.caption?.text.trim() || null]));
    return replies
        .filter((raw) => raw.user.username !== postAuthor)
        .map((raw) => ({
            text: raw.caption?.text.trim() ?? '',
            likes: raw.like_count ?? 0,
            replies: raw.text_post_app_info?.direct_reply_count ?? 0,
            replyTo: textById.get(raw.text_post_app_info?.reply_to_post_id ?? '') ?? null,
            postedAt: toIso(raw.taken_at),
        }))
        .filter((comment) => comment.likes > 0 && comment.text && !/https?:\/\//i.test(comment.text))
        .sort((a, b) => b.likes - a.likes)
        .slice(0, max);
}
