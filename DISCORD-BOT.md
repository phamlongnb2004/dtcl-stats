# Bot và webhook Discord cho MetaCoVN

Có hai phần, chạy ngay trong Worker `metacovn` đang có (không cần máy tính bật, không thêm Worker hay lịch chạy mới):

- **Bot lệnh gạch chéo:** gõ `/doihinh`, `/tuong`, `/trangbi`, `/loi`, `/banva` trong server, bot trả lời bằng số liệu của metacovn.com kèm nút mở trang.
- **Webhook tin mới:** tự đăng vào một kênh khi có bài viết mới hoặc khi web chuyển sang số liệu bản mới.

Làm được trên điện thoại. Chỗ nào điện thoại không có mục cần tìm, mở trang đó bằng trình duyệt và bật "Xem như máy tính".

## Các lệnh

| Lệnh | Trả lời |
|---|---|
| `/doihinh` | Top 5 đội hình (thêm `so:` để xem 3–10 đội). Thêm `ten:` (tên đội hoặc tướng chủ lực) để xem chi tiết một đội. |
| `/tuong ten:` | Hạng trung bình, top 4, tỉ lệ thắng, tỉ lệ chọn, trang bị hay dùng. |
| `/trangbi ten:` | Số liệu trang bị và các tướng hợp nhất. |
| `/loi ten:` | Mô tả lõi nâng cấp. **Không có số liệu lõi**, vì Riot đã bỏ lõi khỏi dữ liệu trận. |
| `/banva` | Bản đang hiện số liệu, số trận, giờ cập nhật, bài cập nhật mới nhất. |

Gõ tên không dấu hay sai một chữ vẫn tìm được. Đội hình bạn đã ẩn trong admin cũng bị ẩn trong bot.

## Chống spam và giữ an toàn (đã có sẵn trong code)

- Bot không kết nối liên tục và không đọc tin nhắn thường, chỉ nhận lệnh gạch chéo Discord gửi tới `https://metacovn.com/api/discord`.
- Mọi lệnh được kiểm tra chữ ký của Discord. Lệnh giả, lệnh bị sửa giữa đường, hoặc lệnh cũ hơn 5 phút gửi lại đều bị từ chối.
- Mỗi người tối đa **5 lệnh / phút**, mỗi server tối đa **40 lệnh / phút**. Quá mức thì bot chỉ nhắn riêng cho người đó "đợi 1 phút".
- Bot không bao giờ ping ai (không @everyone, không @vai trò), chỉ chạy trong server, không chạy trong tin nhắn riêng.
- Lỗi và "không tìm thấy" chỉ người gọi lệnh thấy, kênh không bị rác.
- Webhook: lần chạy đầu chỉ ghi nhớ các bài đang có, **không đăng gì**. Sau đó mỗi bài chỉ đăng một lần, mỗi lượt (15 phút) tối đa 3 tin, bài cũ hơn 7 ngày không đăng. Bài nháp, trang tĩnh và bài hẹn ngày sau không đăng.
- Token bot và link webhook chỉ nằm trong **Secret của Cloudflare**, không có trong code hay GitHub.
- Thiếu secret nào thì phần đó tự tắt, web vẫn chạy bình thường.

## Bước 1. Tạo app và bot trên Discord

1. Mở https://discord.com/developers/applications, đăng nhập Discord, bấm **New Application**, đặt tên `MetaCoVN`, đồng ý điều khoản của Discord rồi bấm **Create**.
2. Mục **General Information**:
   - Tải logo MetaCoVN vào **App Icon**, viết mô tả ngắn.
   - Chép **Application ID** và **Public Key** (cất tạm vào ghi chú riêng trên điện thoại, không gửi cho ai).
3. Mục **Bot**:
   - Bấm **Reset Token**, xác nhận, chép **Token** (chỉ hiện một lần). Đây là khoá quan trọng nhất, đừng dán vào chat, Discord hay GitHub.
   - Tắt **Public Bot** nếu chỉ muốn bot ở server của bạn (bật lại khi muốn cho server khác mời).
   - Ở **Privileged Gateway Intents**, để **tắt cả ba**. Bot không cần.
4. Mục **Installation**:
   - **Installation Contexts:** chỉ tick **Guild Install**, bỏ **User Install**.
   - **Install Link:** chọn **None** (dùng link mời ở Bước 4).

## Bước 2. Tạo webhook cho kênh tin mới

1. Trong server, tạo một kênh chỉ để đăng tin, ví dụ `#tin-moi-metacovn`. Nên để thành viên chỉ đọc, không gửi tin vào kênh này.
2. Vào **Cài đặt máy chủ › Tích hợp (Integrations) › Webhook › Webhook mới**.
3. Đặt tên `MetaCoVN`, chọn ảnh logo, chọn kênh `#tin-moi-metacovn`, rồi bấm **Sao chép URL webhook**.

Link webhook ai có cũng đăng được vào kênh của bạn, nên giữ kín như mật khẩu.

## Bước 3. Đặt secret trên Cloudflare

Làm sau khi code bot đã lên trang thật.

1. Mở https://dash.cloudflare.com › **Workers & Pages** › **metacovn** › **Settings** › **Variables and Secrets** (phần của Worker, **không phải** mục Build).
2. Bấm **Add**, chọn **Type: Secret**, thêm lần lượt 4 dòng:

| Tên (gõ đúng y hệt) | Giá trị |
|---|---|
| `DISCORD_PUBLIC_KEY` | Public Key ở Bước 1 |
| `DISCORD_APPLICATION_ID` | Application ID ở Bước 1 |
| `DISCORD_BOT_TOKEN` | Token bot ở Bước 1 |
| `DISCORD_WEBHOOK_URL` | Link webhook ở Bước 2 |

