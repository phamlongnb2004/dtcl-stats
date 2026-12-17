// Đăng ký lệnh gạch chéo của bot Discord ngay từ máy tính (không bắt buộc).
// Bình thường không cần chạy: lịch 15 phút của Worker tự đăng ký khi đã đặt secret DISCORD_APPLICATION_ID + DISCORD_BOT_TOKEN.
// Dùng khi muốn lệnh hiện ngay: thêm 2 dòng DISCORD_APPLICATION_ID=... và DISCORD_BOT_TOKEN=... vào file .env (không lên Git)
// rồi chạy: node scripts/discord-commands.mjs
import '../lib/env.js';
import { COMMANDS } from '../lib/discord.js';

const app = String(process.env.DISCORD_APPLICATION_ID || '').trim();
const token = String(process.env.DISCORD_BOT_TOKEN || '').trim();
if (!/^\d{15,22}$/.test(app) || !token) {
  console.error('Thiếu DISCORD_APPLICATION_ID hoặc DISCORD_BOT_TOKEN trong file .env');
  process.exit(1);
}
const r = await fetch(`https://discord.com/api/v10/applications/${app}/commands`, {
  method: 'PUT', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(COMMANDS),
});
if (!r.ok) {
  console.error(`Discord trả lỗi ${r.status}: ${(await r.text()).slice(0, 300)}`);
  process.exit(1);
}
const list = await r.json();
console.log(`Đã đăng ký ${list.length} lệnh: ${list.map(c => '/' + c.name).join(', ')}`);
console.log('Lệnh có thể mất vài phút mới hiện trong Discord. Nếu chưa thấy, thoát Discord rồi mở lại.');
