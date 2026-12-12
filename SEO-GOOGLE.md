# Đưa MetaCoVN lên Google

## Web đã có sẵn

- **Trang in sẵn cho từng tướng, đội hình, trang bị, tộc hệ, lõi, bài viết.** Google đọc được tiêu đề, mô tả và chữ mà không cần chạy JavaScript.
- **Tiêu đề có số mùa và số bản, tự đổi theo dữ liệu.**
- **Trang `/mo-khoa-tuong/`** (cách mở khoá tướng): điều kiện từng tướng được in sẵn thành chữ để Google đọc.
- **`sitemap.xml` và `robots.txt`.** Tự tạo mỗi lần Cloudflare build, vì `scripts/cf-build.sh` đã đặt `SITE_URL=https://metacovn.com`.
- **Team Builder có link chia sẻ, trang đội hình có nút tạo ảnh chia sẻ.**

## Việc bạn làm một lần

1. **Kiểm tra sitemap.** Sau khi Cloudflare build xong, mở `https://metacovn.com/sitemap.xml` để chắc là có file và có dòng `/mo-khoa-tuong/`.

2. **Thêm web vào Google Search Console:** https://search.google.com/search-console
   - Chọn "Miền" (Domain), gõ `metacovn.com`. Google đưa một dòng TXT.
   - Vào Cloudflare, mở tên miền, chọn DNS, bấm Add record, chọn loại TXT, Name là `@`, dán dòng đó vào, lưu lại.
   - Quay về Google bấm Xác minh.

3. **Nộp sitemap.** Trong Search Console, mở mục Sơ đồ trang web (Sitemaps) và nhập `sitemap.xml`.

4. **Xin lập chỉ mục trước cho vài trang chính.** Dán từng địa chỉ vào ô "Kiểm tra URL" ở đầu trang, rồi bấm "Yêu cầu lập chỉ mục":
   - trang chủ
   - `/comps/`
   - `/units/`
   - `/mo-khoa-tuong/`

## Mỗi bản cập nhật mới

- Xem mục "Trang" (Pages) trong Search Console để biết trang nào bị lỗi lập chỉ mục.
- Khi sang mùa mới, sửa `content/unlocks.json` (số mùa, điều kiện từng tướng) rồi đẩy lên GitHub. Nếu số mùa trong file khác mùa trên web, trang mở khoá sẽ báo khác mùa.
- Thỉnh thoảng thử tốc độ ở https://pagespeed.web.dev

## Việc ngoài web (bạn tự làm)

- Đăng ảnh tier list hoặc ảnh đội hình (nút "Tạo ảnh chia sẻ") lên nhóm Facebook, Discord DTCL, kèm link web.
- Nhờ streamer hoặc YouTuber nhỏ để link web dưới video.