3. Bấm **Deploy** (hoặc **Save and deploy**). Secret vẫn giữ nguyên qua các lần Cloudflare build lại.

Chỉ muốn webhook mà chưa cần bot thì chỉ đặt `DISCORD_WEBHOOK_URL`, và ngược lại.

## Bước 4. Nối bot với web và mời bot vào server

1. Quay lại **Discord Developer Portal › General Information**, dán vào **Interactions Endpoint URL**:
   `https://metacovn.com/api/discord`
   rồi bấm **Save Changes**. Discord sẽ thử gọi địa chỉ này. Báo lỗi thì kiểm tra lại `DISCORD_PUBLIC_KEY` ở Bước 3.
2. Mời bot vào server bằng link sau, thay `APP_ID` bằng Application ID của bạn:
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=applications.commands`
   Link này chỉ xin quyền dùng lệnh gạch chéo, **không xin quyền đọc tin, gửi tin hay quản lý gì cả**.
3. Lệnh tự đăng ký với Discord trong vòng 15 phút (lịch chạy sẵn của web). Muốn có ngay thì trên máy tính, thêm `DISCORD_APPLICATION_ID` và `DISCORD_BOT_TOKEN` vào file `.env` rồi chạy `node scripts/discord-commands.mjs`.
4. Gõ `/banva` trong server để thử. Chưa thấy lệnh thì thoát Discord rồi mở lại.

Webhook lần đầu chỉ ghi nhớ bài đang có. Muốn thử, đăng một bài mới trong admin, khoảng 15 phút sau tin sẽ hiện ở kênh.

## Bước 5. Chặn người lạ spam trong server (cài đặt của Discord)

Bot đã tự chống spam lệnh. Phần dưới chặn người lạ spam tin nhắn trong server.

1. **Mức xác minh:** Cài đặt máy chủ › **An toàn (Safety Setup)** › **Mức xác minh (Verification Level)** › chọn **Trung bình (Medium)**: phải có email đã xác minh và có tài khoản Discord hơn 5 phút. Bị spam nhiều thì lên **Cao (High)**: phải ở trong server hơn 10 phút mới được nhắn.
2. **AutoMod:** Cài đặt máy chủ › **AutoMod**, bật:
   - **Chặn spam nhắc tên (Block Mention Spam):** ví dụ chặn tin nhắc quá 5 người, kèm hành động **tạm cấm chat (timeout)**.
   - **Chặn nội dung nghi là spam (Block Suspected Spam Content).**
   - **Chặn từ hay bị báo cáo (Commonly Flagged Words).**
   - **Chặn từ tự đặt (Custom Words):** thêm các từ hay gặp trong tin lừa đảo, ví dụ `nitro free`, `steam gift`, link rút gọn lạ.
   - Chọn một kênh riêng cho quản trị viên ở mục **Gửi cảnh báo tới kênh** để xem AutoMod đã chặn gì.
3. **Chống raid:** trong **An toàn (Safety Setup)**, bật **chống raid / phát hiện tham gia hàng loạt (Raid protection)** và **yêu cầu xác minh CAPTCHA với tài khoản đáng ngờ**.
4. **Giới hạn chỗ dùng bot:** Cài đặt máy chủ › **Tích hợp › MetaCoVN** › chọn kênh và vai trò được dùng lệnh, ví dụ chỉ kênh `#hoi-bot`. Có thể bật **Chế độ chậm (Slowmode)** 5–10 giây cho kênh đó.
5. **Kênh tin mới:** để `@everyone` không được gửi tin, chỉ webhook đăng.

## Khi lộ khoá

- **Lộ token bot:** Developer Portal › Bot › **Reset Token**, rồi sửa secret `DISCORD_BOT_TOKEN` trên Cloudflare.
- **Lộ link webhook:** xoá webhook trong Discord, tạo webhook mới, sửa secret `DISCORD_WEBHOOK_URL`.
- **Muốn tắt hẳn:** xoá các secret `DISCORD_*` trên Cloudflare. Bot báo "không tìm thấy", webhook ngừng đăng, web không ảnh hưởng.

## Giới hạn gói Free

- Mỗi lệnh bot tính 1 lượt vào giới hạn 100.000 lượt/ngày của tài khoản Cloudflare (dùng chung với metacovn.com). Webhook chạy trong lịch 15 phút có sẵn, không thêm lượt.
- Bot đọc thẳng file số liệu của web, giữ 5 phút trong bộ nhớ, nên mỗi lệnh xử lý rất nhanh.
- Bot không gọi Riot API, chỉ hiện số liệu web đã tổng hợp. Khi gửi hoặc cập nhật mô tả app Riot (921568), nên ghi thêm là có bot Discord hiển thị cùng số liệu với web.

## Kỹ thuật (cho người sửa code)

- Code: `lib/discord.js`. Nối vào `worker/index.js` ở đường dẫn `/api/discord` và trong lịch `*/15 * * * *`.
- Giới hạn tần suất dùng `rate()` của Durable Object `SiteData` (khoá `dc:u:<người>`, `dc:g:<server>`).
- KV: `discord:seen` (bài và bản đã đăng), `discord:cmdv` (phiên bản danh sách lệnh đã đăng ký), `discord:cmd-try` (đăng ký lỗi thì đợi 1 giờ mới thử lại).
- Đổi lệnh: sửa `COMMANDS` trong `lib/discord.js`, lịch 15 phút tự đăng ký lại.
- Chạy thử trên máy, không cần mạng: `node test/discord-test.js`.
