# DTCL Stats — web thống kê meta Đấu Trường Chân Lý

Web kiểu MetaTFT: **Đội hình · Tướng · Trang bị · Tộc hệ · Bảng tỷ lệ · Bài viết cập nhật**, số liệu tự tính từ trận đấu xếp hạng rank cao lấy qua **Riot API**, tên tiếng Việt + icon lấy từ **CommunityDragon**.

Không cần cài thư viện nào — chỉ cần **Node.js 18+**.

## Bấm file .bat (Windows)

| File | Việc làm |
|---|---|
| `1-XEM-THU-DU-LIEU-MAU.bat` | Tạo số liệu giả lập + mở web thử ở http://localhost:3000 |
| `2-DAT-RIOT-API-KEY.bat` | Dán Riot API key (lưu vào `.env`, key dev hết hạn sau 24h) |
| `3-LAY-SO-LIEU-THAT.bat` | Crawl trận rank cao + tính thống kê thật |
| `4-DAY-LEN-CLOUDFLARE.bat` | Đẩy web lên Cloudflare (dùng phiên đăng nhập wrangler sẵn có trên máy, giống MedKioViet) |
| `5-BAT-TU-DONG-CAP-NHAT-6-GIO.bat` | Tạo lịch Windows: 6 giờ/lần tự lấy số liệu + đẩy lên Cloudflare (tắt: `tools\tat-tu-dong.bat`) |
| `CHAY-THU-TREN-MAY.bat` | Mở web trên máy với số liệu hiện có |

Web chạy trên **Cloudflare Workers (Static Assets, gói Free)**, tên `dtcl-stats` → `https://dtcl-stats.<tài-khoản>.workers.dev`. Gắn tên miền riêng trong Dashboard › Workers & Pages › dtcl-stats › Settings › Domains & Routes.

## Chạy thử ngay (dữ liệu giả lập)

```bash
npm run demo     # tạo 1.500 trận giả + tải tên/icon thật của mùa hiện tại
npm run dev      # mở http://localhost:3000
```

Trang sẽ hiện dải đỏ "dữ liệu giả lập" — số liệu chỉ để xem giao diện.

## Lấy số liệu thật

1. Vào https://developer.riotgames.com, đăng nhập, copy **Development API Key** (hết hạn sau 24h). Muốn chạy lâu dài thì đăng ký *Personal API Key* cho dự án.
2. Copy `.env.example` thành `.env`, dán key vào `RIOT_API_KEY=`.
3. Chạy:

```bash
npm run update   # crawl → tải dữ liệu tĩnh → thống kê → biên dịch bài viết
npm run dev
```

Với key dev (100 request/2 phút), 300 người × 20 trận mất khoảng **1–2 giờ** lần đầu; các lần sau chỉ tải trận mới nên nhanh hơn. Muốn thử nhanh: đặt `MAX_PLAYERS=30`.

## Các lệnh

| Lệnh | Việc làm |
|---|---|
| `npm run crawl` | Lấy bảng xếp hạng (Thách Đấu/Đại Cao Thủ/Cao Thủ) → lịch sử đấu → lưu trận vào `data/matches.ndjson` |
| `npm run static` | Tải tên tiếng Việt, icon, chỉ số tướng, mô tả tộc hệ/trang bị từ CommunityDragon |
| `npm run aggregate` | Tính thống kê → `public/data/*.json` |
| `npm run content` | Biên dịch bài viết Markdown → `public/data/posts.json` |
| `npm run update` | Chạy cả 4 bước trên |

## Số liệu được tính thế nào

