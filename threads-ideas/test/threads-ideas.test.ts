import { describe, expect, test } from 'bun:test';
import topicFile from '../topics.json';
import { BlockedError, collect } from '../src/collect.ts';
import { parseComments, parseSearch, type Post } from '../src/parse.ts';
import { commentsCsv, type Result } from '../src/report.ts';
import { isVietnamese, selectPosts, type TopicPost } from '../src/select.ts';
import { classify, readTopics, type TopicFile } from '../src/topics.ts';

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

    test('keeps the most liked comments, without the author, related posts or noise', () => {
        const page = html([
            raw('P', 'lan', 99, 'Bài gốc', { is_reply: false }),
            raw('C1', 'an', 1, 'ít like', { is_reply: true }),
            raw('C2', 'lan', 50, 'tác giả', { is_reply: true }),
            raw('C3', 'binh', 20, 'nhiều like', { is_reply: true }),
            raw('C4', 'chi', 30, '', { is_reply: true }),
            raw('C5', 'dung', 5, 'vừa', { is_reply: true }),
            raw('C6', 'em', 40, 'Mua ở https://shop.example', { is_reply: true }),
            raw('C7', 'giang', 0, 'không like', { is_reply: true }),
        ]);
        expect(parseComments(page, 'lan', 30).map((c) => c.text)).toEqual(['nhiều like', 'vừa', 'ít like']);
        expect(parseComments(page, 'lan', 2)).toHaveLength(2);
    });

    test('returns nothing for a page without data', () => expect(parseSearch('<html></html>')).toEqual([]));
});

describe('selectPosts', () => {
    const post = (path: string, code: string, comments: number, more: Partial<TopicPost> = {}): TopicPost => {
        const [topic = '', subtopic = ''] = path.split('/');
        return {
            group: 'G', topic, subtopic, code, comments, url: '', author: 'x', text: `Bài số ${code}`, likes: 0, tag: null,
            postedAt: '2026-12-31T05:00:00Z', ...more,
        };
    };
    const options = { from: new Date('2026-12-31T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z'), maxPosts: 4, minComments: 3 };
    const codes = (posts: TopicPost[]) => selectPosts(posts, options).map((p) => p.code);

    test('takes turns between topics, then between subtopics, without repeats', () => {
        const posts = [
            post('A/x', 'x2', 80), post('A/x', 'x1', 100), post('A/y', 'y1', 10), post('A/x', 'x1', 100),
            post('B/z', 'z1', 5), post('B/z', 'z2', 4),
        ];
        expect(codes(posts)).toEqual(['x1', 'z1', 'y1', 'z2']);
    });

    test('keeps only the most commented copy of a viral text', () => {
        const text = 'Mình không biết bạn là ai, nhưng nếu bạn đọc được dòng này thì chúc bạn may mắn';
        expect(codes([
            post('A/x', 'copy', 10, { text: `${text.toUpperCase()}nnn🔥` }),
            post('B/z', 'first', 90, { text }),
        ])).toEqual(['first']);
    });

    test('drops posts outside the period or with few comments', () => {
        expect(codes([
            post('A/x', 'old', 50, { postedAt: '2026-12-30T23:59:59Z' }),
            post('A/x', 'next', 50, { postedAt: '2027-01-01T00:00:00Z' }),
            post('A/x', 'quiet', 2),
        ])).toEqual([]);
    });
});

test('isVietnamese', () => {
    expect(['đu trend cùng mng', 'Đà Lạt'.normalize('NFD'), 'NGƯỜI YÊU'].map(isVietnamese)).toEqual([true, true, true]);
    expect(['That ChatGPT Prompt', 'Nasa right ferson routine na din ba?', 'São Paulo, señor'].map(isVietnamese)).toEqual([false, false, false]);
});

describe('classify', () => {
    const subtopics = readTopics(topicFile as unknown as TopicFile);
    const run = (text: string, foundBy: string, tag: string | null = null) =>
        classify({ text, tag } as Post, subtopics, subtopics.find((s) => s.search === foundBy)!)?.subtopic;

    test('the content decides, not the search that found the post', () => {
        expect(run('Lương khởi điểm 8tr, chi tiêu đong đếm, chẳng dám du lịch', 'du lịch')).toBe('Lương & chi tiêu');
    });

    test('a tie goes to the search that found the post', () => {
        expect(run('Sếp rủ đi xem phim', 'phim')).toBe('Phim');
        expect(run('Sếp rủ đi xem phim', 'đồng nghiệp')).toBe('Công sở');
    });

    test('matches whole words, tags and capitals', () => {
        expect(run('Có ai biết không', 'ChatGPT')).toBeUndefined();
        expect(run('Dùng AI, rất nhanh', 'ChatGPT')).toBe('AI');
        expect(run('hay quá', 'phim', 'Du Lịch')).toBe('Kinh nghiệm đi');
        expect(run('phimmmm', 'phim')).toBeUndefined();
    });

    test('topic names are unique, because posts are grouped by them', () => {
        expect(new Set(subtopics.map((s) => s.topic)).size).toBe(15);
        expect(new Set(subtopics.map((s) => s.subtopic)).size).toBe(30);
    });
});

describe('collect', () => {
    const subtopics = readTopics({ G: { A: { a: ['phim'] }, B: { b: ['lương'] } } });
    const search = (code: string, text: string) => html([raw(code, 'lan', 1, text, { direct_reply_count: 9 })]);
    const comments = html([raw('C', 'an', 3, 'hay', { is_reply: true })]);
    const run = async (pages: Record<string, string | Error>) => {
        const saved: number[] = [];
        const outcome = await collect({
            subtopics, maxPosts: 30, minComments: 3, maxComments: 30, from: new Date(0), to: new Date('2100-01-01'),
            load: async (url) => {
                const page = Object.entries(pages).find(([part]) => decodeURIComponent(url).includes(part))?.[1] ?? comments;
                if (page instanceof Error) throw page;
                return page;
            },
            save: async (results) => void saved.push(results.filter((r) => r.topComments.length > 0).length),
        });
        return { ...outcome, codes: outcome.results.map((r) => r.code), saved };
    };

    test('saves the posts first, then after each post', async () => {
        const { codes, saved, blocked } = await run({ 'q=phim': search('P1', 'Xem phim rồi'), 'q=lương': search('P2', 'Lương thấp') });
        expect({ codes, saved, blocked }).toEqual({ codes: ['P1', 'P2'], saved: [0, 1, 2], blocked: false });
    });

    test('a page that fails is skipped', async () => {
        const { codes, saved, blocked } = await run({ 'q=phim': new Error('timeout'), 'q=lương': search('P2', 'Lương thấp') });
        expect({ codes, saved, blocked }).toEqual({ codes: ['P2'], saved: [0, 1], blocked: false });
    });

    test('being blocked stops the run and keeps the posts found so far', async () => {
        const { codes, saved, blocked } = await run({ 'q=phim': search('P1', 'Xem phim rồi'), 'q=lương': new BlockedError('429') });
        expect({ codes, saved, blocked }).toEqual({ codes: ['P1'], saved: [0], blocked: true });
    });
});

test('CSV escapes quotes and formulas', () => {
    const result = {
        topic: 'A', subtopic: 'x', url: 'u', topComments: [{ text: '=1+1 "x"', likes: 2, postedAt: '' }],
    } as unknown as Result;
    expect(commentsCsv([result])).toContain(`"A","x","u","2","'=1+1 ""x"""`);
});
