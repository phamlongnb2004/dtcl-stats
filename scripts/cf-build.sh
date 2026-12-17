#!/usr/bin/env bash
# Lệnh build cho Cloudflare Workers Builds (Cloudflare tự chạy mỗi khi có code mới trên GitHub, không cần mở máy).
# Cài trong Cloudflare › Workers & Pages › metacovn › Settings › Build:
#   Build command : bash scripts/cf-build.sh
#   Deploy command: npx wrangler deploy
#   Biến bí mật   : B2_KEY_ID, B2_APP_KEY, RIOT_API_KEY (Build › Variables and secrets)
# Có RIOT_API_KEY thì mỗi lần build tự lấy thêm trận (quét cuốn chiếu ~300 người/lần, tối đa CRAWL_MINUTES phút) rồi sao lưu B2.
# Key hết hạn hoặc trống → bỏ qua bước lấy trận, vẫn build bằng dữ liệu trên B2.
# Lấy trận đã sao lưu trên Backblaze B2 → dữ liệu tĩnh → thống kê → nội dung. Không bao giờ đẩy dữ liệu giả lập.
set -euo pipefail
export PLATFORM=vn2 REGION=sea TIERS=CHALLENGER,GRANDMASTER,MASTER
export COMPARE_PLATFORM=kr COMPARE_REGION=asia LATEST_PATCH_ONLY=true
export LOCALE=vi_vn CDRAGON_CHANNEL=latest DDRAGON=all
export SITE_NAME="MetaCoVN" SITE_TAGLINE="Meta TFT & Đội Hình DTCL" SITE_URL="https://metacovn.com"
export CONTACT_EMAIL="phamthanhlong.contact@gmail.com" AUTHOR_NAME="Phạm Thành Long"
export RIOT_VERIFICATION="d7c5eef7-cd58-4a5e-9a9d-4f1f244602fb"
export B2_BUCKET="${B2_BUCKET:-metacovn-saoluu}"
if [ -z "${B2_KEY_ID:-}" ] || [ -z "${B2_APP_KEY:-}" ]; then
  echo "Thiếu B2_KEY_ID / B2_APP_KEY trong Cloudflare › Settings › Build › Variables and secrets" >&2; exit 1
fi
node scripts/restore.js || { echo 'Tải bản sao lưu lỗi, thử lại sau 15 giây…'; sleep 15; node scripts/restore.js; }
# Key Riot: ưu tiên key dán trong trang admin (Tự động cập nhật), không có thì dùng biến RIOT_API_KEY của build
KV_KEY="$(node scripts/cf-kv.js riot-key 2>/tmp/kv.err || true)"
if [ -n "$KV_KEY" ]; then export RIOT_API_KEY="$KV_KEY"; echo "Dùng key Riot dán trong trang admin"; else echo "Không lấy key từ admin: $(cat /tmp/kv.err 2>/dev/null)"; fi
unset KV_KEY
if [ -n "${RIOT_API_KEY:-}" ]; then
  export MAX_PLAYERS="${MAX_PLAYERS:-900}" MATCHES_PER_PLAYER="${MATCHES_PER_PLAYER:-20}" COMPARE_MAX_PLAYERS="${COMPARE_MAX_PLAYERS:-100}" COMPARE_MATCHES_PER_PLAYER="${COMPARE_MATCHES_PER_PLAYER:-10}"
  export CRAWL_MINUTES="${CRAWL_MINUTES:-11}" CRAWL_SLICE="${CRAWL_SLICE:-300}"
  echo "=== Lấy trận mới (tối đa ${CRAWL_MINUTES} phút, ${CRAWL_SLICE} người/lần) ==="
  node scripts/crawl.js || echo "! Lấy trận lỗi (key Riot hết hạn?) → dùng trận đã có"
  node scripts/backup.js || true   # lưu trận ngay, lỡ bước sau lỗi cũng không mất
  # báo kết quả lấy trận cho trang admin
  [ -f data/crawl-last.json ] && node scripts/cf-kv.js put auto:crawl data/crawl-last.json || true
  [ -f data/crawl-last.json ] && node scripts/cf-kv.js push auto:crawl-log data/crawl-last.json || true
else
  echo "Chưa có RIOT_API_KEY → bỏ qua bước lấy trận, dùng trận trên B2"
fi
# Nhật ký bảo trì máy chủ VN2 do Worker ghi 15 phút/lần → biết chính xác giờ lên bản mới (lib/release-detect.js)
node scripts/cf-kv.js get riot:status-log data/riot-status-log.json || echo "Chưa có nhật ký bảo trì của Riot (Worker sẽ ghi dần)"
node scripts/static.js
node scripts/aggregate.js
node scripts/content.js
# Ảnh cho lệnh bot Discord (/doihinh, /tuong, /trangbi, /banva) vẽ sẵn thành file tĩnh public/dc/… (scripts/discord-images.js).
# Thư viện vẽ cài riêng vào .cache, không thêm vào package.json. Lỗi ở đây không chặn build: bot vẫn trả lời bằng chữ.
node scripts/cf-kv.js get site data/site-kv.json || true
npm install --prefix .cache/dcimg --no-save --no-audit --no-fund --loglevel=error @napi-rs/canvas@1.2.1 @fontsource/be-vietnam-pro@5 || true
DC_RENDER_DIR=.cache/dcimg DC_SITE_FILE=data/site-kv.json node scripts/discord-images.js || echo "Không vẽ được ảnh Discord → bot dùng chữ"
# Sao lưu lần cuối: giờ ra mắt các bản (ban-va.json), tên bản (patch-labels.json), lịch sử bản (patch-history/)
# chỉ được ghi ở static.js/aggregate.js nên phải lưu sau hai bước đó, không thì lần build sau lại mất. File không đổi thì bỏ qua.
node scripts/backup.js || true
node -e "const m=require('./public/data/meta.json'); if(m.demo||!(m.matches>500)){console.error('Số liệu bất thường ('+m.matches+' trận) → dừng, không đẩy');process.exit(1)} console.log('Sẵn sàng đẩy: bản '+m.patchLabel+', '+m.matches+' trận')"
