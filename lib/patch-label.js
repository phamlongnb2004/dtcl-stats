// Đặt tên bản cập nhật theo cách người chơi gọi ("19.1", "19.2"...) thay vì số phiên bản trong dữ liệu Riot ("16.24").
// Lưu ở data/patch-labels.json: { "19": { "16.24": "19.1", "17.1": "19.2" } }.
// Bản mới xuất hiện trong mùa → tự tăng số. Có thể sửa tay trong file, hoặc ép tên bản mới nhất bằng PATCH_LABEL trong .env.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './env.js';
import { cmpPatch } from './util.js';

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
export function loadHotfixes(set) {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(HOTFIX_FILE, 'utf8')); } catch { return []; }
  return (all[set] || []).map(h => ({ ban: String(h.ban || '').trim().toUpperCase(), t: Date.parse(h.tu) }))
    .filter(h => /^\d+\.\d+[A-Z]$/.test(h.ban) && Number.isFinite(h.t)).sort((a, b) => a.t - b.t);
}
// Gắn hậu tố bản vá cho trận: "16.24" + nhãn "19.1" + trận sau mốc 19.1C → "16.24c"
export function withHotfix(base, label, time, hotfixes) {
  let suf = '';
  for (const h of hotfixes) if (label && h.ban.slice(0, -1) === label && time >= h.t) suf = h.ban.slice(-1).toLowerCase();
  return base + suf;
}
