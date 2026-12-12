# MetaCoVN — web thống kê meta Đấu Trường Chân Lý

Web kiểu MetaTFT: **Đội hình · Tướng · Trang bị · Tộc hệ · Bảng tỷ lệ · Bài viết cập nhật**, số liệu tự tính từ trận đấu xếp hạng rank cao lấy qua **Riot API**, tên tiếng Việt + ảnh lấy từ **Data Dragon** của Riot (CommunityDragon dự phòng cho chỉ số tướng, mô tả kỹ năng).

Không cần cài thư viện nào — chỉ cần **Node.js 18+**.

## Bấm file .bat (Windows)

| File | Việc làm |
|---|---|
| `1-XEM-THU-DU-LIEU-MAU.bat` | Tạo số liệu giả lập + mở web thử ở http://localhost:3000 |
| `2-DAT-RIOT-API-KEY.bat` | Dán Riot API key (lưu vào `.env`, key dev hết hạn sau 24h) |
| `3-LAY-SO-LIEU-THAT.bat` | Crawl trận rank cao + tính thống kê thật |
| `4-DAY-LEN-CLOUDFLARE.bat` | Đẩy web lên Cloudflare (dùng phiên đăng nhập wrangler sẵn có trên máy, giống MedKioViet) |
| `5-BAT-TU-DONG-CAP-NHAT-6-GIO.bat` | Tạo lịch Windows: 6 giờ/lần tự lấy số liệu + đẩy lên Cloudflare (tắt: `tools\tat-tu-dong.bat`) |
| `7-CAI-DAT-TRANG-ADMIN.bat` | Cài trang admin trên Cloudflare (tạo kho lưu, đặt mật khẩu). Chạy lại để đổi mật khẩu |
| `CHAY-THU-TREN-MAY.bat` | Mở web trên máy với số liệu hiện có |

Web chạy trên **Cloudflare Workers (Static Assets, gói Free)**, tên `metacovn` → `https://metacovn.<tài-khoản>.workers.dev`. Gắn tên miền riêng trong Dashboard › Workers & Pages › metacovn › Settings › Domains & Routes.

## Chạy thử ngay (dữ liệu giả lập)

```bash
npm run demo     # tạo 1.500 trận giả + tải tên/icon thật của mùa hiện tại
npm run dev      # mở http://localhost:3000
```

Trang sẽ hiện dải đỏ "dữ liệu giả lập" — số liệu chỉ để xem giao diện.

## Lấy số liệu thật

1. Vào https://developer.riotgames.com, đăng nhập, copy **Development API Key** (hết hạn sau 24h). Web công khai chạy lâu dài cần **Production API Key** (xem `XIN-RIOT-API-KEY.md`). Key dev và key Personal không được dùng cho web công khai.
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
| `npm run static` | Tải tên tiếng Việt và ảnh từ Data Dragon của Riot (bản mới nhất, tự nhận), chỉ số tướng và mô tả từ CommunityDragon. Mạng lỗi thì dùng bản đã lưu lần trước |
| `npm run aggregate` | Tính thống kê → `public/data/*.json` |
| `npm run content` | Biên dịch bài viết Markdown → `public/data/posts.json` |
| `npm run update` | Chạy cả 4 bước trên |

## Tính năng riêng

| Tính năng | Ở đâu | Ghi chú |
|---|---|---|
| **Ảnh chia sẻ** | nút "Tạo ảnh chia sẻ" ở trang đội hình, "Ảnh tier list" ở trang chủ / đội hình | 3 khổ: dọc 9:16 (TikTok, Reels), ngang (Facebook, Zalo), vuông. Vẽ ngay trên trình duyệt, có dòng "Không được Riot Games bảo trợ" |
| **Meta VN vs Hàn** | `/so-sanh-server/` | Crawl thêm Cao Thủ+ máy chủ `COMPARE_PLATFORM` (mặc định kr), cần ≥100 trận cùng bản. Key Production mới đủ lượt gọi; với key dev nên giảm `COMPARE_MAX_PLAYERS` |
| **Độ đụng hàng** | trang chi tiết đội hình, tab "Ít đụng hàng", huy hiệu "Đụng hàng x%" | Từ các trận đã qua: bao nhiêu % trận có người khác cùng chủ lực, và vị trí TB khi chơi một mình / bị tranh. Không xem sảnh đang chơi |
| **Góc luyện tập** | `/luyen-tap/` | Đố ghép trang bị, đoán tộc hệ, máy tính xác suất roll (tỉ lệ cửa hàng sửa được ở trang admin). Điểm kỷ lục lưu trong trình duyệt |
| **Ai lên, ai xuống** | `/ai-len-ai-xuong/`, thẻ ở trang chủ | Tự so bản mới với bản trước (cần ≥200 đội ở bản trước). Mỗi bản được lưu một bản tóm tắt trong `data/patch-history/` để so sau khi trận cũ bị xoá |

