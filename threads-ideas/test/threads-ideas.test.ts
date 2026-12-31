import { describe, expect, test } from 'bun:test';
import { parseComments, parseSearch, type Post } from '../src/parse.ts';
import { commentsCsv, type Result } from '../src/report.ts';
import { matchesKeyword, selectPosts } from '../src/select.ts';

const raw = (code: string, user: string, likes: number, text: string, info: object = {}) => ({
    code, like_count: likes, taken_at: 1_798_675_200, user: { username: user }, caption: text ? { text } : null, text_post_app_info: info,
});
const html = (data: unknown) =>
    `<script>var a = 1</script><script type="application/json" data-sjs>${JSON.stringify({ deep: [{ data }] })}</script>`;

describe('parse', () => {
    test('reads posts from a search page, once each', () => {
        const post = raw('A1', 'lan', 10, 'Xin chào', { direct_reply_count: 7, tag_header: { display_name: 'Du lịch' } });
        expect(parseSearch(html([post, post]))).toEqual([{
            code: 'A1', url: 'https://www.threads.com/@lan/post/A1', author: 'lan', text: 'Xin chào',
            likes: 10, comments: 7, postedAt: '2026-12-31T00:00:00.000Z', tag: 'Du lịch',
        }]);
    });

    test('keeps the most liked comments, without the author, related posts or empty ones', () => {
        const page = html([
            raw('P', 'lan', 99, 'Bài gốc', { is_reply: false }),
            raw('C1', 'an', 1, 'ít like', { is_reply: true }),
            raw('C2', 'lan', 50, 'tác giả', { is_reply: true }),
            raw('C3', 'binh', 20, 'nhiều like', { is_reply: true }),
            raw('C4', 'chi', 30, '', { is_reply: true }),
            raw('C5', 'dung', 5, 'vừa', { is_reply: true }),
        ]);
        expect(parseComments(page, 'lan', 2).map((c) => c.text)).toEqual(['nhiều like', 'vừa']);
    });

    test('returns nothing for a page without data', () => expect(parseSearch('<html></html>')).toEqual([]));
});

describe('selectPosts', () => {
    const post = (code: string, comments: number, postedAt = '2026-12-31T05:00:00Z'): Post => ({
        code, comments, postedAt, url: '', author: 'x', text: `Bài ${code}`, likes: 0, tag: null,
    });
    const options = { from: new Date('2026-12-31T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z'), maxPosts: 3, minComments: 3 };

    test('alternates between topics and does not repeat a post', () => {
        const topics = new Map([
            ['A', [post('a2', 80), post('a1', 100), post('a3', 70)]],
            ['B', [post('a1', 100), post('b1', 5)]],
        ]);
        expect(selectPosts(topics, options).map((p) => `${p.topic}:${p.code}`)).toEqual(['A:a1', 'B:b1', 'A:a2']);
    });

    test('keeps only the most commented copy of a viral text', () => {
        const text = 'Mình không biết bạn là ai, nhưng nếu bạn đọc được dòng này thì chúc bạn may mắn';
        const topics = new Map([['A', [{ ...post('copy', 10), text: `${text.toUpperCase()}nnn🔥` }, { ...post('first', 90), text }]]]);
        expect(selectPosts(topics, options).map((p) => p.code)).toEqual(['first']);
    });

    test('drops posts outside the period or with few comments', () => {
        const topics = new Map([['A', [post('old', 50, '2026-12-30T23:59:59Z'), post('next', 50, '2027-01-01T00:00:00Z'), post('quiet', 2)]]]);
        expect(selectPosts(topics, options)).toEqual([]);
    });
});

test('matchesKeyword matches whole words and respects capitals', () => {
    const post = (text: string, tag: string | null = null) => ({ text, tag }) as Post;
    expect(matchesKeyword(post('CÔNG VIỆC mới'), 'công việc')).toBe(true);
    expect(matchesKeyword(post('hay quá', 'Du lịch'), 'du lịch')).toBe(true);
    expect(matchesKeyword(post('Có ai biết không'), 'AI')).toBe(false);
    expect(matchesKeyword(post('Dùng AI, rất nhanh'), 'AI')).toBe(true);
    expect(matchesKeyword(post('bộ phimmmm'), 'phim')).toBe(false);
});

test('CSV escapes quotes and formulas', () => {
    const result = { topic: 'A', url: 'u', topComments: [{ text: '=1+1 "x"', likes: 2, postedAt: '' }] } as unknown as Result;
    expect(commentsCsv([result])).toContain(`"A","u","2","'=1+1 ""x"""`);
});
