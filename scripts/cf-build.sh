#!/usr/bin/env bash
# Lệnh build cho Cloudflare Workers Builds (Cloudflare tự chạy mỗi khi có code mới trên GitHub, không cần mở máy).
# Cài trong Cloudflare › Workers & Pages › metacovn › Settings › Build:
#   Build command : bash scripts/cf-build.sh
#   Deploy command: npx wrangler deploy
#   Biến bí mật   : B2_KEY_ID, B2_APP_KEY (Build › Variables and secrets)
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
node scripts/restore.js
node scripts/static.js
node scripts/aggregate.js
node scripts/content.js
node -e "const m=require('./public/data/meta.json'); if(m.demo||!(m.matches>500)){console.error('Số liệu bất thường ('+m.matches+' trận) → dừng, không đẩy');process.exit(1)} console.log('Sẵn sàng đẩy: bản '+m.patchLabel+', '+m.matches+' trận')"
