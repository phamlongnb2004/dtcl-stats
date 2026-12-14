// Đọc / ghi KV của web trong lúc build trên Cloudflare Workers Builds.
// Dùng token build Cloudflare tự cấp (có quyền Workers KV Storage). Không in giá trị bí mật ra log.
//   node scripts/cf-kv.js riot-key        → in key Riot nếu còn hạn (để cf-build.sh dùng), không thì in rỗng
//   node scripts/cf-kv.js put <key> <file> → ghi nội dung file vào KV
import fs from 'node:fs';

const [, , cmd, key, file] = process.argv;
const token = process.env.CLOUDFLARE_API_TOKEN;
const acc = process.env.CLOUDFLARE_ACCOUNT_ID || 'e778e660be18b286d454f419c3b9d803';
const ns = (fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').match(/binding\s*=\s*"ADMIN_KV"\s*\n\s*id\s*=\s*"([0-9a-f]{32})"/) || [])[1];
if (!token || !ns) { console.error(!token ? 'không có CLOUDFLARE_API_TOKEN trong lúc build' : 'không tìm thấy KV ADMIN_KV trong wrangler.toml'); process.exit(2); }
const url = k => `https://api.cloudflare.com/client/v4/accounts/${acc}/storage/kv/namespaces/${ns}/values/${encodeURIComponent(k)}`;
const H = { Authorization: `Bearer ${token}` };

if (cmd === 'riot-key') {
  const r = await fetch(url('auto:riot'), { headers: H });
  if (r.status === 404) { console.error('chưa dán key Riot trong trang admin'); process.exit(3); }
  if (!r.ok) { console.error(`KV trả lỗi ${r.status} (token build có thể thiếu quyền Workers KV)`); process.exit(3); }
  let o = null; try { o = JSON.parse(await r.text()); } catch { /* bỏ qua */ }
  if (!o?.key) { console.error('dữ liệu key trong KV không đọc được'); process.exit(3); }
  if (Date.now() - (o.savedAt || 0) > 24 * 3600e3) { console.error('key Riot trong admin đã quá 24 giờ'); process.exit(4); }
  process.stdout.write(o.key);
} else if (cmd === 'put' && key && file) {
  const r = await fetch(url(key), { method: 'PUT', headers: H, body: fs.readFileSync(file) });
  if (!r.ok) { console.error(`ghi KV lỗi ${r.status}`); process.exit(3); }
} else {
  console.error('cách dùng: cf-kv.js riot-key | put <key> <file>'); process.exit(1);
}
