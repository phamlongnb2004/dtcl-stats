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

Kèm ảnh lớn: `/doihinh ten:` có ảnh cả đội (tướng, trang bị, tộc hệ, số liệu), `/doihinh` và `/banva` có ảnh tier list, `/tuong` có thẻ tướng (trang bị hay dùng, bộ đồ hay dùng, đội hình có tướng), `/trangbi` có thẻ trang bị (tướng cầm hợp nhất). Ảnh vẽ sẵn mỗi lần build, nên luôn khớp số liệu đang hiện trên web. Ẩn/hiện đội trong admin sau khi build thì tier list tạm không kèm ảnh tới lần build sau, các ảnh khác vẫn hiện.

## Chống spam và giữ an toàn (đã có sẵn trong code)

- Bot không kết nối liên tục và không đọc tin nhắn thường, chỉ nhận lệnh gạch chéo Discord gửi tới `https://metacovn.com/api/discord`.
- Mọi lệnh được kiểm tra chữ ký của Discord. Lệnh giả, lệnh bị sửa giữa đường, hoặc lệnh cũ hơn 5 phút gửi lại đều bị từ chối.
- Mỗi người tối đa **5 lệnh / phút**, mỗi server tối đa **40 lệnh / phút**. Quá mức thì bot chỉ nhắn riêng cho người đó "đợi 1 phút".
- Bot không bao giờ ping ai (không @everyone, không @vai trò), chỉ chạy trong server, không chạy trong tin nhắn riêng.
- Lỗi và "không tìm thấy" chỉ người gọi lệnh thấy, kênh không bị rác.
- Webhook: lần chạy đầu chỉ ghi nhớ các bài đang có, **không đăng gì**. Sau đó mỗi bài chỉ đăng một lần, mỗi lượt (15 phút) tối đa 3 tin, bài cũ hơn 7 ngày không đăng. Bài nháp, trang tĩnh và bài hẹn ngày sau không đăng.
- Khoá dán ở **admin › Discord** (chỉ tài khoản chủ web thấy) và lưu kín trên Cloudflare, trang admin không bao giờ hiện lại, không có trong code hay GitHub.
- Thiếu khoá nào thì phần đó tự tắt, web vẫn chạy bình thường.

## Bước 1. Tạo app và bot trên Discord

1. Mở https://discord.com/developers/applications, đăng nhập Discord, bấm **New Application**, đặt tên `MetaCoVN`, đồng ý điều khoản của Discord rồi bấm **Create**.
2. Mục **General Information**:
   - Tải logo vào **App Icon** (dùng file `logo-vuong.png` trong thư mục logo đi kèm, hoặc `icon-512.png` của web), viết mô tả ngắn. Ảnh này cũng là ảnh đại diện của bot trong server.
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
3. Đặt tên `MetaCoVN`, chọn kênh `#tin-moi-metacovn`, rồi bấm **Sao chép URL webhook**.

Ảnh và tên của webhook không cần chọn: mỗi tin web tự gửi kèm tên MetaCoVN và logo của web.

Link webhook ai có cũng đăng được vào kênh của bạn, nên giữ kín như mật khẩu.

## Bước 3. Dán khoá ở trang admin

Làm sau khi code bot đã lên trang thật.

1. Mở https://metacovn.com/admin, đăng nhập bằng **tài khoản chủ web**, vào mục **Discord** (nhóm Nội dung). Biên tập viên không thấy mục này.
2. Dán **Public Key**, **Token bot** và **Link webhook** rồi bấm **Lưu khoá**. Application ID có thể bỏ trống, web tự lấy từ token.
   - Web thử token và link webhook với Discord trước khi lưu, dán sai thì báo lỗi ngay.
   - Khoá lưu kín trên Cloudflare. Lần sau mở lại, ô khoá để trống, ghi "Đã có". Muốn thay thì dán khoá mới, ô để trống thì giữ khoá cũ.
   - Lưu xong, web đăng ký lệnh với Discord ngay, mục Tình trạng hiện "Đã đăng ký 5 lệnh".
3. Bấm **Gửi tin thử**: kênh tin mới sẽ nhận một tin "Kết nối MetaCoVN thành công".

Chỉ muốn webhook mà chưa cần bot thì chỉ dán link webhook, và ngược lại.

Cách khác (trên máy tính): đặt Secret ở Cloudflare › Workers & Pages › metacovn › Settings › Variables and Secrets với tên `DISCORD_PUBLIC_KEY`, `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_WEBHOOK_URL`. Secret thắng khoá dán ở admin, và ô tương ứng trong admin sẽ bị khoá.

## Bước 4. Nối bot với web và mời bot vào server

