// Sao lưu dữ liệu trên máy lên Backblaze B2 (chạy sau mỗi lần cập nhật).
//  - Trận đấu: chia theo ngày, mỗi ngày 1 file nén  tran/2026-12-11.ndjson.gz  (máy chỉ giữ 14 ngày, B2 giữ mãi)
//  - Lịch sử bản cập nhật, tên bản, bản vá giữa kỳ, danh sách người chơi, dữ liệu tĩnh: thư mục khac/
// Chỉ tải lên file đã thay đổi (so SHA1), nên chạy nhiều lần cũng nhẹ.
// Chưa cài B2 (.env thiếu B2_KEY_ID...) thì bỏ qua, không báo lỗi.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { paths, ROOT } from '../lib/env.js';
import { b2Config, b2Login, b2Upload, b2List, b2Download } from '../lib/b2.js';

const cfg = b2Config();
if (!cfg) { console.log('Sao lưu B2: chưa cài (chạy 8-CAI-DAT-SAO-LUU-B2.bat). Bỏ qua.'); process.exit(0); }

const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const vnDay = t => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);

async function main() {
  const s = await b2Login(cfg);
  const have = new Map((await b2List(s)).map(f => [f.name, f.sha1]));
  const files = [];

  // 1) Trận đấu theo ngày (giờ Việt Nam)
  if (fs.existsSync(paths.matches)) {
    const byDay = new Map();
    for (const line of fs.readFileSync(paths.matches, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let t = 0; try { t = JSON.parse(line).t || 0; } catch { continue; }
      const d = vnDay(t);
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(line);
    }
    for (const [d, lines] of byDay) {
      lines.sort();
      const name = `tran/${d}.ndjson.gz`;
      // Ngày cũ đã lưu mà trên máy giờ ít trận hơn (do máy đã xoá bớt) thì giữ bản trên B2
      const raw = Buffer.from(lines.join('\n') + '\n');
      files.push({ name, raw, gz: true, key: `${name}#${lines.length}`, count: lines.length });
    }
  }

  // 2) Các file nhỏ khác
  const extra = ['patch-history', 'patch-labels.json', 'ban-va.json', 'ban-va-gio.json', 'riot-status-log.json', 'players.json', 'riot-ids.json', 'crawl-cursor.json', 'admin-posts.json', 'static.json'];
  for (const x of extra) {
    const p = path.join(paths.data, x);
    if (!fs.existsSync(p)) continue;
    const list = fs.statSync(p).isDirectory() ? fs.readdirSync(p).map(f => path.join(x, f)) : [x];
    for (const rel of list) files.push({ name: 'khac/' + rel.replace(/\\/g, '/'), raw: fs.readFileSync(path.join(paths.data, rel)) });
  }
  // Bài viết tự soạn (content/*.md) nếu có
  const contentDir = path.join(ROOT, 'content');
  if (fs.existsSync(contentDir)) {
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(contentDir)) files.push({ name: 'bai-viet/' + path.relative(contentDir, f).replace(/\\/g, '/'), raw: fs.readFileSync(f) });
  }

  // Ghi chú số trận mỗi ngày đã lưu, để không ghi đè ngày cũ bằng bản ít trận hơn
  const idxName = 'tran/_so-tran.json';
  let idx = {};
  if (have.has(idxName)) { try { idx = JSON.parse((await b2Download(s, idxName)).toString()); } catch { idx = {}; } }

  let up = 0, bytes = 0, skip = 0;
  for (const f of files) {
    // Ngày đã có trên B2 mà số trận khác → gộp bản trên B2 với bản này (máy nhà và Cloudflare cùng lấy trận không làm mất trận của nhau)
    if (f.count != null && have.has(f.name) && idx[f.name] !== f.count) {
      try {
        const mine = new Set(f.raw.toString('utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l).id; } catch { return null; } }));
        const extra = zlib.gunzipSync(await b2Download(s, f.name)).toString('utf8').split('\n').filter(l => { if (!l.trim()) return false; try { return !mine.has(JSON.parse(l).id); } catch { return false; } });
        if (extra.length) { const lines = [...f.raw.toString('utf8').split('\n').filter(Boolean), ...extra].sort(); f.raw = Buffer.from(lines.join('\n') + '\n'); f.count = lines.length; }
      } catch (e) { console.warn(`! Không gộp được ${f.name}: ${e.message}`); }
    }
    if (f.count != null && (idx[f.name] || 0) > f.count) { skip++; continue; }
    const body = f.gz ? zlib.gzipSync(f.raw, { level: 9 }) : f.raw;
    // gzip có thể khác byte dù nội dung giống nhau → so theo số trận cho file trận
    if (f.count != null ? idx[f.name] === f.count && have.has(f.name) : have.get(f.name) === sha1(body)) { skip++; continue; }
    await b2Upload(s, f.name, body, f.gz ? 'application/gzip' : 'application/octet-stream');
    if (f.count != null) idx[f.name] = f.count;
    up++; bytes += body.length;
  }
  if (up) await b2Upload(s, idxName, Buffer.from(JSON.stringify(idx, null, 1)), 'application/json');
  console.log(`Sao lưu B2 (${cfg.bucket}): tải lên ${up} file (${(bytes / 1048576).toFixed(1)} MB), ${skip} file không đổi.`);
}

main().catch(e => { console.warn('! Sao lưu B2 lỗi: ' + e.message + ' (dữ liệu trên máy không bị ảnh hưởng)'); process.exit(0); });
