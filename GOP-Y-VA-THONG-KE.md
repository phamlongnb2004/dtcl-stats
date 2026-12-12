# Thống kê truy cập và hộp thư Góp ý

## Thống kê truy cập (admin › Thống kê truy cập)
- Tự chạy, không cần cài gì. Số liệu lưu trong Durable Object `SiteData` (SQLite) của Worker `metacovn`, có sẵn ở gói Cloudflare Free, tự tạo khi deploy (xem `wrangler.toml`).
- Không cookie, không lưu IP: người xem được đếm bằng mã băm đổi mới mỗi ngày. Trình duyệt bật Do Not Track / Global Privacy Control và bot không được tính.
- Giới hạn gói Free (tính chung mỗi ngày, đặt lại lúc 7 giờ sáng giờ VN): 100.000 lượt gọi Worker và 100.000 dòng ghi. Mỗi lượt xem trang tốn khoảng 2 lượt gọi, nên đủ cho khoảng 40.000 lượt xem trang mỗi ngày. Vượt quá thì chỉ phần đếm bị ngừng tới hôm sau, web vẫn chạy.
- Từ khoá tìm kiếm: Google không gửi cho web, xem ở Google Search Console (SEO-GOOGLE.md).

## Trang Góp ý / Báo lỗi (/gop-y/)
Chạy được ngay: khi chưa cài Turnstile, web dùng câu hỏi cộng số để chặn người máy; khi chưa cài email, admin trả lời bằng nút "Mở Gmail".
Chống spam có sẵn: ô bẫy ẩn, điền quá nhanh bị chặn, tối đa 3 thư / 10 phút và 8 thư / ngày cho mỗi mạng, giới hạn link trong thư.

Cài thêm (đều ở Cloudflare › Workers & Pages › metacovn › Settings › Variables and Secrets, chọn loại **Secret**; không dán khoá vào chat hay vào code; cài xong có hiệu lực ngay):

1. **Ô kiểm tra người thật Cloudflare Turnstile**
   - Cloudflare › Turnstile › Add widget: tên miền `metacovn.com`, Widget mode: Managed.
   - Chép Site Key vào `TURNSTILE_SITE_KEY`, Secret Key vào `TURNSTILE_SECRET`.
2. **Gửi email trả lời thẳng từ admin (Resend, miễn phí 3.000 thư/tháng)**
   - Đăng ký resend.com › Domains › Add domain `metacovn.com` › thêm các bản ghi DNS Resend đưa vào Cloudflare DNS (Resend có nút tự thêm cho Cloudflare) › chờ Verified.
   - Resend › API Keys › Create (quyền Sending access) › chép vào `RESEND_API_KEY`.
   - `MAIL_FROM`: `MetaCoVN <hotro@metacovn.com>` (phải là tên miền đã Verified).
   - Không bắt buộc: `MAIL_NOTIFY` = email của bạn để nhận thư báo mỗi khi có góp ý mới; `MAIL_REPLY_TO` = email nhận khi người dùng bấm Trả lời (mặc định dùng `MAIL_NOTIFY`).
   - Muốn người dùng trả lời lại được vào hotro@metacovn.com thì bật Cloudflare › Email › Email Routing chuyển tiếp địa chỉ đó về Gmail của bạn.
