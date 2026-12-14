---
title: Chính Sách Quyền Riêng Tư
slug: chinh-sach-quyen-rieng-tu
group: Thông Tin
---
Cập nhật: 12/12/2026

{{SITE_NAME}} là trang thống kê meta Đấu Trường Chân Lý (Teamfight Tactics) do một cá nhân phát triển. Trang này giải thích dữ liệu nào được dùng và dùng thế nào.

## Bạn không cần tài khoản

- Trang không có đăng ký hay đăng nhập dành cho người xem.
- Trang không đặt cookie cho người xem, không chạy quảng cáo và không dùng công cụ theo dõi của bên thứ ba (không Google Analytics, không Facebook Pixel).
- Góc luyện tập lưu điểm kỷ lục của bạn trong bộ nhớ trình duyệt (localStorage) ngay trên máy bạn; điểm này không được gửi đi đâu. Xoá dữ liệu trình duyệt là điểm mất.
- Ảnh chia sẻ (đội hình, tier list) được vẽ ngay trên trình duyệt của bạn, không tải lên máy chủ của trang.
- Trang quản trị dùng một cookie đăng nhập chỉ dành cho người quản lý web.
- Phông chữ được tải từ Google Fonts và trang được phục vụ qua Cloudflare, nên hai dịch vụ này có thể ghi nhận địa chỉ IP và thông tin trình duyệt theo chính sách riêng của họ.

## Đếm lượt xem (thống kê của chính trang)

Để biết trang nào được xem nhiều và cải thiện nội dung, trang tự đếm lượt xem bằng công cụ của chính mình, lưu trên Cloudflare:

- Mỗi lần bạn mở một trang, trình duyệt gửi: đường dẫn trang, trang đã dẫn bạn tới (ví dụ Google, Facebook), độ rộng màn hình, ngôn ngữ trình duyệt và thời gian bạn xem trang đó.
- Máy chủ ghi thêm quốc gia và thành phố (ước lượng từ mạng, do Cloudflare cung cấp), loại thiết bị, trình duyệt và hệ điều hành.
- Để không đếm một người thành nhiều người (ví dụ khi bạn đổi từ wifi sang 4G/5G), trình duyệt của bạn giữ một **mã ngẫu nhiên** và ngày bạn ghé lần đầu trong bộ nhớ trình duyệt (localStorage, **không phải cookie**). Mã này không chứa tên, email hay thông tin gì về bạn; máy chủ chỉ lưu mã băm một chiều của nó. Bạn xoá dữ liệu trình duyệt là mã mất và trang coi bạn là người mới.
- Địa chỉ IP **không được lưu**. Chỉ khi trình duyệt chặn bộ nhớ, trang mới dùng IP và thông tin trình duyệt trộn với khoá bí mật thành một mã băm một chiều, mã này **đổi mới mỗi ngày**.
- Khi trang hiện cửa sổ thông báo, trình duyệt gửi thêm bạn đã bấm gì trên cửa sổ đó (nút chính, ✕, "Để sau", bấm ra ngoài, "Không hiện lại"), kèm cùng mã ngẫu nhiên ở trên. Số này chỉ dùng để biết thông báo nào hữu ích.
- Nếu trình duyệt bật "Do Not Track" hoặc "Global Privacy Control", trang **không đếm** lượt xem của bạn.
- Số liệu này chỉ người quản lý web xem được: số tổng hợp và danh sách lượt xem gần đây (giờ xem, trang, nguồn, quốc gia/thành phố, thiết bị), mỗi người chỉ hiện bằng một mã ẩn danh. Số liệu tự xoá sau khoảng 13 tháng.

## Góp ý và báo lỗi

- Khi bạn gửi thư ở trang [Góp ý / Báo lỗi](/gop-y/), trang lưu tên, email, nội dung, link và ảnh bạn đính kèm, kèm loại thiết bị và quốc gia/thành phố ước lượng.
- Email chỉ dùng để trả lời đúng thư đó. Trang không gửi quảng cáo và không chia sẻ email cho ai.
- Để chặn thư rác, trang dùng Cloudflare Turnstile (ô kiểm tra người thật của Cloudflare, không bắt bạn chọn ảnh) và giới hạn số thư từ một mạng. Turnstile do Cloudflare vận hành theo chính sách riêng của họ.
- Thư trả lời được gửi qua dịch vụ email Resend. Bạn có thể yêu cầu xoá thư của mình bất cứ lúc nào qua địa chỉ liên hệ bên dưới.

## Dữ liệu trận đấu từ Riot Games API

- Trang lấy dữ liệu trận đấu xếp hạng công khai của người chơi hạng Cao Thủ trở lên ở máy chủ Việt Nam (và một phần máy chủ Hàn Quốc để so sánh meta) qua Riot Games API chính thức.
- Dữ liệu này gồm mã định danh ẩn danh của Riot (PUUID), thứ hạng cuối trận, tướng, trang bị và tộc hệ đã dùng.
- Dữ liệu chỉ được dùng để tính thống kê tổng hợp (theo tướng, trang bị, tộc hệ, đội hình). Trang **không hiển thị** tên, Riot ID, lịch sử đấu hay bất kỳ thông tin nào về từng người chơi.
- Dữ liệu thô được lưu trên máy của người phát triển, không đăng công khai, và được xoá tự động sau tối đa 14 ngày.
- Khi Riot Games gửi yêu cầu xoá dữ liệu của người chơi (theo GDPR hoặc luật tương tự), dữ liệu đó sẽ được xoá.

## Liên hệ

Gửi yêu cầu xoá dữ liệu hoặc câu hỏi về quyền riêng tư tới: {{CONTACT_EMAIL}}

## English summary

{{SITE_NAME}} has no user accounts, sets no cookies for visitors (only the site owner's admin login uses one) and runs no ads or third-party trackers. The site counts page views with its own first-party tool on Cloudflare: page path, referrer, screen width, browser language, time on page, approximate country/city, device, browser and OS. IP addresses are not stored. To count each visitor once (even when switching between Wi-Fi and mobile data), your browser keeps a random code and your first-visit date in localStorage (not a cookie); the server stores only a one-way hash of that code, and clearing browser data removes it. If storage is blocked, a daily-changing hash of IP and browser is used instead. Visits from browsers logged in to the admin area are not counted. Only the site owner sees the data: totals and a recent-visits list labelled by an anonymous code. Data is deleted after about 13 months, and Do Not Track / Global Privacy Control are respected. Feedback sent through /gop-y/ (name, email, message, optional link and screenshot) is stored only to answer you, protected by Cloudflare Turnstile, replied to via Resend, and deleted on request. Practice-quiz best scores stay in your browser's localStorage; share images are drawn in your browser. Fonts are loaded from Google Fonts and the site is served by Cloudflare, which may log IP addresses. Public ranked match data (PUUID, placement, units, items, traits) of Master+ players on VN2 (and KR for a meta comparison) is fetched through the official Riot Games API, used only for aggregated statistics, never shown per player, kept privately for at most 14 days and deleted on request. Contact: {{CONTACT_EMAIL}}
