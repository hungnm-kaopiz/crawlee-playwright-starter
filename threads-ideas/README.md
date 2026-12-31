# threads-ideas

Lấy các bài Threads công khai nhiều comment nhất trong ngày, chia đều theo chủ đề, kèm những comment nhiều like, để tìm ý tưởng content.

## Chạy

Cần [Bun](https://bun.com) 1.5 trở lên.

```sh
bun install
bun run browsers   # một lần, tải Chromium
bun run try        # thử nhỏ: 2 từ khóa, 3 bài, khoảng 5 trang
bun run start      # đầy đủ: khoảng 50 trang
```

Kết quả nằm trong `output/<ngày>/`:

| File | Dùng để |
|---|---|
| `report.md` | Đọc nhanh |
| `ai-prompt.md` | Dán vào chatbot để lấy xu hướng và ý tưởng content |
| `posts.csv`, `comments.csv` | Mở bằng Excel |
| `data.json` | Dùng cho code khác |

## Tùy chọn

Sửa chủ đề và từ khóa trong `topics.json`. Từ khóa có chữ hoa sẽ phân biệt hoa thường (`AI` khác `ai`).

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `--topics topics.json` | topics.json | File chủ đề và từ khóa |
| `--hours 24` | 24 | Lấy bài trong N giờ qua |
| `--date 2026-12-30` | | Lấy bài của một ngày, thay cho `--hours` |
| `--max-posts 30` | 30 | Số bài tối đa |
| `--max-comments 30` | 30 | Số comment tối đa mỗi bài |
| `--min-comments 3` | 3 | Bỏ bài có ít comment hơn |

Ví dụ: `bun run start --hours 48 --max-posts 10`

## Giới hạn

- Chỉ đọc phần Threads gửi cho khách chưa đăng nhập: khoảng 20 bài mỗi từ khóa và 25 comment gốc mỗi bài. "Nhiều nhất" là nhiều nhất trong số đó, không phải trên toàn Threads.
- Ngày càng cũ thì càng ít bài, vì Threads không cho khách lọc theo ngày.
- Threads đổi cấu trúc trang thì `src/parse.ts` có thể phải sửa.
- Tool chờ 4 giây giữa các trang và dừng khi bị từ chối. Tool không đăng nhập, không dùng proxy, không vượt captcha.

## Trước khi dùng

[robots.txt của Threads](https://www.threads.com/robots.txt) và [điều khoản của Meta](https://www.facebook.com/legal/automated_data_collection_terms) cấm thu thập tự động khi chưa có văn bản cho phép, kể cả cho mục đích cá nhân. Bạn tự chịu trách nhiệm khi chạy tool này. Đừng đăng lại nguyên văn bài của người khác hay công khai thư mục `output/`.

Dự án này không liên quan đến Meta hay Threads.

## Phát triển

```sh
bun test
bun run typecheck
```
