# threads-ideas

Lấy các bài Threads công khai nhiều comment nhất trong ngày, chia đều theo chủ đề, kèm những comment nhiều like, để tìm ý tưởng content.

## Chạy

Cần [Bun](https://bun.com) 1.5 trở lên.

```sh
bun install
bun run browsers   # một lần, tải Chromium
bun run try        # thử nhỏ: 2 từ khóa, 3 bài, khoảng 5 trang
bun run start      # đầy đủ: khoảng 60 trang, 1 phút
```

Lấy theo tài khoản thay vì theo chủ đề (tên, `@tên` hoặc link, cách nhau bằng dấu phẩy):

```sh
bun run start --accounts zuck,@vnexpress.official
```

Kết quả nằm trong `output/<ngày>_<giờ chạy>/`, được lưu dần sau mỗi bài:

| File | Dùng để |
|---|---|
| `report.md` | Đọc nhanh |
| `ai-prompt.md` | Dán vào chatbot để lấy xu hướng và ý tưởng content (10 comment mỗi bài) |
| `posts.csv`, `comments.csv` | Mở bằng Excel. Lọc `so_reply` cao để tìm comment gây bàn luận |
| `data.json` | Dùng cho code khác |

## Tùy chọn

Sửa chủ đề trong `topics.json`: nhóm > chủ đề > chủ đề con > danh sách từ. Từ **đầu tiên** dùng để tìm trên Threads (mỗi từ là một trang phải mở), cả danh sách dùng để nhận diện chủ đề của bài. Từ có chữ hoa sẽ phân biệt hoa thường (`AI` khác `ai`).

Bài được xếp vào chủ đề có nhiều từ khớp nhất. Bài chỉ có một từ khớp, lại nằm sau 100 ký tự đầu, sẽ bị bỏ vì thường chỉ là nhắc thoáng qua. Cách này không hiểu nội dung nên vẫn có bài xếp sai; `ai-prompt.md` yêu cầu chatbot phân loại lại.

Ba nhóm đầu theo [báo cáo Threads Việt Nam của YouNet Media](https://younetmedia.com/nguoi-dung-viet-thuc-su-quan-tam-dieu-gi-tren-threads/). Nhóm "Quan hệ & Xã hội" và cách chia chủ đề con là lựa chọn của dự án này.

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `--topics topics.json` | topics.json | File chủ đề và từ khóa |
| `--accounts a,b` | | Lấy bài của các tài khoản này, không dùng file chủ đề và không lọc tiếng Việt |
| `--hours 24` | 24 (720 với `--accounts`) | Lấy bài trong N giờ qua |
| `--date 2026-12-30` | | Lấy bài của một ngày, thay cho `--hours` |
| `--max-posts 30` | 30 | Số bài tối đa |
| `--max-comments 30` | 30 | Số comment tối đa mỗi bài |
| `--min-comments 10` | 10 (0 với `--accounts`) | Bỏ bài có ít comment hơn |

`bun run start --help` hiện danh sách này. Mã thoát: 0 là có kết quả, 1 là không có bài hoặc nhập sai, 2 là phải dừng sớm.

Muốn đa dạng chủ đề hơn thì dùng `bun run start --hours 48`: khi thử ngày 31/12/2026, 24 giờ có 10 trong 15 chủ đề, 48 giờ có đủ 15.

## Giới hạn

- Chỉ đọc phần Threads gửi cho khách chưa đăng nhập: khoảng 20 bài mỗi từ khóa, 24 bài mỗi tài khoản và 25 comment gốc mỗi bài. "Nhiều nhất" là nhiều nhất trong số đó, không phải trên toàn Threads.
- Tìm theo chủ đề chỉ giữ bài tiếng Việt có dấu. Bỏ comment không có like hoặc có link.
- Ngày càng cũ thì càng ít bài, vì Threads không cho khách lọc theo ngày.
- Threads đổi cấu trúc trang thì `src/parse.ts` có thể phải sửa.
- Tool mở tối đa 3 trang cùng lúc, mỗi giây một trang. Trang lỗi mạng được thử lại một lần rồi bỏ qua. Tool dừng hẳn khi bị từ chối, hoặc khi 5 trang liền không có dữ liệu, và giữ những gì đã lấy. Tool không đăng nhập, không dùng proxy, không vượt captcha.

## Trước khi dùng

[robots.txt của Threads](https://www.threads.com/robots.txt) và [điều khoản của Meta](https://www.facebook.com/legal/automated_data_collection_terms) cấm thu thập tự động khi chưa có văn bản cho phép, kể cả cho mục đích cá nhân. Bạn tự chịu trách nhiệm khi chạy tool này. Đừng đăng lại nguyên văn bài của người khác hay công khai thư mục `output/`.

Dự án này không liên quan đến Meta hay Threads.

## Phát triển

```sh
bun test
bun run typecheck
```
