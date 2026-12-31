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
    postedAt: string;
}

/** The parts of a Threads post object that we read. */
interface RawPost {
    code: string;
    like_count: number | null;
    taken_at: number;
    user: { username: string };
    caption: { text: string } | null;
    text_post_app_info: {
        is_reply?: boolean;
        direct_reply_count?: number | null;
        tag_header?: { display_name?: string } | null;
    } | null;
}

function isRawPost(value: object): value is RawPost {
    return 'code' in value && 'like_count' in value && 'taken_at' in value && 'user' in value;
}

/** Threads puts its data in <script type="application/json"> tags. Finds every post in them, once each. */
function findRawPosts(html: string): RawPost[] {
    const found = new Map<string, RawPost>();
    const walk = (value: unknown): void => {
        if (typeof value !== 'object' || value === null) return;
        if (isRawPost(value) && value.user && !found.has(value.code)) found.set(value.code, value);
        for (const child of Object.values(value)) walk(child);
    };
    for (const match of html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
        const json = match[1] ?? '';
        if (json.includes('"like_count"')) walk(JSON.parse(json));
    }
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

/** Most liked comments first, without the post author's replies and the usual noise: no likes, no text, or a link. */
export function parseComments(html: string, postAuthor: string, max: number): Comment[] {
    return findRawPosts(html)
        .filter((raw) => raw.text_post_app_info?.is_reply && raw.user.username !== postAuthor)
        .map((raw) => ({ text: raw.caption?.text.trim() ?? '', likes: raw.like_count ?? 0, postedAt: toIso(raw.taken_at) }))
        .filter((comment) => comment.likes > 0 && comment.text && !/https?:\/\//i.test(comment.text))
        .sort((a, b) => b.likes - a.likes)
        .slice(0, max);
}