## Tự nhận mùa và bản cập nhật

- **Mùa**: lấy mùa mới nhất có đủ trận trong dữ liệu (≥20 trận hoặc 5%); chưa có trận thì lấy mùa mới nhất của CommunityDragon. Mọi chữ "Mùa N" trên web, tiêu đề, ảnh chia sẻ đều lấy từ đây nên sang mùa mới không phải sửa code. Ép tay: `SET_NUMBER=` trong `.env`.
- **Bản cập nhật**: Riot ghi bản dạng 16.24. Web tự đánh số theo mùa (19.1, 19.2, ...) và nhớ trong `data/patch-labels.json`. Lệch thì đặt `PATCH_LABEL=19.2` (tên bản mới nhất) trong `.env`.

## Trang admin

Trang `/admin/` để: sửa dải thông báo, ghim / ẩn đội hình, viết và đăng bài viết hoặc trang hướng dẫn (Markdown, có xem trước), sửa tỉ lệ cửa hàng của máy tính roll, xem tình trạng số liệu (mùa, bản, số trận, cập nhật lúc nào, có đang dùng dữ liệu giả lập không).

**Cài trên Cloudflare (một lần, gói Free):**

1. Bấm `4-DAY-LEN-CLOUDFLARE.bat` trước nếu chưa từng đẩy web lên (để chắc đã đăng nhập Cloudflare).
2. Bấm `7-CAI-DAT-TRANG-ADMIN.bat`. File này tự tạo kho lưu Cloudflare KV `ADMIN_KV` (ghi id vào `wrangler.toml`), đẩy web lên, rồi hỏi **mật khẩu admin** (ít nhất 10 ký tự, gõ 2 lần).
3. Mở `https://<địa-chỉ-web>/admin/` và đăng nhập.

Quên hoặc muốn đổi mật khẩu: chạy lại `7-CAI-DAT-TRANG-ADMIN.bat` (mọi phiên đăng nhập cũ bị đăng xuất).

**Bảo mật:** mật khẩu chỉ lưu trên Cloudflare bằng `wrangler secret` (không có trong code, `.env`, hay JS công khai). Đăng nhập tạo cookie HttpOnly ký HMAC, hết hạn sau 12 giờ. Sai mật khẩu 8 lần trong 15 phút thì IP đó bị khoá 15 phút. Mọi lệnh ghi phải cùng nguồn và có header riêng (chống CSRF). Nội dung bài viết được lọc (không chạy được script, link `javascript:`).

**Giới hạn gói Free:** chỉ `/api/*` chạy qua Worker (100.000 lượt/ngày); mọi trang và số liệu vẫn là file tĩnh không giới hạn. Mỗi lượt mở web gọi `/api/live` một lần (trình duyệt và Worker giữ lại 30–60 giây). Nếu Worker hết lượt, web vẫn chạy bình thường, chỉ thiếu thông báo/bài viết từ admin. Sửa ở admin hiện lên web sau 1–2 phút. Bài đăng từ admin được tạo trang SEO + sitemap ở lần cập nhật kế tiếp (cần `SITE_URL`).

**Thử trên máy:** thêm `ADMIN_PASSWORD=mat-khau-thu` vào `.env`, bấm `CHAY-THU-TREN-MAY.bat`, mở http://localhost:3000/admin/ (dữ liệu thử lưu ở `data/admin-store.json`).