- Chỉ tính trận **xếp hạng** (queue 1100), mùa xuất hiện nhiều nhất, **bản vá mới nhất** (`LATEST_PATCH_ONLY`).
- **Vị trí TB / Top 4 / Top 1 / Tỉ lệ chọn** cho tướng, trang bị, tộc hệ, đội hình.
- **Đội hình** = gom các đội theo *tướng chủ lực* (cầm nhiều đồ nhất) + *tộc hệ chính* (mốc cao nhất). Tướng xuất hiện ≥40% được đưa vào đội hình, trang bị lấy từ những món hay cầm nhất. Đội hình có chủ lực ≤3 vàng và thường 3 sao → gắn "Reroll".
- **Tier S/A/B/C/D** xếp theo vị trí TB đã làm mượt (mẫu ít bị kéo về 4.5) — S là 10% tốt nhất, A 20% tiếp, B 30%, C 25%, D còn lại.
- **Lên đồ** của tướng = các bộ 3 trang bị tốt nhất (≥3 lần xuất hiện).

## Viết bài (Cập nhật, Hướng dẫn, Bảng tỷ lệ)

- Bài viết: thêm file `.md` vào `content/posts/` (xem mẫu `mau-ban-cap-nhat.md`). Đường dẫn = tên file, ví dụ `ban-cap-nhat-16-24.md` → `/ban-cap-nhat-16-24/`.
- Trang trong "Bảng Tỷ Lệ": thêm file vào `content/pages/` với `group: Hệ Thống` (hoặc tên nhóm bất kỳ). `group: Thông Tin` hiện ở chân trang.
- Hỗ trợ: tiêu đề `##`, bảng `| a | b |`, danh sách, **đậm**, link, ảnh, trích dẫn `>`.
- Chạy `npm run content` sau khi sửa.

## Chạy lâu dài (không cần bật máy)

GitHub Actions chạy `.github/workflows/update.yml` 6 giờ/lần trên máy chủ GitHub: crawl trận mới → tính thống kê → đẩy lên Cloudflare Workers.

1. **Riot Personal API key** (key dev hết hạn sau 24h): developer.riotgames.com → *Register Product* → *Personal API Key* → chọn Teamfight Tactics, mô tả: web thống kê meta DTCL server VN (đội hình, tướng, trang bị theo trận rank cao, không hiển thị thông tin người chơi), dán link web đang chạy (bấm `4-DAY-LEN-CLOUDFLARE.bat` trước để có link). Chờ Riot duyệt, key mới nằm ở trang sản phẩm.
2. **Cloudflare API token**: dash.cloudflare.com/profile/api-tokens → Create Token → mẫu *Edit Cloudflare Workers*. Ghi lại cả **Account ID**.
3. Bấm `6-DUA-LEN-GITHUB.bat` (repo **Public** thì Actions miễn phí không giới hạn phút; repo Private chỉ có 2.000 phút/tháng — khi đó đổi lịch thành 12 giờ/lần).
4. Repo → Settings → Secrets and variables → Actions → thêm `RIOT_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
5. Tab **Actions** → *Cap nhat so lieu va deploy* → **Run workflow** để chạy lần đầu (khoảng 1–2 giờ).

Key và token chỉ nằm trong GitHub Secrets, không có trong code (`.env`, `.cloudflare-token.json` đã bị `.gitignore` bỏ qua). Sửa code/bài viết xong chỉ cần bấm lại `6-DUA-LEN-GITHUB.bat`, lần chạy kế tiếp sẽ dùng code mới. Khi dùng GitHub Actions thì tắt lịch trên máy: `tools\tat-tu-dong.bat`.

## Cấu trúc

```
lib/          env, Riot client (giới hạn tốc độ, tự thử lại), lưu trận
scripts/      crawl, static, aggregate, content, update, demo-matches
content/      bài viết + trang Markdown
public/       website (index.html, assets/app.js, assets/style.css, data/*.json)
server.js     server chạy thử trên máy
```

## Lưu ý

- Không đưa `RIOT_API_KEY` vào thư mục `public/` hay commit file `.env`.
- Theo chính sách Riot, trang đã có dòng miễn trừ "không được Riot Games xác nhận" ở chân trang; khi xin Personal/Production key cần mô tả dự án và đường dẫn web.
- Nếu CommunityDragon chưa có dữ liệu mùa mới, tên tướng sẽ hiện dạng tiếng Anh từ mã Riot cho tới khi CommunityDragon cập nhật.

Tác giả: Phạm Thành Long (thlong)
