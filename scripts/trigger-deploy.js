// Báo Cloudflare build lại web (Deploy Hook) sau khi đã sao lưu trận lên B2 — thay cho việc bấm "Retry build".
// Tạo link ở Cloudflare › Workers & Pages › metacovn › Settings › Build › Deploy Hooks, dán vào .env: CF_DEPLOY_HOOK=https://...
import { config } from '../lib/env.js';

if (!config.deployHook) {
  console.log('Chưa có CF_DEPLOY_HOOK trong .env → vào Cloudflare bấm Retry build để cập nhật web.');
  process.exit(0);
}
try {
  const r = await fetch(config.deployHook, { method: 'POST', signal: AbortSignal.timeout(20000) });
  if (r.ok) console.log('Đã báo Cloudflare build lại web (khoảng 3–5 phút sau web có số liệu mới).');
  else console.warn(`! Cloudflare trả lỗi ${r.status} — kiểm tra lại CF_DEPLOY_HOOK hoặc vào Cloudflare bấm Retry build.`);
} catch (e) {
  console.warn(`! Không gọi được Cloudflare (${e.message}) — vào Cloudflare bấm Retry build.`);
}