Trang admin không sửa được dòng miễn trừ trách nhiệm của Riot ở chân trang, tên web (đổi trong `.env`), hay số liệu thống kê.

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

## Chạy lâu dài trên máy tính (khuyên dùng)

1. Xin **Riot Production API key** theo `XIN-RIOT-API-KEY.md` rồi dán bằng `2-DAT-RIOT-API-KEY.bat`.
2. Bấm `4-DAY-LEN-CLOUDFLARE.bat` một lần để chắc đã đăng nhập Cloudflare.
3. Bấm `5-BAT-TU-DONG-CAP-NHAT-6-GIO.bat`: Windows tự chạy 6 giờ/lần (tự đánh thức máy khi ngủ, bỏ lỡ lúc tắt máy thì chạy bù khi bật lại). Nhật ký ở `tu-dong-log.txt`.

## (Tuỳ chọn) Chạy trên GitHub Actions — không cần bật máy

GitHub Actions chạy `.github/workflows/update.yml` 6 giờ/lần trên máy chủ GitHub: crawl trận mới → tính thống kê → đẩy lên Cloudflare Workers.

1. **Riot Production API key** (key dev hết hạn sau 24h): làm theo `XIN-RIOT-API-KEY.md`. Chờ Riot duyệt, key mới nằm ở trang sản phẩm.
2. **Cloudflare API token**: dash.cloudflare.com/profile/api-tokens → Create Token → mẫu *Edit Cloudflare Workers*. Ghi lại cả **Account ID**.
3. Bấm `6-DUA-LEN-GITHUB.bat` (repo **Public** thì Actions miễn phí không giới hạn phút; repo Private chỉ có 2.000 phút/tháng — khi đó đổi lịch thành 12 giờ/lần).
4. Repo → Settings → Secrets and variables → Actions → thêm `RIOT_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
5. Tab **Actions** → *Cap nhat so lieu va deploy* → **Run workflow** để chạy lần đầu (khoảng 1–2 giờ).

Key và token chỉ nằm trong GitHub Secrets, không có trong code (`.env`, `.cloudflare-token.json` đã bị `.gitignore` bỏ qua). Sửa code/bài viết xong chỉ cần bấm lại `6-DUA-LEN-GITHUB.bat`, lần chạy kế tiếp sẽ dùng code mới. Khi dùng GitHub Actions thì tắt lịch trên máy: `tools\tat-tu-dong.bat`.

## Đổi tên web & SEO

Tên web hiện là **MetaCoVN** (mặc định trong code; file `.env` cũ còn ghi `SITE_NAME=DTCL Stats` cũng tự hiện MetaCoVN). Tiêu đề trang chủ có dạng "MetaCoVN: Meta TFT, đội hình mạnh nhất Mùa N", số mùa tự lấy từ dữ liệu.

Tên web, tiêu đề, mô tả, sitemap đều lấy từ `.env`, không cần sửa code:

1. Mở `.env`, sửa `SITE_NAME=` (tên mới), `SITE_TAGLINE=`, `SITE_URL=` (địa chỉ web thật, ví dụ `https://metacovn.com`), `CONTACT_EMAIL=`.
2. Bấm `4-DAY-LEN-CLOUDFLARE.bat`. Mọi trang tự đổi tiêu đề, có `sitemap.xml`, `robots.txt`, ảnh chia sẻ `assets/og.png`.
3. Gắn tên miền: Cloudflare Dashboard › Workers & Pages › metacovn › Settings › Domains & Routes › Add › Custom domain. (Muốn đổi luôn địa chỉ `*.workers.dev` thì sửa `name =` trong `wrangler.toml`, lần đẩy sau sẽ tạo worker mới, xoá worker cũ trong Dashboard.)
4. Vào Google Search Console, thêm tên miền, gửi `https://<tên-miền>/sitemap.xml`.

Mỗi trang đội hình / tướng / trang bị / tộc hệ được tạo sẵn một file HTML có tiêu đề và mô tả riêng (`scripts/seo.js`, chạy tự động sau `npm run content`), nên Google, Facebook, Zalo đọc được ngay. Khung trang gốc nằm ở `templates/index.html`. Từ khoá chính đặt trong `public/assets/seo-text.js`.

