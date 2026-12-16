// Đặt tên bản cập nhật theo cách người chơi gọi ("19.1", "19.2"...) thay vì số phiên bản trong dữ liệu Riot ("16.24").
// Lưu ở data/patch-labels.json: { "19": { "16.24": "19.1", "17.1": "19.2" } }.
// Bản mới xuất hiện trong mùa → tự tăng số. Có thể sửa tay trong file, hoặc ép tên bản mới nhất bằng PATCH_LABEL trong .env.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './env.js';
import { cmpPatch } from './util.js';
import { readDetected } from './release-detect.js';

const FILE = path.join(paths.data, 'patch-labels.json');

export function patchLabels(set, versions, { persist = true, force = '' } = {}) {
  let all = {};
  if (persist) { try { all = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { all = {}; } }
  const map = (all[set] ||= {});
  const sorted = [...versions].filter(v => v && v !== 'unknown').sort(cmpPatch);
  const latest = sorted[sorted.length - 1];
  if (force && latest) map[latest] = force;
  const num = l => { const m = String(l).match(/^\d+\.(\d+)$/); return m ? +m[1] : 0; };
  for (const v of sorted) {
    if (map[v]) continue;
    // bản cũ hơn bản đã biết thì đếm lùi, còn lại tăng tiếp
    const known = Object.keys(map).sort(cmpPatch);
    const after = known.find(k => cmpPatch(k, v) > 0);
    if (after && !known.some(k => cmpPatch(k, v) < 0)) map[v] = `${set}.${Math.max(1, num(map[after]) - 1)}`;
    else map[v] = `${set}.${Math.max(0, ...Object.values(map).map(num)) + 1}`;
  }
  if (persist) fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
  return Object.fromEntries(sorted.map(v => [v, map[v]]));
}

// Bản vá giữa kỳ (19.1B, 19.1C…): Riot giấu số phiên bản trong dữ liệu trận nên chia theo giờ ra mắt.
// Danh sách ở data/ban-va.json: { "19": [ { "ban": "19.1B", "tu": "2026-12-03T00:00:00+07:00" } ] }
const HOTFIX_FILE = path.join(paths.data, 'ban-va.json');
// Giờ ra mắt nhập tay, lưu trong Git (data/ban-va-tay.json): luôn thắng giờ tự lấy. Cùng dạng { "19": [ { "ban", "tu" } ] }
export const MANUAL_FILE = path.join(paths.data, 'ban-va-tay.json');
export function readBanVa({ detected = true, manual = true } = {}) {
  let all = {}, man = {};
  try { all = JSON.parse(fs.readFileSync(HOTFIX_FILE, 'utf8')); } catch { all = {}; }
  if (manual) { try { man = JSON.parse(fs.readFileSync(MANUAL_FILE, 'utf8')); } catch { man = {}; } }
  // Giờ tự nhận (lib/release-detect.js: Riot báo bảo trì / khoảng nghỉ / nội dung trận) thay giờ đọc từ bài viết
  const det = detected ? readDetected() : {};
  for (const [set, list] of Object.entries(all)) {
    if (!Array.isArray(list)) continue;
    for (const h of list) {
      const d = h?.nguon && !det?.[set]?.[String(h.ban || '').trim().toUpperCase()]?.chi_de_so && det?.[set]?.[String(h.ban || '').trim().toUpperCase()];
      if (d && Number.isFinite(Date.parse(d.tu))) { h.tu_bai = h.tu; h.tu = d.tu; h.gio_nguon = d.nguon; }
    }
  }
  for (const [set, list] of Object.entries(man)) {
    if (!Array.isArray(list)) continue;
    const arr = (all[set] ||= []);
    for (const h of list) {
      const ban = String(h.ban || '').trim().toUpperCase();
      if (!ban || !Number.isFinite(Date.parse(h.tu))) continue;
      const i = arr.findIndex(x => String(x.ban || '').trim().toUpperCase() === ban);
      const row = { ban, tu: h.tu, gio_nguon: 'nhap-tay' };
      if (i >= 0) arr[i] = row; else arr.push(row);
    }
  }
  return all;
}
export function loadHotfixes(set) {
  const all = readBanVa();
  return (all[set] || []).map(h => ({ ban: String(h.ban || '').trim().toUpperCase(), t: Date.parse(h.tu) }))
    .filter(h => /^\d+\.\d+[A-Z]$/.test(h.ban) && Number.isFinite(h.t)).sort((a, b) => a.t - b.t);
}
// Gắn hậu tố bản vá cho trận: "16.24" + nhãn "19.1" + trận sau mốc 19.1C → "16.24c"
export function withHotfix(base, label, time, hotfixes) {
  let suf = '';
  for (const h of hotfixes) if (label && h.ban.slice(0, -1) === label && time >= h.t) suf = h.ban.slice(-1).toLowerCase();
  return base + suf;
}

// Bản lớn (19.1, 19.2…): Riot cũng giấu số phiên bản, còn Data Dragon báo bản mới chậm (có khi trễ cả ngày),
// nên "bản lúc tải trận" (dv) hay sai: trận 19.2 tải sớm bị ghi 19.1C, trận 19.1C tải muộn bị ghi 19.2.
// Có giờ ra mắt trong data/ban-va.json ({ "ban": "19.2", "tu": "…" }) thì chia trận theo giờ đánh, giống bản vá chữ.
export function loadMainPatches(set) {
  const all = readBanVa();
  return (all[set] || []).map(h => ({ ban: String(h.ban || '').trim(), t: Date.parse(h.tu) }))
    .filter(h => h.ban.startsWith(`${set}.`) && /^\d+\.\d+$/.test(h.ban) && Number.isFinite(h.t)).sort((a, b) => a.t - b.t);
}

const lnum = l => { const m = String(l || '').match(/^\d+\.(\d+)$/); return m ? +m[1] : 0; };
const bump = (v, n) => { const m = String(v).match(/^(\d+)\.(\d+)$/); return m ? `${m[1]}.${+m[2] + n}` : null; };

// Chọn bản cho từng trận.
//  oldLabel: tên bản đoán kiểu cũ (theo dv), mains: loadMainPatches(), keys: { "16.24": "19.1", … } (patch-labels.json của mùa)
// Trả về { label, key }: key là số phiên bản dùng làm mã bản (tên file lịch sử…). Data Dragon chưa có bản mới thì
// tạm đặt mã = bản trước + 1 (fixProvisionalHistory đổi tên file lịch sử khi biết mã thật).
export function makeTimedPatch(set, mains, keys) {
  const labelKey = {};
  for (const [v, l] of Object.entries(keys || {})) if (/^\d+\.\d+$/.test(v) && (!labelKey[l] || cmpPatch(v, labelKey[l]) > 0)) labelKey[l] = v;
  const provisional = label => {
    const n = lnum(label);
    const below = Object.entries(labelKey).filter(([l]) => lnum(l) < n).sort((a, b) => lnum(b[0]) - lnum(a[0]))[0];
    return below ? bump(below[1], n - lnum(below[0])) : null;
  };
  const keyOf = label => labelKey[label] || provisional(label);
  const labelOf = (time, oldLabel) => {
    if (!mains.length || !time) return oldLabel || null;
    let L = null;
    for (const r of mains) if (time >= r.t) L = r.ban;
    if (L) return L;
    // Trước mốc sớm nhất đã biết: giữ cách cũ nhưng không được bằng/vượt bản của mốc đó
    const first = mains[0].ban, n = lnum(first);
    if (oldLabel && lnum(oldLabel) && lnum(oldLabel) < n) return oldLabel;
    return n > 1 ? `${set}.${n - 1}` : first;
  };
  return { labelOf, keyOf, provisional, labelKey };
}

// Lần trước 19.2 chưa có trên Data Dragon nên file lịch sử mang mã tạm (vd 16.25); giờ đã biết mã thật (vd 17.1) → đổi tên.
export function fixProvisionalHistory(dir, set, mains, keys) {
  if (!fs.existsSync(dir)) return [];
  const { labelKey } = makeTimedPatch(set, [], keys);
  const moved = [];
  for (const { ban } of mains) {
    const real = labelKey[ban];
    if (!real) continue;
    const others = Object.fromEntries(Object.entries(keys).filter(([v]) => v !== real));
    const guess = makeTimedPatch(set, [], others).provisional(ban);
    if (!guess || guess === real || keys[guess]) continue;
    const re = new RegExp(`^${set}-${guess.replace('.', '\\.')}([a-z]?)\\.json$`);
    for (const f of fs.readdirSync(dir)) {
      const m = f.match(re);
      if (!m) continue;
      const from = path.join(dir, f), to = path.join(dir, `${set}-${real}${m[1]}.json`);
      const boards = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')).boards || 0; } catch { return -1; } };
      if (!fs.existsSync(to) || boards(from) > boards(to)) fs.copyFileSync(from, to);
      fs.unlinkSync(from);
      moved.push(`${f} → ${path.basename(to)}`);
    }
  }
  return moved;
}
