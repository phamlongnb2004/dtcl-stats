// Khôi phục dữ liệu từ Backblaze B2 về máy (khi đổi máy, hỏng ổ, lỡ xoá data/).
// Gộp trận đấu trên B2 với trận đang có trên máy (không trùng, không mất trận nào), rồi tải lại các file khác.
// Mặc định lấy trận 14 ngày gần nhất; muốn lấy hết: node scripts/restore.js --all
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { paths, ROOT } from '../lib/env.js';
import { b2Config, b2Login, b2List, b2Download } from '../lib/b2.js';

const cfg = b2Config();
if (!cfg) { console.log('Chưa cài B2 — chạy 8-CAI-DAT-SAO-LUU-B2.bat trước.'); process.exit(1); }
const all = process.argv.includes('--all');

const s = await b2Login(cfg);
const list = await b2List(s);
fs.mkdirSync(paths.data, { recursive: true });

// 1) Trận đấu
const cut = new Date(Date.now() - 14 * 864e5 + 7 * 3600e3).toISOString().slice(0, 10);
const days = list.filter(f => /^tran\/\d{4}-\d{2}-\d{2}\.ndjson\.gz$/.test(f.name) && (all || f.name.slice(5, 15) >= cut));
const seen = new Set(), lines = [];
const add = l => { if (!l.trim()) return; let id; try { id = JSON.parse(l).id; } catch { return; } if (id && !seen.has(id)) { seen.add(id); lines.push(l); } };
if (fs.existsSync(paths.matches)) for (const l of fs.readFileSync(paths.matches, 'utf8').split('\n')) add(l);
const before = lines.length;
for (const f of days) for (const l of zlib.gunzipSync(await b2Download(s, f.name)).toString('utf8').split('\n')) add(l);
lines.sort((a, b) => (JSON.parse(a).t || 0) - (JSON.parse(b).t || 0));
fs.writeFileSync(paths.matches, lines.join('\n') + '\n');
console.log(`Trận đấu: ${days.length} ngày trên B2 → thêm ${lines.length - before} trận, tổng ${lines.length} trận.`);

// 2) File khác — chỉ ghi khi trên máy chưa có (không đè dữ liệu mới hơn)
let n = 0;
for (const f of list) {
  let dest;
  if (f.name.startsWith('khac/')) dest = path.join(paths.data, f.name.slice(5));
  else if (f.name.startsWith('bai-viet/')) dest = path.join(ROOT, 'content', f.name.slice(9));
  else continue;
  if (fs.existsSync(dest)) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, await b2Download(s, f.name));
  n++;
}
console.log(`File khác: khôi phục ${n} file còn thiếu. Xong — chạy 3B-TINH-THONG-KE-TU-TRAN-DA-LUU.bat để tính lại.`);