## Cấu trúc

```
lib/          env, Riot client (giới hạn tốc độ, tự thử lại), lưu trận
scripts/      crawl, static, aggregate, content, seo, update, demo-matches
content/      bài viết + trang Markdown
public/       website (assets/app.js, assets/style.css, assets/seo-text.js, data/*.json; index.html do scripts/seo.js tạo)
templates/    khung HTML gốc của mọi trang
server.js     server chạy thử trên máy (giả lập cả API admin)
worker/       Cloudflare Worker: phục vụ public/ + API admin (/api/*)
lib/admin-core.js  logic API admin dùng chung cho Worker và server.js
public/admin/ trang quản trị
```

## Lưu ý

- Không đưa `RIOT_API_KEY` vào thư mục `public/` hay commit file `.env`.
- Chân trang có câu miễn trừ đúng mẫu Riot (tiếng Anh + tiếng Việt), có trang Quyền riêng tư và Điều khoản. Danh sách việc cần làm để Riot cấp key nằm trong `XIN-RIOT-API-KEY.md`.
- Nếu CommunityDragon chưa có dữ liệu mùa mới, tên tướng sẽ hiện dạng tiếng Anh từ mã Riot cho tới khi CommunityDragon cập nhật. Tên và ảnh có trong Data Dragon thì vẫn lấy từ Data Dragon.
- `DDRAGON=items-traits` trong `.env`: giữ ảnh tướng của CommunityDragon (nếu thấy ảnh tướng của Data Dragon bị cắt không đẹp). `DDRAGON=off`: chỉ dùng CommunityDragon.

Tác giả: Phạm Thành Long (thlong)



## Tính năng mới (12/2026)

- **Lõi nâng cấp** (`/augments/`): xếp hạng lõi theo vị trí trung bình, lọc Bạc / Vàng / Kim Cương và lượt chọn 2-1, 3-2, 4-2; trang riêng cho từng lõi. Số liệu lấy từ trường `augments` trong dữ liệu trận của Riot. Lõi gắn với Huyền Thoại bị bỏ vì Riot không cho hiện tỉ lệ thắng của loại này. Trận đã crawl trước bản này chưa lưu lõi, nên số liệu lõi đủ dần theo các trận mới.
- **Lối chơi tự tính**: Reroll / Lên cấp 8 / Lên cấp 9 tính từ cấp cuối trận và số tướng 1–3 vàng lên 3 sao (đều có trong dữ liệu Riot). Trang đội hình có khung Lối Chơi.
- **Xếp vị trí** (trang admin → Xếp vị trí): Riot không có dữ liệu vị trí, nên xếp tay trên bàn cờ 4×7. Trang đội hình hiện bàn cờ khi đã xếp.
- **Copy mã đội hình + Team Builder** (`/team-builder/`): mã dạng `01` + 10 ô + mã mùa, đánh số tướng theo file Team Planner của CommunityDragon (thiếu thì theo tên tướng A→Z). Nên thử dán một mã vào game sau mỗi mùa mới để chắc mã đúng.
- **Tác giả bài viết**: `AUTHOR_NAME` trong `.env` (mặc định Phạm Thành Long), bài Markdown có thể ghi `author:` riêng, bài soạn ở admin có ô Tác giả.
- **Trang chủ mới**: ảnh Linh Thú lấy từ Data Dragon (`tft-tactician`), thẻ bài viết có ảnh bìa (ảnh tự chọn, hoặc ảnh Linh Thú / tướng của Riot), tác giả, ngày, danh mục.


## Trang admin: tài khoản, phân quyền, bảo mật

