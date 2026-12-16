// Tự nhận GIỜ ra mắt từng bản (19.2, 19.1C…) trên máy chủ VN2, để không phải nhập tay data/ban-va-tay.json.
// Bài Cập Nhật chỉ cho biết NGÀY. Giờ lấy theo thứ tự tin cậy:
//   1. riot-status : Riot báo bảo trì máy chủ VN2 xong lúc nào (Worker hỏi trang trạng thái của Riot 15 phút/lần, lưu KV riot:status-log)
//   2. khoang-nghi : trong dữ liệu trận có một khoảng không ai đánh dài bất thường trong ngày ra mắt (máy chủ bảo trì)
//      noi-dung    : trang bị / tướng / mốc tộc hệ chỉ có ở bản mới bắt đầu xuất hiện (hoặc thứ bị bỏ biến mất) từ một giờ nhất định
//   3. chu         : bài viết có ghi buổi ("tối ngày 8/12") → giờ ước lượng
//      doan        : chỉ biết ngày → mặc định 8h sáng (VN2 thường cập nhật buổi sáng), ghi rõ là đoán
// Giờ nhập tay (data/ban-va-tay.json) vẫn luôn thắng. Kết quả ghi data/ban-va-gio.json (sao lưu B2).
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './env.js';

export const DETECT_FILE = path.join(paths.data, 'ban-va-gio.json');
export const STATUS_FILE = path.join(paths.data, 'riot-status-log.json');
const MIN = 60e3, H = 3600e3, DAY = 24 * H;
export const RANK = { 'nhap-tay': 9, 'riot-status': 4, 'khoang-nghi': 3, 'noi-dung': 3, 'chu': 1, 'doan': 0 };
export const SOURCE_TEXT = {
  'nhap-tay': 'Nhập tay',
  'riot-status': 'Riot báo bảo trì xong',
  'khoang-nghi': 'Khoảng nghỉ bảo trì trong dữ liệu trận',
  'noi-dung': 'Nội dung trận đổi (trang bị/tướng/tộc hệ mới)',
  'chu': 'Theo buổi ghi trong bài cập nhật (ước lượng)',
  'doan': 'Đoán: chỉ biết ngày, lấy 8h sáng',
};
const DEFAULT_HOUR = 8;
const GAME_MIN = 25 * MIN; // trận đầu tiên của bản mới kết thúc sớm nhất ~25 phút sau khi máy chủ mở lại

