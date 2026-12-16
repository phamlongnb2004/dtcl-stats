// Tự lấy tên + giờ ra mắt các bản cập nhật, cả bản lớn (19.1, 19.2…) lẫn bản vá giữa kỳ (19.1B, 19.1C…), để chia trận đúng bản.
// Riot giấu số phiên bản trong dữ liệu trận và Data Dragon báo bản mới chậm, nên đọc danh sách bài "Cập Nhật"
// trên metatft.gg (chỉ lấy tên bản và ngày ra mắt, không lấy nội dung bài).
// Kết quả ghi vào data/ban-va.json. Dòng bạn tự thêm (không có "nguon") luôn được giữ nguyên và được ưu tiên.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './env.js';
import { readBanVa } from './patch-label.js';

const FILE = path.join(paths.data, 'ban-va.json');
const LIST_URL = 'https://metatft.gg/cap-nhat/';
const SOURCE = 'metatft.gg';
const UA = { 'user-agent': 'Mozilla/5.0 (MetaCoVN patch sync)', 'accept-language': 'vi' };

async function get(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(timer); }
}

const strip = html => String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

// Danh sách bài: [{ ban: "19.1B", url }]
export function parseList(html, base = LIST_URL) {
  const out = new Map();
  for (const m of String(html).matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = strip(m[2]);
    const t = text.match(/(?:Cập Nhật|Bản)[^0-9]{0,30}(\d{1,2})\.(\d{1,2})(?:\s?([A-Za-z]))?(?![\p{L}\p{N}]|\.\d)/iu);
    if (!t) continue;
    const ban = `${t[1]}.${t[2]}${(t[3] || '').toUpperCase()}`;
    if (!out.has(ban)) out.set(ban, new URL(m[1], base).href);
  }
  return [...out].map(([ban, url]) => ({ ban, url }));
}

// Giờ ra mắt (giờ Việt Nam) đọc từ câu kiểu "ra mắt vào ngày 3/12/2026" hoặc "ra mắt tối ngày 8/12"
export function parseRelease(html, ban, now = new Date()) {
  const text = strip(html);
  const esc = ban.replace('.', '\\.') + '(?![\\w])';
  const re = new RegExp(`${esc}[^.!?]{0,80}?(?:ra mắt|phát hành|cập nhật|áp dụng)[^.!?0-9]{0,30}?(sáng|trưa|chiều|tối|đêm)?\\s*(?:ngày\\s*)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}))?`, 'i');
  let m = text.match(re);
  if (!m) {
    const re2 = /(?:ra mắt|phát hành)[^.!?0-9]{0,30}?(sáng|trưa|chiều|tối|đêm)?\s*(?:ngày\s*)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i;
    m = text.match(re2);
  }
  let d, mo, y, hour;
  if (m) {
    d = +m[2]; mo = +m[3]; y = m[4] ? +m[4] : now.getFullYear();
    if (!m[4] && mo > now.getMonth() + 2) y -= 1; // bài tháng 12 đọc vào tháng 1
    hour = { 'sáng': 6, 'trưa': 11, 'chiều': 14, 'tối': 18, 'đêm': 21 }[String(m[1] || '').toLowerCase()] ?? 0;
  } else {
    // Không có câu ngày ra mắt: dùng ngày đăng bài
    const p = String(html).match(/article:published_time"\s+content="([^"]+)"/i) || String(html).match(/"datePublished"\s*:\s*"([^"]+)"/i);
    if (!p) return null;
    const t = new Date(p[1]);
    if (isNaN(t)) return null;
    const vn = new Date(t.getTime() + 7 * 3600e3);
    d = vn.getUTCDate(); mo = vn.getUTCMonth() + 1; y = vn.getUTCFullYear(); hour = 0;
  }
  if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12)) return null;
  const pad = n => String(n).padStart(2, '0');
  return `${y}-${pad(mo)}-${pad(d)}T${pad(hour)}:00:00+07:00`;
}

export async function syncHotfixes({ log = console.log } = {}) {
  // Đọc kèm giờ nhập tay (data/ban-va-tay.json) → các dòng đó không có "nguon" nên không bị ghi đè
  // Chỉ đọc file tự lấy (không gộp giờ nhập tay / giờ tự nhận vào), để không ghi lẫn chúng vào ban-va.json
  let all = readBanVa({ detected: false, manual: false });
  let list;
  try { list = parseList(await get(LIST_URL)); }
  catch (e) { log(`! Không đọc được danh sách bản vá (${e.message}), giữ data/ban-va.json như cũ.`); return all; }
  const added = [];
  const maxSet = Math.max(0, ...list.map(h => +h.ban.split('.')[0]));
  for (const { ban, url } of list) {
    const set = ban.split('.')[0];
    if (+set < maxSet - 1) continue; // mùa cũ: không cần
    const arr = (all[set] ||= []);
    const cur = arr.find(h => String(h.ban).toUpperCase() === ban);
    if (cur && !cur.nguon) continue;              // bạn đã tự nhập → giữ nguyên
    if (cur && cur.tu && Date.parse(cur.tu) < Date.now() - 2 * 86400e3) continue; // đã ra mắt từ lâu, khỏi đọc lại
    let tu = null;
    try { tu = parseRelease(await get(url), ban); } catch { /* thử lại lần sau */ }
    if (!tu) continue;
    if (cur) { if (cur.tu !== tu) { cur.tu = tu; added.push(ban + ' (sửa giờ)'); } }
    else { arr.push({ ban, tu, nguon: SOURCE }); added.push(ban); }
  }
  for (const k of Object.keys(all)) all[k].sort((a, b) => Date.parse(a.tu) - Date.parse(b.tu));
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
  const names = Object.values(all).flat().map(h => h.ban).join(', ');
  log(added.length ? `Bản vá giữa kỳ: thêm ${added.join(', ')} → đang có ${names}` : `Bản vá giữa kỳ: ${names || 'chưa có'}`);
  return all;
}