- **Chủ web**: bấm `7-CAI-DAT-TRANG-ADMIN.bat` → chọn tên đăng nhập + mật khẩu (≥12 ký tự, có chữ và số). Lưu trong Cloudflare secret, không nằm trong máy hay code. Chạy lại file 7 để đổi mật khẩu (chọn 1) hoặc tắt mã 2 lớp khi mất điện thoại (chọn 2).
- **Biên tập viên**: chủ web tạo trong admin › *Biên tập viên*: tên đăng nhập, tên hiển thị (hiện dưới bài hướng dẫn: "Hướng dẫn bởi …"), quyền:
  - *Hướng dẫn đội hình & xếp vị trí* (mặc định)
  - *Bài viết & trang*
  - *Thông báo, ghim/ẩn đội hình, tỉ lệ cửa hàng*
  Chỉ chủ web tạo/sửa/khoá tài khoản và xem *Nhật ký thao tác*.
- **Bảo mật**: mật khẩu biên tập viên băm PBKDF2-SHA256 100.000 vòng; mã xác thực 2 lớp (Google Authenticator); đăng nhập sai 8 lần/IP hoặc 10 lần/tài khoản → khoá 15–30 phút; phiên 8 giờ trong cookie HttpOnly + SameSite=Strict; đổi mật khẩu/khoá tài khoản là đăng xuất ngay; chặn yêu cầu giả mạo (CSRF); trang /admin có CSP chặn script lạ, không cho nhúng iframe, không cache; nhật ký 300 thao tác gần nhất (ai, lúc nào, IP).

## Bản vá giữa kỳ (19.1B, 19.1C…)

Riot ẩn số phiên bản trong dữ liệu trận và không đăng riêng bản vá chữ, nên mỗi lần cập nhật (`3`, `3B`, lịch 6 giờ) web **tự đọc tên và ngày ra mắt** các bản vá chữ từ danh sách bài Cập Nhật trên metatft.gg (chỉ lấy tên bản + ngày), lưu vào `data/ban-va.json`, rồi chia trận theo giờ chơi. Không cần nhập tay.

Nếu muốn sửa giờ cho chính xác hơn, sửa dòng tương ứng trong `data/ban-va.json` và **xoá chữ `"nguon"`** ở dòng đó — dòng không có `"nguon"` được coi là bạn nhập, sẽ được giữ nguyên và không bị ghi đè. Bản chính (19.1, 19.2…) vẫn tự nhận theo Data Dragon.

## Sao lưu dữ liệu (Backblaze B2, miễn phí 10 GB)

- **Nội dung admin** (bài viết, hướng dẫn đội hình, tài khoản biên tập): nằm trên **Cloudflare KV**, Cloudflare tự lưu nhiều bản, không phụ thuộc máy bạn.
- **Dữ liệu trận + lịch sử bản cập nhật** nằm ở `data\` trên máy. Chạy `8-CAI-DAT-SAO-LUU-B2.bat` một lần (nhập tên bucket + key B2) → từ đó mỗi lần cập nhật tự đẩy lên B2:
  - `tran/2026-12-11.ndjson.gz`: trận mỗi ngày, nén (máy chỉ giữ 14 ngày, B2 giữ mãi — khoảng 2 MB/ngày, 10 GB dùng được nhiều năm)
  - `khac/`: lịch sử bản, tên bản, bản vá giữa kỳ, người chơi, dữ liệu tĩnh
- Chỉ tải lên phần thay đổi. Mất mạng/lỗi B2 thì bỏ qua, không làm hỏng lần cập nhật.
- **Khôi phục** (đổi máy, hỏng ổ, lỡ xoá): `node scripts\restore.js` (14 ngày gần nhất) hoặc `node scripts\restore.js --all`, rồi chạy 3B.
- Key B2 nằm trong `.env` (không đưa lên web).


## Đẩy web không cần mở máy (Cloudflare Workers Builds)

Repo này đã nối với Worker `metacovn` trên Cloudflare. Mỗi khi có code mới trên nhánh `main`, Cloudflare tự chạy:

- Build: `bash scripts/cf-build.sh` — lấy trận đã sao lưu trên Backblaze B2, tính lại thống kê, tạo trang.
- Deploy: `npx wrangler deploy`.

Key B2 (`B2_KEY_ID`, `B2_APP_KEY`) nằm trong Cloudflare › Workers & Pages › metacovn › Settings › Build › Variables and secrets.
Muốn chạy lại mà không đổi code: Cloudflare › metacovn › Deployments › Builds › Retry build.
