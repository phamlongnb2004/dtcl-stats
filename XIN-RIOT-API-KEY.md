# Xin Riot API key cho web (kiểm tra ngày 10/12/2026)

Nguồn: [Developer Portal docs](https://developer.riotgames.com/docs/portal), [General Policies](https://developer.riotgames.com/policies/general), [TFT docs](https://developer.riotgames.com/docs/tft), [FAQ](https://developer.riotgames.com/docs/faqs), [API Terms](https://developer.riotgames.com/terms), [Legal Jibber Jabber](https://www.riotgames.com/en/legal).

## 1. Chọn đúng loại key

| Key | Dùng cho | Giới hạn |
|---|---|---|
| Development | thử trên máy, hết hạn sau 24h, **không được** chạy web công khai | thấp |
| Personal | chỉ bản thân hoặc nhóm nhỏ riêng tư, **không được** mở công khai | 20 req/1s, 100 req/2 phút |
| **Production** | web cho mọi người xem → **web này cần loại này** | từ 500 req/10s, 30.000 req/10 phút |

Riot chỉ duyệt Production key khi đã có **web chạy thật, hoàn chỉnh** ("If your website isn't complete, we're unlikely to approve your product").

## 2. Web đã đáp ứng (đã sửa trong code)

- [x] Các tính năng mới (ảnh chia sẻ, VN vs Hàn, độ đụng hàng, góc luyện tập, ai lên ai xuống, trang admin) đã đối chiếu luật ở mục 6 và đã có trong mô tả sản phẩm ở mục 4.
- [x] Câu miễn trừ đúng mẫu Riot ở chân **mọi** trang (tiếng Anh + tiếng Việt), có sẵn trong HTML.
- [x] Trang **Chính Sách Quyền Riêng Tư** (`/chinh-sach-quyen-rieng-tu/`) và **Điều Khoản Sử Dụng** (`/dieu-khoan-su-dung/`), có phần tóm tắt tiếng Anh cho người duyệt của Riot.
- [x] Không hiển thị tên, Riot ID, lịch sử đấu của người chơi; dữ liệu thô chỉ lưu trên máy, tự xoá sau 14 ngày.
- [x] Chỉ thông tin trước trận (thống kê tổng hợp). Không overlay trong trận, không theo dõi đối thủ, không tính MMR/ELO, không bảng xếp hạng thay thế.
- [x] Không dùng logo Riot. Logo riêng.
- [x] Miễn phí, không quảng cáo, không cá cược, không crypto.
- [x] Key nằm trong `.env`, không nằm trong `public/` hay code.
- [x] File xác minh: dán chuỗi Riot đưa vào `RIOT_VERIFICATION=` trong `.env` → web tự có `/riot.txt`.
- [x] **Email liên hệ** phamthanhlong.contact@gmail.com hiện ở chân mọi trang, trang **Liên Hệ** (`/lien-he/`), Quyền riêng tư và Điều khoản (cập nhật 11/12/2026).
- [x] **Nguồn dữ liệu của Riot:** tên và ảnh tướng, tộc hệ, trang bị lấy từ **Data Dragon** (dịch vụ chính thức của Riot), tự lấy bản mới nhất. CommunityDragon chỉ còn là nguồn dự phòng cho chỉ số tướng, mô tả kỹ năng và những gì Data Dragon chưa có.
- [x] **Minh bạch số liệu:** mỗi trang số liệu ghi số trận dùng để tính, hạng và máy chủ, bản cập nhật, giờ cập nhật (giờ Việt Nam) và nguồn Riot Games API. Mỗi đội hình, tướng, trang bị, tộc hệ ghi số trận riêng của nó.

## 3. Việc bạn cần làm (theo thứ tự)

1. Mua tên miền (xem mục 5), sửa `.env`: `SITE_URL`, và `CONTACT_EMAIL=phamthanhlong.contact@gmail.com` (code đã dùng email này khi `.env` để trống, ghi vào cho chắc).
2. Lấy key **Development** (24h) → `2-DAT-RIOT-API-KEY.bat` → `3-LAY-SO-LIEU-THAT.bat` (có thể đặt `MAX_PLAYERS=100` cho nhanh) → `4-DAY-LEN-CLOUDFLARE.bat`. Web lúc này có **số liệu thật**, không còn dải đỏ "dữ liệu giả lập". Riot cần thấy bản chạy thật này.
3. Gắn tên miền riêng trên Cloudflare (Riot xác minh bằng tên miền bạn sở hữu).
4. developer.riotgames.com → **Register Product** → chọn sản phẩm cho cộng đồng lớn (**Production**), game **Teamfight Tactics**, dán mô tả ở mục 4, link web, link Quyền riêng tư và Điều khoản.
5. Riot gửi một chuỗi xác minh → dán vào `RIOT_VERIFICATION=` trong `.env` → `4-DAY-LEN-CLOUDFLARE.bat` → kiểm tra `https://<tên-miền>/riot.txt` hiện đúng chuỗi → bấm xác minh trên trang Riot.
6. Chờ duyệt (xem tin nhắn trong Developer Portal, trả lời ở đó nếu Riot hỏi). Duyệt xong, dán key mới bằng `2-DAT-RIOT-API-KEY.bat`, rồi `5-BAT-TU-DONG-CAP-NHAT-6-GIO.bat`.
7. Sau này thêm tính năng mới phải cập nhật mô tả sản phẩm trên Riot **trước khi đưa lên web** ("Any new features or changes to a product must be audited"). Nếu đơn đã gửi trước bản cập nhật này, vào trang sản phẩm trên Developer Portal, sửa mô tả theo mục 4 (đã có đủ các tính năng mới) và nhắn Riot rằng bạn đã bổ sung.

Lưu ý thêm:
- Riot nói sản phẩm nên lấy dữ liệu từ dịch vụ của Riot. Web đã chuyển sang **Data Dragon** làm nguồn chính cho tên và ảnh; CommunityDragon chỉ dự phòng. Mặc định `DDRAGON=all` lấy cả ảnh tướng từ Data Dragon.
- Đừng tạo nhiều sản phẩm để lách giới hạn tốc độ, một key Production cho một web.

## 4. Mô tả sản phẩm để dán vào đơn

**Tiếng Anh (dán vào form Riot):**

> **Product name:** MetaCoVN
> **URL:** [https://tên-miền] · Privacy Policy: [https://tên-miền/chinh-sach-quyen-rieng-tu/] · Terms: [https://tên-miền/dieu-khoan-su-dung/]
>
> MetaCoVN is a free Vietnamese-language statistics website for Teamfight Tactics players on the Vietnam server (VN2). Every 6 hours it uses TFT-LEAGUE-V1 to list Challenger, Grandmaster and Master players, and TFT-MATCH-V1 to read their recent ranked matches (queue 1100). From these matches it computes aggregated, pre-game statistics for the current patch: average placement, top-4 rate, win rate and play rate for team compositions, champions, items and traits, plus S–D tier lists and the most common item builds. We also publish Vietnamese guides and patch summaries.
>
> Additional pre-game features, all built only from the same aggregated historical data: (1) a "risers and fallers" page comparing the current patch with the previous one; (2) a VN vs KR meta comparison, for which we also read about 100 Master+ players × 10 ranked matches per day from KR (ASIA routing); (3) a "contest rate" per composition: in what share of past matches another player in the same lobby used the same carry, and the average placement with and without that overlap (historical aggregate only, never about a live lobby); (4) a practice corner with item-recipe and trait quizzes and a shop-odds probability calculator, which takes only numbers the user types and gives no in-game advice; (5) shareable images of tier lists and compositions, drawn in the browser, with our non-endorsement notice. A small password-protected admin page lets the site owner edit announcements, posts and pinned compositions; it cannot remove the Riot disclaimer.
>
> We do not display any player names, Riot IDs, match histories or per-player data; PUUIDs are only used internally to fetch matches, raw data stays on our private server and is deleted after 14 days. There is no in-game overlay, no live game tracking, no opponent scouting, no MMR/ELO estimation and no alternative ranking. The site is free, has no paywall and no betting. The Riot disclaimer is shown on every page. Requests are rate-limited in our client (retry on 429, respect Retry-After). Champion, trait and item names and images come from Riot's Data Dragon (latest version, picked automatically); CommunityDragon is only a fallback for champion stats and ability text that Data Dragon does not provide. Every statistics page states the number of matches behind it, the rank tiers and server, the patch and the last update time. Contact: phamthanhlong.contact@gmail.com.
>
> APIs used: TFT-LEAGUE-V1, TFT-MATCH-V1 (TFT-SUMMONER-V1 only as a fallback to resolve PUUIDs). Regions: VN2 / SEA, and KR / ASIA for the comparison page. Estimated volume: about 300 VN2 players × 20 matches plus 100 KR players × 10 matches per day after the first sync.

**Tiếng Việt (để bạn hiểu và dùng cho trang Giới thiệu):**

> MetaCoVN là trang thống kê Đấu Trường Chân Lý miễn phí bằng tiếng Việt cho máy chủ Việt Nam. Cứ 6 giờ, trang lấy danh sách người chơi Thách Đấu, Đại Cao Thủ, Cao Thủ và các trận xếp hạng gần đây của họ qua Riot API, rồi tính thống kê tổng hợp trước trận của bản vá hiện tại: vị trí trung bình, tỉ lệ top 4, top 1, tỉ lệ chọn của đội hình, tướng, trang bị, tộc hệ, kèm tier list S–D và cách lên đồ phổ biến. Trang không hiển thị tên, Riot ID hay lịch sử đấu của người chơi; mã người chơi chỉ dùng nội bộ, dữ liệu thô lưu riêng và xoá sau 14 ngày. Không có overlay trong trận, không theo dõi đối thủ, không tính MMR, không bán dữ liệu, không cá cược.

## 5. Đặt tên để người tìm "meta tft" thấy web

Luật liên quan:
- API Terms: không dùng tên/thương hiệu Riot theo cách khiến người ta nghĩ Riot xác nhận, tài trợ web.
- Legal Jibber Jabber: không đăng ký **tên miền** hay tài khoản mạng xã hội chứa thương hiệu, tên game của Riot; không dùng thương hiệu Riot làm từ khoá quảng cáo/thẻ tìm kiếm. "TFT", "Teamfight Tactics", "Đấu Trường Chân Lý" là thương hiệu Riot. (Nhiều web có key vẫn dùng "TFT" trong tên, nhưng đó là rủi ro, Riot có quyền yêu cầu đổi.)
- **MetaTFT** là tên một web thống kê lớn đang hoạt động. Đặt "Meta TFT VN" hay "MetaTFT" dễ bị coi là nhái, Riot có thể từ chối và MetaTFT có thể khiếu nại.

Cách an toàn mà vẫn lên Google: **tên thương hiệu riêng không chứa tên game**, còn "Meta TFT", "đội hình DTCL" đặt trong tiêu đề, mô tả và nội dung để **mô tả** web là gì.

**Tên đã chọn: MetaCoVN** (tên miền gợi ý metacovn.com, chữ thường). Tên và tên miền không chứa "TFT", "DTCL" hay tên game nào của Riot, không trùng MetaTFT.

Code đã làm sẵn: tiêu đề trang chủ có dạng "MetaCoVN: Meta TFT, đội hình mạnh nhất Mùa N (bản N.x)". Số mùa, số bản lấy từ dữ liệu trận đấu nên sang mùa mới tự đổi, không phải sửa code (ép tay bằng `SET_NUMBER=` trong `.env`). Mỗi trang tướng, đội hình có tiêu đề riêng chứa "DTCL", có sitemap.

Kiểm tra tên miền còn trống trước khi mua, rồi điền `SITE_URL=` trong `.env`.

## 6. Đối chiếu luật Riot cho tính năng mới (10/12/2026)

Nguồn: [TFT Policy](https://support-developer.riotgames.com/hc/en-us/articles/22698732381587), [General Policies](https://developer.riotgames.com/policies/general), [Legal Jibber Jabber](https://www.riotgames.com/en/legal).

| Tính năng | Luật liên quan | Kết luận |
|---|---|---|
| Ảnh chia sẻ | Phải có câu không được Riot xác nhận; không dùng logo Riot | Đạt: ảnh có dòng "Không được Riot Games bảo trợ hay xác nhận", chỉ dùng icon trong game, không logo Riot |
| VN vs Hàn | Chỉ thống kê tổng hợp, không lộ người chơi; tôn trọng giới hạn tốc độ | Đạt: chỉ số tổng hợp theo đội hình/tướng, không tên người chơi; dùng chung bộ giới hạn tốc độ; cần ghi trong đơn (đã có) |
| Độ đụng hàng | Cấm thông tin về sảnh đang chơi, cấm gợi ý theo diễn biến trận | Đạt: số liệu lịch sử, giống tỉ lệ chọn; không đọc trận đang diễn ra; câu chữ không khuyên "thấy ai gom thì đổi" |
| Góc luyện tập | Khuyến khích công cụ giúp người chơi tiến bộ; cấm công cụ ra quyết định trong trận | Đạt: đố vui và máy tính xác suất chỉ dùng số người dùng tự nhập, ghi rõ "không đưa ra lời khuyên cho trận bạn đang chơi" |
| Ai lên, ai xuống | Thống kê trước trận | Đạt: so số liệu tổng hợp giữa hai bản |
| Trang admin | Không được ẩn câu miễn trừ; miễn phí; không bán dữ liệu | Đạt: admin không sửa được chân trang; không có thu phí, quảng cáo hay xuất dữ liệu người chơi |
| Không có | Win rate của Legend / Legend augment, MMR, tra cứu người chơi | Web không có các mục này |