export const vnDay = t => { const d = new Date(t + 7 * H); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * H; };
export const vnIso = t => {
  const d = new Date(t + 7 * H), p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00+07:00`;
};
const round5 = t => Math.round(t / (5 * MIN)) * 5 * MIN;
// Giờ bắt đầu trận: có độ dài trận (gl, giây) thì trừ ra; trận cũ chỉ có giờ kết thúc (t)
const startOf = m => (m.t || 0) - (m.gl ? m.gl * 1000 : 0);

// Khoảng trống dài nhất giữa hai trận liên tiếp trong [from, to]; times đã sắp xếp tăng dần
function largestGap(times, from, to) {
  let lo = 0, hi = times.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < from) lo = mid + 1; else hi = mid; }
  let best = null, n = 0, prev = null;
  for (let i = lo; i < times.length && times[i] <= to; i++) {
    n++;
    if (prev != null && (!best || times[i] - prev > best.len)) best = { start: prev, end: times[i], len: times[i] - prev };
    prev = times[i];
  }
  return { n, ...(best || { start: null, end: null, len: 0 }) };
}

// Máy chủ bảo trì để lên bản → không ai đánh vài giờ. So với khoảng trống dài nhất cùng khung giờ 5 ngày trước để loại đêm vắng bình thường.
export function findGap(times, from, to) {
  const g = largestGap(times, from, to);
  if (g.n < 20 || !g.start) return { ok: false, ...g };
  const before = times.filter(t => t >= from && t <= g.start).length, after = times.filter(t => t >= g.end && t <= to).length;
  const base = [];
  for (let k = 1; k <= 5; k++) { const b = largestGap(times, from - k * DAY, to - k * DAY); if (b.n >= 20) base.push(b.len); }
  const baseMax = base.length ? Math.max(...base) : 0;
  const ok = g.len >= 90 * MIN && before >= 5 && after >= 5 && (base.length ? g.len >= 1.5 * baseMax : g.len >= 3 * H);
  return { ok, start: g.start, end: g.end, len: g.len, baseMax, baseDays: base.length, before, after };
}

// Dấu hiệu nội dung của một trận: tướng, giá tướng, trang bị, số mốc tộc hệ, số tướng → mốc kích hoạt
function features(m) {
  const s = new Set();
  for (const p of m.p || []) {
    for (const u of p.u || []) {
      s.add('u:' + u[0]);
      if (u[3] != null) s.add('c:' + u[0] + '=' + u[3]);
      for (const it of u[2] || []) s.add('i:' + it);
    }
    for (const tr of p.tr || []) { s.add('t:' + tr[0] + '#' + tr[4]); s.add('b:' + tr[0] + ':' + tr[1] + '=' + tr[3]); }
  }
  return s;
}

// Thứ chỉ có ở bản mới (từ giờ X mới xuất hiện, dù trước đó lẽ ra phải gặp ≥10 lần) hoặc bị bỏ (sau giờ Y không còn).
export function contentShift(ms, from, to) {
  const W = ms.filter(m => m.t >= from && m.t <= to).sort((a, b) => a.t - b.t);
  const n = W.length;
  if (n < 150) return null;
  const occ = new Map();
  W.forEach((m, i) => { for (const f of features(m)) { const o = occ.get(f); if (o) { o[1] = i; o[2]++; } else occ.set(f, [i, i, 1]); } });
  const news = [], gones = [];
  for (const [f, [a, b, c]] of occ) {
    if (c < 12) continue;
    const expBefore = c / (n - a) * a;           // lẽ ra phải gặp bao nhiêu lần trước lần đầu
    if (a >= 40 && expBefore >= 10) news.push({ f, t: startOf(W[a]), exp: Math.round(expBefore) });
    const expAfter = c / (b + 1) * (n - 1 - b);  // lẽ ra phải gặp bao nhiêu lần sau lần cuối
    if (n - 1 - b >= 40 && expAfter >= 10) gones.push({ f, t: startOf(W[b]), exp: Math.round(expAfter) });
  }
  if (!news.length && !gones.length) return null;
  const all = [...news, ...gones].map(x => x.t).sort((a, b) => a - b);
  const med = all[all.length >> 1];
  const N = news.filter(x => Math.abs(x.t - med) <= 4 * H), G = gones.filter(x => Math.abs(x.t - med) <= 4 * H);
  if (N.length + G.length < 2) return null;     // một dấu hiệu lẻ có thể chỉ là ngẫu nhiên
  const hi = N.length ? Math.min(...N.map(x => x.t)) : null, lo = G.length ? Math.max(...G.map(x => x.t)) : null;
  if (hi != null && lo != null && lo >= hi) return null;
  const ex = [...N.sort((a, b) => b.exp - a.exp).slice(0, 4).map(x => '+' + x.f), ...G.sort((a, b) => b.exp - a.exp).slice(0, 4).map(x => '-' + x.f)];
  return { lo, hi, news: N.length, gones: G.length, examples: ex };
}

// Nhật ký trạng thái máy chủ (Worker ghi): [{ id, kind, title, seen: { scheduled, in_progress, complete }, gone }]
export function statusRelease(log, from, to) {
  const hits = [];
  for (const r of Array.isArray(log) ? log : []) {
    if (r.kind !== 'maintenance') continue;
    const end = r.seen?.complete || r.gone;
    if (!end || end < from || end > to) continue;
    hits.push({ id: r.id, title: r.title, start: r.seen?.in_progress || null, end });
  }
  return hits.sort((a, b) => a.end - b.end)[0] || null;
}

// Chọn giờ ra mắt cho một dòng tự lấy (có "nguon") trong ban-va.json
export function detectOne(row, { times, setMatches, statusLog, startShare = 0 }) {
  const t0 = Date.parse(row.tu);
  const day = vnDay(t0);
  const hourGiven = new Date(t0 + 7 * H).getUTCHours() !== 0 || new Date(t0 + 7 * H).getUTCMinutes() !== 0;
  const from = day - 6 * H, to = day + 30 * H;
  const shift = startShare >= 0.5 ? 0 : GAME_MIN; // trận cũ chỉ có giờ kết thúc → lùi lại ~25 phút
  const out = { ban: row.ban, ngay: vnIso(day).slice(0, 10) };
  const st = statusLog ? statusRelease(statusLog, from, to) : null;
  const gap = findGap(times, from, to);
  const cs = contentShift(setMatches, from - 12 * H, to + 12 * H);
  out.chi_tiet = {
    status: st && { id: st.id, title: st.title, bat_dau: st.start && vnIso(st.start), xong: vnIso(st.end) },
    khoang_nghi: gap.start ? { tu: vnIso(gap.start), den: vnIso(gap.end), phut: Math.round(gap.len / MIN), dai_nhat_5_ngay_truoc: Math.round((gap.baseMax || 0) / MIN), dat: gap.ok } : null,
    noi_dung: cs && { sau_tran_cu_cuoi: cs.lo && vnIso(cs.lo), tran_moi_dau: cs.hi && vnIso(cs.hi), moi: cs.news, bo: cs.gones, vi_du: cs.examples },
  };
  const gapCut = gap.ok ? Math.max(gap.start + MIN, gap.end - shift) : null;
  const csCut = cs ? (cs.hi != null ? Math.max(cs.hi - shift, (cs.lo ?? -Infinity) + MIN) : cs.lo + MIN) : null;
  const fits = (c, lo, hi) => c != null && (lo == null || c > lo - 30 * MIN) && (hi == null || c <= hi + 30 * MIN);
  if (st) { out.t = st.end; out.nguon = 'riot-status'; }
  else if (gapCut != null && cs && !fits(gapCut, cs.lo, cs.hi)) { out.t = csCut; out.nguon = 'noi-dung'; out.ghi_chu = 'khoảng nghỉ không khớp nội dung, theo nội dung'; }
  else if (gapCut != null) { out.t = gapCut; out.nguon = 'khoang-nghi'; if (cs) out.ghi_chu = 'nội dung trận cũng khớp'; }
  else if (csCut != null) { out.t = csCut; out.nguon = 'noi-dung'; }
  else if (hourGiven) { out.t = t0; out.nguon = 'chu'; }
  else { out.t = day + DEFAULT_HOUR * H; out.nguon = 'doan'; }
  if (out.nguon !== 'riot-status') out.t = round5(out.t);
  out.tu = vnIso(out.t);
  return out;
}

// Chạy cho mọi dòng tự lấy của mùa đang xem và các mùa có trận; giữ kết quả cũ nếu lần này kém tin cậy hơn (dữ liệu cũ đã bị dọn)
export function detectReleases(banVa, matches, { platform = 'vn2', log = console.log } = {}) {
  let statusLog = null;
  try { statusLog = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8')); } catch { statusLog = null; }
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(DETECT_FILE, 'utf8')); } catch { saved = {}; }
  const main = matches.filter(m => !m.id || String(m.id).toLowerCase().startsWith(platform.toLowerCase() + '_'));
  const times = main.map(startOf).filter(Boolean).sort((a, b) => a - b);
  const startShare = main.length ? main.filter(m => m.gl).length / main.length : 0;
  const first = times[0] || 0, last = times[times.length - 1] || 0;
  const result = {}, lines = [];
  for (const [set, rows] of Object.entries(banVa || {})) {
    const setMatches = main.filter(m => String(m.set) === String(set));
    for (const row of rows || []) {
      if (!row?.ban || !Number.isFinite(Date.parse(row.tu))) continue;
      // Dòng nhập tay: vẫn tự nhận để so (ghi "chi_de_so": true), nhưng giờ nhập tay mới là giờ dùng
      const manual = !row.nguon;
      const day = vnDay(Date.parse(row.tu));
      const prev = saved?.[set]?.[row.ban];
      // ngày ra mắt nằm ngoài dữ liệu trận đang có → giữ kết quả cũ (nếu có)
      if (day + 30 * H < first || day - 6 * H > last + 6 * H) { if (prev) (result[set] ||= {})[row.ban] = prev; continue; }
      const d = detectOne(row, { times, setMatches, statusLog, startShare });
      const keep = prev && prev.ngay === d.ngay && (RANK[prev.nguon] ?? 0) > (RANK[d.nguon] ?? 0);
      const r = keep ? prev : { ...d, at: Date.now() };
      if (manual) r.chi_de_so = true; else delete r.chi_de_so;
      (result[set] ||= {})[row.ban] = r;
      lines.push(`${row.ban} → ${r.tu.slice(0, 16).replace('T', ' ')} (${SOURCE_TEXT[r.nguon] || r.nguon}${manual ? `; đang dùng giờ nhập tay ${String(row.tu).slice(11, 16)}` : ''})`);
    }
  }
  fs.writeFileSync(DETECT_FILE, JSON.stringify(result, null, 2));
  if (lines.length) log('Giờ ra mắt tự nhận: ' + lines.join('; '));
  return result;
}

export function readDetected() {
  try { return JSON.parse(fs.readFileSync(DETECT_FILE, 'utf8')); } catch { return {}; }
}
