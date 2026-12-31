import { parseArgs } from 'node:util';
import { accountName } from './threads.ts';

const HOUR_MS = 3_600_000;

export const HELP = `Cách dùng: bun run start [tùy chọn]

  --topics FILE       File chủ đề và từ khóa (topics.json)
  --accounts A,B      Lấy theo tài khoản thay vì theo chủ đề
  --hours N           Lấy bài trong N giờ qua (24, hoặc 720 với --accounts)
  --date YYYY-MM-DD   Lấy bài của một ngày, thay cho --hours
  --max-posts N       Số bài tối đa (30)
  --max-comments N    Số comment tối đa mỗi bài (30)
  --min-comments N    Bỏ bài có ít comment hơn (10, hoặc 0 với --accounts)
  --help              Hiện hướng dẫn này`;

function wholeNumber(name: string, text: string, min: number): number {
    const value = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
    if (!Number.isSafeInteger(value) || value < min) throw new Error(`--${name} phải là số nguyên từ ${min} trở lên`);
    return value;
}

/** Local midnight. Rejects days that do not exist, which Date would move to the next month. */
function day(text: string): Date {
    const [, year, month, date] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(text) ?? []).map(Number);
    const value = new Date(year ?? NaN, (month ?? NaN) - 1, date);
    if (value.getMonth() + 1 !== month || value.getDate() !== date) {
        throw new Error('--date phải là một ngày có thật, dạng YYYY-MM-DD');
    }
    return value;
}

export function readOptions(argv: string[], now: Date) {
    const { values } = parseArgs({
        args: argv,
        options: {
            topics: { type: 'string', default: 'topics.json' },
            accounts: { type: 'string' },
            date: { type: 'string' },
            hours: { type: 'string' },
            'max-posts': { type: 'string', default: '30' },
            'max-comments': { type: 'string', default: '30' },
            'min-comments': { type: 'string' },
            help: { type: 'boolean', default: false },
        },
    });

    const accounts = [...new Set(values.accounts?.split(',').filter((name) => name.trim()).map(accountName))];
    if (values.accounts !== undefined && accounts.length === 0) throw new Error('--accounts cần ít nhất một tài khoản');
    if (values.date !== undefined && values.hours !== undefined) throw new Error('Chỉ dùng một trong hai: --date hoặc --hours');
    const byAccount = accounts.length > 0;

    // An account posts far less than a whole topic, so look further back and keep its quiet posts.
    const hours = wholeNumber('hours', values.hours ?? (byAccount ? '720' : '24'), 1);
    const from = values.date !== undefined ? day(values.date) : new Date(now.getTime() - hours * HOUR_MS);
    if (from > now) throw new Error('--date chưa tới');

    return {
        help: values.help,
        topicsFile: values.topics,
        accounts,
        from,
        // Not 24 hours later: some days are longer or shorter where clocks change.
        to: values.date !== undefined ? new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1) : now,
        label: values.date ?? now.toLocaleDateString('sv-SE'),
        maxPosts: wholeNumber('max-posts', values['max-posts'], 1),
        maxComments: wholeNumber('max-comments', values['max-comments'], 1),
        minComments: wholeNumber('min-comments', values['min-comments'] ?? (byAccount ? '0' : '10'), 0),
        vietnameseOnly: !byAccount,
    };
}
