// Đọc / ghi KV của web trong lúc build trên Cloudflare Workers Builds.
// Dùng token build Cloudflare tự cấp (có quyền Workers KV Storage). Không in giá trị bí mật ra log.
//   node scripts/cf-kv.js riot-key        → in key Riot nếu còn hạn (để cf-build.sh dùng), không thì in rỗng
//   node scripts/cf-kv.js get <key> <file> → tải giá trị KV về file
//   node scripts/cf-kv.js put <key> <file> → ghi nội dung file vào KV
//   node scripts/cf-kv.js push <key> <file> → thêm nội dung file (JSON) vào danh sách trong KV, giữ 40 bản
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
} else if (cmd === 'get' && key && file) {
  // tải một khoá KV về file (vd nhật ký bảo trì của Riot cho bước tự nhận giờ ra bản)
  const r = await fetch(url(key), { headers: H });
  if (r.status === 404) { console.error('KV chưa có ' + key); process.exit(3); }
  if (!r.ok) { console.error(`đọc KV lỗi ${r.status}`); process.exit(3); }
  fs.writeFileSync(file, await r.text());
} else if (cmd === 'put' && key && file) {
  const r = await fetch(url(key), { method: 'PUT', headers: H, body: fs.readFileSync(file) });
  if (!r.ok) { console.error(`ghi KV lỗi ${r.status}`); process.exit(3); }
} else if (cmd === 'push' && key && file) {
  // thêm một bản ghi vào danh sách (giữ 40 bản mới nhất), dùng cho biểu đồ lấy trận ở trang admin
  let list = [];
  const g = await fetch(url(key), { headers: H });
  if (g.ok) { try { list = JSON.parse(await g.text()); } catch { list = []; } }
  if (!Array.isArray(list)) list = [];
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  list = [...list.filter(x => x?.at !== rec.at), rec].slice(-40);
  const r = await fetch(url(key), { method: 'PUT', headers: H, body: JSON.stringify(list) });
  if (!r.ok) { console.error(`ghi KV lỗi ${r.status}`); process.exit(3); }
} else {
  console.error('cách dùng: cf-kv.js riot-key | get <key> <file> | put <key> <file> | push <key> <file>'); process.exit(1);
}
