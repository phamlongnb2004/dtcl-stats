# MetaCoVN (metacovn.com) — ghi chú cho Claude

Web thống kê meta Đấu Trường Chân Lý (TFT) tiếng Việt, máy chủ VN2. Chủ dự án: Phạm Thành Long (thlong). Trả lời bằng tiếng Việt.

## Quy tắc
- Không bao giờ ghi Claude là tác giả/đồng tác giả (commit, package.json). Commit với tên "Phạm Thành Long".
- Không nhập hay yêu cầu dán API key/token/mật khẩu vào chat. Key nằm trong `.env` trên máy và trong Cloudflare Build secrets.
- Tuân thủ chính sách Riot: không thống kê lõi (Riot đã bỏ khỏi dữ liệu trận), không tra cứu/làm nhục người chơi. Bảng xếp hạng đang TẮT (`LEADERBOARD`) cho tới khi Riot duyệt app 921568 — mô tả app đã cam kết không có leaderboard.
- Không dùng logo Riot, không copy ảnh tự host của metatft.gg, không dùng thương hiệu "MetaTFT". Màu sắc khác metatft.gg.
- Giao diện phải trông chuyên nghiệp; kiểm tra cả điện thoại 360–390px (không tràn ngang).
- Báo cáo từng bước khi làm việc dài.

## Đẩy web (không cần máy tính)
- Repo GitHub `phamlongnb2004/dtcl-stats` nối với Worker `metacovn` qua **Cloudflare Workers Builds**: push lên `main` → Cloudflare chạy `bash scripts/cf-build.sh` (lấy trận từ Backblaze B2 → static → aggregate → content) rồi `npx wrangler deploy`.
- Chạy lại không đổi code: Cloudflare › metacovn › Deployments › Retry build.
- **Tự động cập nhật** (admin › Tự động cập nhật): chủ web dán key Riot mỗi ngày + link Deploy Hook (một lần), lưu KV `auto:riot`/`auto:hook` (không bao giờ trả về trình duyệt). Cron Worker `0 */6 * * *` gọi Deploy Hook nếu key < 24h; `cf-build.sh` đọc key qua `scripts/cf-kv.js` (token build có quyền KV), lấy trận, ghi kết quả vào `auto:crawl`.
- Lấy trận ngay trên Cloudflare: đặt secret `RIOT_API_KEY` (Settings › Build › Variables and secrets) rồi Retry build. Mỗi build quét cuốn chiếu tối đa 11 phút (`CRAWL_MINUTES`), ~300 người/lần (`CRAWL_SLICE`), nhớ chỗ dừng + trận chờ tải trong `data/crawl-cursor.json` (sao lưu B2). Key hết hạn → bỏ qua, vẫn build bằng dữ liệu B2. `backup.js` gộp file ngày với bản trên B2 nên máy nhà và Cloudflare cùng lấy trận không mất trận.
- GitHub Actions (`.github/workflows/update.yml`) KHÔNG chạy được: tài khoản GitHub bị khoá thanh toán.

## Dữ liệu
- Trận đấu lấy trên máy Windows của chủ dự án (`D:\DTCL-Stats`, chạy `3-LAY-SO-LIEU-THAT.bat`, có sẵn bước sao lưu B2). Key Riot dev hết hạn 24h.
- `data/` không lên Git, trừ `data/team-planner/TFTSet19.json` (mã Team Planner Mùa 19 — CommunityDragon chưa có; Graves 1097, Nasus 1098, Mordekaiser 1099, Kennen 1039, Kobuko 1040 đã thử trong game). Mã đội dạng `02` + 10 ô × 3 hex + `TFTSet19`.
- Hướng dẫn đội hình, bài viết, xếp vị trí: biên tập ở `/admin` (lưu trong KV, không cần build).

## Cấu trúc
- `scripts/aggregate.js` tính thống kê → `public/data/*.json`; `public/assets/app.js` giao diện (SPA); `public/admin/` trang quản trị; `worker/index.js` + `lib/admin-core.js` API admin; `scripts/seo.js` trang tĩnh SEO.