1. Ở admin › Discord, bấm **Copy** cạnh **Interactions Endpoint URL** (`https://metacovn.com/api/discord`).
2. Quay lại **Discord Developer Portal › General Information**, dán vào ô **Interactions Endpoint URL** rồi bấm **Save Changes**. Discord sẽ thử gọi địa chỉ này. Báo lỗi thì đợi 1 phút sau khi lưu khoá rồi bấm lại, vẫn lỗi thì kiểm tra Public Key.
3. Ở admin › Discord, bấm **Mở** cạnh **Link mời bot**, chọn server rồi bấm **Uỷ quyền**. Link này chỉ xin quyền dùng lệnh gạch chéo, **không xin quyền đọc tin, gửi tin hay quản lý gì cả**.
4. Gõ `/banva` trong server để thử. Chưa thấy lệnh thì thoát Discord rồi mở lại.

Webhook lần đầu chỉ ghi nhớ bài đang có, không đăng lại bài cũ. Khi đăng bài mới trong admin, khoảng 15 phút sau tin sẽ hiện ở kênh.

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

- **Lộ token bot:** Developer Portal › Bot › **Reset Token**, rồi dán token mới ở admin › Discord.
- **Lộ link webhook:** xoá webhook trong Discord, tạo webhook mới, dán link mới ở admin › Discord.
- **Muốn tắt hẳn:** admin › Discord › **Tắt Discord** (và xoá các secret `DISCORD_*` trên Cloudflare nếu đã đặt). Bot báo "không tìm thấy", webhook ngừng đăng, web không ảnh hưởng.
- Mọi lần lưu khoá, tắt hay gửi tin thử đều ghi vào **Nhật ký thao tác** của admin.

## Giới hạn gói Free

- Mỗi lệnh bot tính 1 lượt vào giới hạn 100.000 lượt/ngày của tài khoản Cloudflare (dùng chung với metacovn.com). Webhook chạy trong lịch 15 phút có sẵn, không thêm lượt.
- Bot đọc thẳng file số liệu của web, giữ 5 phút trong bộ nhớ, nên mỗi lệnh xử lý rất nhanh.
- Ảnh kèm lệnh là file tĩnh vẽ lúc build (khoảng 200–300 file ~50–90 KB, giới hạn gói Free là 20.000 file). Discord tải ảnh thẳng từ web như mọi ảnh tĩnh: miễn phí, không tính vào 100.000 lượt/ngày, Worker không phải vẽ gì (gói Free chỉ cho 10 ms CPU mỗi lượt, không đủ để vẽ ảnh lúc gõ lệnh). Build dài thêm khoảng nửa phút, trong khi gói Free có 3.000 phút build mỗi tháng và mỗi lần build tối đa 20 phút.
- Bot không gọi Riot API, chỉ hiện số liệu web đã tổng hợp. Khi gửi hoặc cập nhật mô tả app Riot (921568), nên ghi thêm là có bot Discord hiển thị cùng số liệu với web.

## Kỹ thuật (cho người sửa code)

- Code: `lib/discord.js`. Nối vào `worker/index.js` ở đường dẫn `/api/discord` và trong lịch `*/15 * * * *`.
- Giới hạn tần suất dùng `rate()` của Durable Object `SiteData` (khoá `dc:u:<người>`, `dc:g:<server>`).
- Khoá: KV `discord:cfg` (dán ở admin, API `/api/admin/discord` chỉ chủ web, không bao giờ trả khoá về) hoặc secret `DISCORD_*` (thắng).
- KV: `discord:last` (kết quả đăng tin gần nhất, hiện ở admin), `discord:cmd-err`, `discord:seen` (bài và bản đã đăng), `discord:cmdv` (phiên bản danh sách lệnh đã đăng ký), `discord:cmd-try` (đăng ký lỗi thì đợi 1 giờ mới thử lại).
- Đổi lệnh: sửa `COMMANDS` trong `lib/discord.js`, lịch 15 phút tự đăng ký lại.
- Chạy thử trên máy, không cần mạng: `node test/discord-test.js`.
- Ảnh: `scripts/discord-images.js` (chạy trong `cf-build.sh` sau content.js, lỗi thì bỏ qua). Vẽ bằng `@napi-rs/canvas` + font Be Vietnam Pro, cài riêng vào `.cache/dcimg` (không nằm trong package.json). Ra `public/dc/c/<đội>.webp`, `public/dc/u/<tướng>.webp`, `public/dc/i/<trang bị>.webp`, `public/dc/tier.webp` (1200×630) và danh sách `public/data/dc-anh.json` (`v` = mã phiên bản để Discord không giữ ảnh cũ, `hid` = đội ẩn lúc vẽ). Bot chỉ gắn ảnh có trong danh sách; chưa có thì trả lời bằng chữ như cũ. Vẽ thử trên máy: `npm i --prefix .cache/dcimg @napi-rs/canvas@1.2.1 @fontsource/be-vietnam-pro@5` rồi `DC_RENDER_DIR=.cache/dcimg node scripts/discord-images.js` (thêm `DC_ICON_DIR=<thư mục icon>` nếu máy không tải được ảnh tướng).