## Thông báo, theo dõi đội, admin tổng quan (12/2026)
- Thông báo lưu ở KV `notices` (mảng), bật/tắt tự động ở `notices:auto`. /api/live trả `notices` (chỉ cái đang hiện) + `noticeAuto`. Kiểu: bar (thanh ghim, #notice), bell (chuông ở .header-top), popup (hiện 1 lần, nhớ bằng localStorage `nt-pop`). `end: null` = không tự gỡ.
- Cửa sổ lớn có thể kèm `pledge` (ủng hộ từ thiện theo lượt: per, goal, cause, pay, source auto|manual, unit, manual, proof, since). auto = số mã người xem khác nhau bấm nút chính từ `since` (SiteData `ntGoCount`), /api/live trả sẵn `pledge.count`. Ghi đúng "lượt bấm", không gọi là lượt theo dõi.
- Theo dõi đội hình lưu trên trình duyệt (localStorage `follow` {id: hạng}); đổi hạng → mục trong chuông (`follow-log`).
- Build Cloudflare ghi thêm `auto:crawl-log` (40 lần gần nhất) qua `cf-kv.js push` → biểu đồ ở admin Tổng quan. Admin có bảng lệnh Ctrl K.

## Chia trận theo bản (12/2026)
- Riot giấu số phiên bản trong trận ("TFT Unreal Version ?.?.?.?"), crawl ghi `dv` = bản Data Dragon lúc tải, mà Data Dragon báo bản mới chậm. Vì vậy `aggregate.js` chia cả bản lớn lẫn bản vá chữ theo **giờ đánh** (`m.t`) so với giờ ra mắt trong `data/ban-va.json` (`{"ban":"19.2","tu":"…"}` và `{"ban":"19.1C",…}`). Chưa có giờ ra mắt thì mới dùng `dv`.
- `lib/hotfix-sync.js` (chạy trong static.js) tự lấy tên + ngày ra mắt cả bản lớn và bản vá chữ từ danh sách bài Cập Nhật; dòng tự nhập (không có `nguon`) được ưu tiên. Giờ ra mắt thật nhập tay ở `data/ban-va-tay.json` (file này lên Git, luôn thắng giờ tự lấy; 19.2 = 16/12/2026 08:00 giờ VN).
- Data Dragon chưa có bản mới thì mã bản tạm = bản trước + 1 (vd 16.25); khi có mã thật khác, `fixProvisionalHistory` đổi tên file trong `patch-history/`.
- Bản mới nhất chưa đủ `MIN_PATCH_MATCHES` (mặc định 500) trận thì web tạm hiện bản trước (meta.json có `pendingPatch`), đủ trận tự chuyển.
- **Tự nhận giờ ra bản** (`lib/release-detect.js`, chạy trong aggregate.js, kết quả `data/ban-va-gio.json` + chi tiết công khai `public/data/ban-va-nhan-dien.json`, hiện ở admin › Tự động cập nhật): thứ tự tin cậy (1) Worker cron `*/15 * * * *` đọc trang trạng thái công khai của Riot VN2 (`lib/riot-status.js`, không cần key) và ghi mốc bảo trì vào KV `riot:status-log`, build tải về `data/riot-status-log.json`; (2) khoảng không ai đánh dài bất thường trong ngày ra mắt (so với 5 ngày trước) hoặc đồ/tướng/mốc tộc hệ chỉ có ở bản mới; (3) buổi ghi trong bài ("tối" → 18h) hoặc đoán 8h sáng, ghi rõ là đoán. Giờ nhập tay vẫn thắng. Trận mới lưu thêm `gl` (độ dài trận, giây) để biết giờ bắt đầu.
- `cf-build.sh` sao lưu B2 lần cuối sau aggregate/content để ban-va.json, patch-labels.json, patch-history/ không bị mất.

## Bot + webhook Discord (12/2026)
- `lib/discord.js`, hướng dẫn cài ở `DISCORD-BOT.md`. Bot chỉ nhận lệnh gạch chéo qua HTTP ở `/api/discord` (kiểm tra chữ ký Ed25519, từ chối lệnh cũ hơn 5 phút), giới hạn 5 lệnh/phút mỗi người và 40/phút mỗi server bằng `rate()` của SiteData, `allowed_mentions` rỗng, chỉ trong server.
- Lệnh: /doihinh, /tuong, /trangbi, /loi (chỉ mô tả, không số liệu lõi), /banva. Đọc `public/data/*.json` qua ASSETS (giữ 5 phút) + KV `site.hidden`, `posts`.
- Lịch `*/15` gọi `discordCron`: tự đăng ký lệnh khi `COMMANDS` đổi (KV `discord:cmdv`), webhook đăng bài mới + bản mới (KV `discord:seen`; lần đầu chỉ ghi nhớ; tối đa 3 tin/lượt; bỏ bài cũ hơn 7 ngày). Không thêm cron mới (gói Free tối đa 5 lịch mỗi tài khoản).
- Khoá: dán ở admin › Discord (chỉ chủ web; API `/api/admin/discord` GET/PUT, `/api/admin/discord/test`), lưu KV `discord:cfg`, không bao giờ trả khoá về trình duyệt; lưu xong đăng ký lệnh ngay. Hoặc Secret Worker `DISCORD_PUBLIC_KEY`, `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_WEBHOOK_URL` (thắng KV). Thiếu thì phần đó tự tắt. Chạy thử: `node test/discord-test.js`.
- Ảnh kèm lệnh: `scripts/discord-images.js` vẽ sẵn lúc build (bước trong `cf-build.sh`, lỗi thì bỏ qua) ra `public/dc/{c,u,i}/*.webp` + `public/dc/tier.webp`, danh sách `public/data/dc-anh.json`. Bot gắn `image` khi có trong danh sách, tier list chỉ gắn khi `hid` khớp `site.hidden` hiện tại. Thư viện vẽ cài vào `.cache/dcimg`, không thêm vào package.json. Không vẽ ảnh trong Worker (gói Free 10 ms CPU).
