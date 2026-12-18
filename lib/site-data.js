// Số liệu người xem + hộp thư góp ý. Lưu trong SQLite:
//  - trên Cloudflare: Durable Object "SiteData" (SQLite, có sẵn trong gói Free, không cần cài thêm)
//  - khi chạy thử trên máy: file data/site-data.sqlite (node:sqlite)
// Không dùng cookie, không lưu IP: mỗi người xem chỉ là một mã băm (IP + trình duyệt + ngày + khoá bí mật), đổi mới mỗi ngày,
// nên không lần ra được ai là ai và không theo dõi được qua nhiều ngày.
const DAY = 86400000, VN = 7 * 3600000; // giờ Việt Nam (UTC+7), không có giờ mùa hè
export const vnDay = ts => new Date(ts + VN).toISOString().slice(0, 10);
const clip = (v, n) => (v == null ? '' : String(v)).slice(0, n);

export class SiteData {
  // q(sql, ...params) → mảng dòng (object)
  constructor(q) { this.q = q; this.ready = false; }
  init() {
    if (this.ready) return;
    for (const s of [
      `CREATE TABLE IF NOT EXISTS pv (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, vh TEXT, path TEXT, src TEXT, ref TEXT, country TEXT, city TEXT,
        dev TEXT, br TEXT, os TEXT, sw INTEGER, lang TEXT, ret INTEGER, ent INTEGER, dur INTEGER)`,
      'CREATE INDEX IF NOT EXISTS pv_ts ON pv(ts)',
      `CREATE TABLE IF NOT EXISTS fb (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, name TEXT, email TEXT, kind TEXT, page TEXT, msg TEXT,
        img TEXT, status TEXT NOT NULL DEFAULT 'moi', note TEXT NOT NULL DEFAULT '', replies TEXT NOT NULL DEFAULT '[]', ih TEXT, dev TEXT, country TEXT, city TEXT, upd INTEGER)`,
      'CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)',
      // cửa sổ thông báo: nid = mã thông báo, ev = show | go | x | later | out | never
      'CREATE TABLE IF NOT EXISTS ntev (ts INTEGER NOT NULL, nid TEXT NOT NULL, ev TEXT NOT NULL, vh TEXT)',
      'CREATE INDEX IF NOT EXISTS ntev_nid ON ntev(nid, ev)',
      // nút mời vào Discord trên web: spot = band (khung trang chủ) | head (nút đầu trang), ev = view (thấy) | go (bấm)
      'CREATE TABLE IF NOT EXISTS dcev (ts INTEGER NOT NULL, spot TEXT NOT NULL, ev TEXT NOT NULL, vh TEXT)',
      'CREATE INDEX IF NOT EXISTS dcev_ts ON dcev(ts)',
      'CREATE INDEX IF NOT EXISTS ntev_ts ON ntev(ts)',
    ]) this.q(s);
    this.ready = true;
  }

  // ---------- giới hạn số lần (chống spam): true = còn được phép
  rate(key, max, sec) {
    this.init();
    const now = Date.now(), r = this.q('SELECT n, until FROM rl WHERE k = ?', key)[0];
    if (r && r.until > now) {
      if (r.n >= max) return false;
      this.q('UPDATE rl SET n = n + 1 WHERE k = ?', key); return true;
    }
    this.q('INSERT OR REPLACE INTO rl (k, n, until) VALUES (?, 1, ?)', key, now + sec * 1000);
    if (Math.random() < 0.02) this.q('DELETE FROM rl WHERE until < ?', now);
    return true;
  }
  // mã dùng một lần (câu hỏi kiểm tra người thật)
  once(key, sec) { this.init(); const now = Date.now(); if (this.q('SELECT 1 AS x FROM rl WHERE k = ? AND until > ?', key, now).length) return false; this.q('INSERT OR REPLACE INTO rl (k, n, until) VALUES (?, 1, ?)', key, now + sec * 1000); return true; }

  // ---------- lượt xem
  hit(h) {
    this.init();
    this.q(`INSERT OR IGNORE INTO pv (id, ts, vh, path, src, ref, country, city, dev, br, os, sw, lang, ret, ent, dur) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)`,
      h.id, h.ts, h.vh, h.path, h.src, h.ref, h.country, h.city, h.dev, h.br, h.os, h.sw | 0, h.lang, h.ret ? 1 : 0, h.ent ? 1 : 0);
    // dọn số liệu cũ hơn 13 tháng (thỉnh thoảng)
    if (Math.random() < 0.002) this.q('DELETE FROM pv WHERE ts < ?', Date.now() - 400 * DAY);
    return true;
  }
  leave(id, dur, vh) {
    this.init();
    this.q('UPDATE pv SET dur = ? WHERE id = ? AND vh = ? AND dur < ?', Math.max(1, Math.min(1800, Math.round(dur))), id, vh, Math.max(1, Math.min(1800, Math.round(dur))));
    return true;
  }
  // ---------- cửa sổ thông báo: người xem bấm gì
  ntEvent(e) {
    this.init();
    this.q('INSERT INTO ntev (ts, nid, ev, vh) VALUES (?,?,?,?)', Date.now(), e.nid, e.ev, e.vh);
    if (Math.random() < 0.002) this.q('DELETE FROM ntev WHERE ts < ?', Date.now() - 400 * DAY);
    return true;
  }
  ntStats(ids) {
    this.init();
    const out = {};
    for (const r of this.q('SELECT nid, ev, COUNT(*) AS n, COUNT(DISTINCT vh) AS u, MAX(ts) AS last FROM ntev GROUP BY nid, ev')) {
      if (ids && !ids.includes(r.nid)) continue;
      const o = out[r.nid] ||= { last: 0 };
      o[r.ev] = r.n; if (r.ev === 'show') o.people = r.u; o.last = Math.max(o.last, r.last);
    }
    return out;
  }
  // cam kết ủng hộ: số người khác nhau đã bấm nút chính kể từ lúc bật
  ntGoCount(nid, since) {
    this.init();
    return this.q("SELECT COUNT(DISTINCT vh) AS n FROM ntev WHERE nid = ? AND ev = 'go' AND ts >= ?", String(nid), +since || 0)[0]?.n || 0;
  }
  // ---------- lượt bấm tham gia Discord (khung trang chủ, nút đầu trang)
  dcEvent(e) {
    this.init();
    this.q('INSERT INTO dcev (ts, spot, ev, vh) VALUES (?,?,?,?)', Date.now(), e.spot, e.ev, e.vh);
    if (Math.random() < 0.002) this.q('DELETE FROM dcev WHERE ts < ?', Date.now() - 400 * DAY);
    return true;
  }
  // Gộp số liệu 3 chỗ mời vào Discord trong khoảng thời gian: cửa sổ thông báo (nids = mã các cửa sổ Discord), khung trang chủ, nút đầu trang.
  // Chỉ là lượt bấm nút trên web, không biết người đó có vào server thật hay không.
  dcStats({ from, to, unit, nids = [] }) {
    this.init();
    const step = unit === 'hour' ? 3600000 : DAY, start = unit === 'hour' ? from : Date.parse(vnDay(from) + 'T00:00:00Z') - VN;
    const nb = Math.max(1, Math.ceil((to - start) / step));
    const series = Array.from({ length: nb }, (_, i) => ({ t: start + i * step, pop: 0, band: 0, head: 0 }));
    const spot = () => ({ seen: 0, seenU: new Set(), go: 0, goU: new Set() });
    const S = { pop: spot(), band: spot(), head: spot() }, popEv = { x: 0, later: 0, out: 0, never: 0 }, allGo = new Set();
    const put = (k, ev, ts, vh) => {
      const o = S[k];
      if (ev === 'go') { o.go++; o.goU.add(vh); allGo.add(vh); const b = series[Math.floor((ts - start) / step)]; if (b) b[k]++; }
      else { o.seen++; o.seenU.add(vh); }
    };
    for (const r of this.q('SELECT ts, spot, ev, vh FROM dcev WHERE ts >= ? AND ts < ? LIMIT 300000', from, to)) if (S[r.spot]) put(r.spot, r.ev, r.ts, r.vh);
    const ids = nids.filter(x => /^[a-f0-9]{12}$/.test(x)).slice(0, 30);
    if (ids.length) {
      for (const r of this.q(`SELECT ts, ev, vh FROM ntev WHERE ts >= ? AND ts < ? AND nid IN (${ids.map(() => '?').join(',')}) LIMIT 300000`, from, to, ...ids)) {
        if (r.ev === 'show') put('pop', 'view', r.ts, r.vh); else if (r.ev === 'go') put('pop', 'go', r.ts, r.vh); else if (r.ev in popEv) popEv[r.ev]++;
      }
    }
    const out = k => ({ seen: S[k].seen, people: S[k].seenU.size, go: S[k].go, goPeople: S[k].goU.size });
    return { from, to, unit, pop: { ...out('pop'), ...popEv }, band: out('band'), head: out('head'), clickers: allGo.size, series, hasPop: ids.length > 0 };
  }
  live() { this.init(); return this.q('SELECT COUNT(DISTINCT vh) AS n FROM pv WHERE ts > ?', Date.now() - 5 * 60000)[0]?.n || 0; }

  // Tổng hợp cho trang Thống kê. Chỉ đọc mỗi dòng một lần rồi gộp ở đây (đỡ tốn lượt đọc của gói Free).
  stats({ from, to, unit }) {
    this.init();
    const rows = this.q('SELECT ts, vh, path, src, ref, country, city, dev, br, os, sw, lang, ret, ent, dur FROM pv WHERE ts >= ? AND ts < ? ORDER BY ts LIMIT 500000', from, to);
    const span = to - from;
    const prev = this.q('SELECT COUNT(*) AS v, COUNT(DISTINCT vh) AS u FROM pv WHERE ts >= ? AND ts < ?', from - span, from)[0] || { v: 0, u: 0 };
    const cnt = () => new Map();
    const T = { page: cnt(), entry: cnt(), src: cnt(), ref: cnt(), country: cnt(), city: cnt(), dev: cnt(), br: cnt(), os: cnt(), scr: cnt(), lang: cnt() };
    const vis = { page: new Map(), src: new Map(), country: new Map(), dev: new Map() };
    const add = (m, k, n = 1) => { if (k) m.set(k, (m.get(k) || 0) + n); };
    const addV = (m, k, vh) => { if (!k) return; let s = m.get(k); if (!s) m.set(k, s = new Set()); s.add(vh); };
    const step = unit === 'hour' ? 3600000 : DAY, start = unit === 'hour' ? from : Date.parse(vnDay(from) + 'T00:00:00Z') - VN;
    const nb = Math.max(1, Math.ceil((to - start) / step));
    const series = Array.from({ length: nb }, (_, i) => ({ t: start + i * step, v: 0, u: new Set() }));
    const hours = Array(24).fill(0), wdays = Array(7).fill(0);
    const people = new Set(), newV = new Set(), retV = new Set();
    let durSum = 0, durN = 0;
    const byV = new Map(); // phiên: theo người xem, cách nhau > 30 phút là phiên mới
    for (const r of rows) {
      const b = series[Math.floor((r.ts - start) / step)]; if (b) { b.v++; b.u.add(r.vh); }
      const vt = new Date(r.ts + VN); hours[vt.getUTCHours()]++; wdays[vt.getUTCDay()]++;
      const vkey = r.vh; people.add(vkey); // mỗi người tính một lần trong cả khoảng thời gian
      add(T.page, r.path); addV(vis.page, r.path, vkey);
      add(T.dev, r.dev); addV(vis.dev, r.dev, vkey); add(T.br, r.br); add(T.os, r.os); add(T.lang, r.lang);
      add(T.country, r.country); addV(vis.country, r.country, vkey); if (r.city) add(T.city, `${r.city}|${r.country || ''}`);
      const w = r.sw | 0; add(T.scr, !w ? '' : w < 360 ? '< 360px' : w < 400 ? '360–399px' : w < 480 ? '400–479px' : w < 768 ? '480–767px' : w < 1024 ? '768–1023px (tablet)' : w < 1440 ? '1024–1439px' : '≥ 1440px');
      if (r.dur > 0) { durSum += Math.min(r.dur, 1800); durN++; }
      let s = byV.get(vkey);
      if (!s || r.ts - s.last > 30 * 60000) {
        s = { last: r.ts, first: r.ts, n: 0 }; byV.set(vkey, s);
        (byV.sessions ||= []).push(s);
        add(T.entry, r.path); add(T.src, r.src || 'Trực tiếp'); addV(vis.src, r.src || 'Trực tiếp', vkey); if (r.ref) add(T.ref, r.ref);
        (r.ret ? retV : newV).add(vkey);
      }
      s.n++; s.last = r.ts + (r.dur > 0 ? r.dur * 1000 : 0);
    }
    const sessions = byV.sessions || [];
    const bounces = sessions.filter(s => s.n === 1).length;
    const sesDur = sessions.filter(s => s.n > 1 || s.last > s.first);
    const top = (m, n = 50, v = null) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, c]) => (v ? [k, c, v.get(k)?.size || 0] : [k, c]));
    return {
      from, to, unit, live: this.live(),
      total: { views: rows.length, visitors: people.size, sessions: sessions.length, bounce: sessions.length ? bounces / sessions.length : 0,
        avgDur: durN ? durSum / durN : 0, sesDur: sesDur.length ? sesDur.reduce((a, s) => a + (s.last - s.first) / 1000, 0) / sesDur.length : 0,
        newV: [...newV].filter(x => !retV.has(x)).length, retV: retV.size, prevViews: prev.v, prevVisitors: prev.u, capped: rows.length >= 500000 },
      series: series.map(b => ({ t: b.t, v: b.v, u: b.u.size })), hours, wdays,
      pages: top(T.page, 100, vis.page), entry: top(T.entry, 30), src: top(T.src, 30, vis.src), ref: top(T.ref, 30), country: top(T.country, 40, vis.country),
      city: top(T.city, 40), dev: top(T.dev, 5, vis.dev), br: top(T.br, 15), os: top(T.os, 15), scr: top(T.scr, 10), lang: top(T.lang, 15),
    };
  }

  // Lịch sử mới xem: từng lượt, mới nhất trước. vh = mã người xem ẩn danh (không có IP).
  recent({ before = 0, vh = '', limit = 50 } = {}) {
    this.init();
    const lim = Math.max(1, Math.min(100, limit | 0)), cond = [], args = [];
    if (before > 0) { cond.push('ts < ?'); args.push(before); }
    if (vh) { cond.push('vh = ?'); args.push(clip(vh, 32)); }
    const rows = this.q(`SELECT ts, vh, path, src, ref, country, city, dev, br, os, sw, ret, ent, dur FROM pv ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY ts DESC LIMIT ?`, ...args, lim + 1);
    const items = rows.slice(0, lim);
    // số lượt và lần đầu thấy của từng người trong trang này
    const ids = [...new Set(items.map(r => r.vh))];
    const per = ids.length ? this.q(`SELECT vh, COUNT(*) AS n, MIN(ts) AS first FROM pv WHERE vh IN (${ids.map(() => '?').join(',')}) GROUP BY vh`, ...ids) : [];
    return { items, more: rows.length > lim, viewers: Object.fromEntries(per.map(r => [r.vh, { n: r.n, first: r.first }])) };
  }

  // ---------- góp ý / báo cáo
  fbAdd(f) {
    this.init();
    const r = this.q(`INSERT INTO fb (ts, name, email, kind, page, msg, img, ih, dev, country, city, upd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      Date.now(), f.name, f.email, f.kind, f.page, f.msg, f.img || null, f.ih, f.dev, f.country, f.city, Date.now());
    return r[0]?.id;
  }
  fbList({ status = '' } = {}) {
    this.init();
    const where = status && status !== 'all' ? 'WHERE status = ?' : '';
    const rows = this.q(`SELECT id, ts, name, email, kind, page, substr(msg, 1, 220) AS msg, (img IS NOT NULL) AS hasImg, status, note, replies, dev, country, upd FROM fb ${where} ORDER BY id DESC LIMIT 300`, ...(where ? [status] : []));
    const counts = Object.fromEntries(this.q('SELECT status, COUNT(*) AS n FROM fb GROUP BY status').map(r => [r.status, r.n]));
    return { items: rows.map(r => ({ ...r, hasImg: !!r.hasImg, replies: JSON.parse(r.replies || '[]').length })), counts };
  }
  fbGet(id) {
    this.init();
    const r = this.q('SELECT * FROM fb WHERE id = ?', id)[0];
    return r ? { ...r, replies: JSON.parse(r.replies || '[]'), img: undefined, hasImg: !!r.img } : null;
  }
  fbImg(id) { this.init(); return this.q('SELECT img FROM fb WHERE id = ?', id)[0]?.img || null; }
  fbUpdate(id, patch) {
    this.init();
    const r = this.q('SELECT replies FROM fb WHERE id = ?', id)[0];
    if (!r) return null;
    if (patch.status) this.q('UPDATE fb SET status = ?, upd = ? WHERE id = ?', patch.status, Date.now(), id);
    if (patch.note != null) this.q('UPDATE fb SET note = ?, upd = ? WHERE id = ?', clip(patch.note, 2000), Date.now(), id);
    if (patch.reply) {
      const list = JSON.parse(r.replies || '[]'); list.push(patch.reply);
      this.q('UPDATE fb SET replies = ?, upd = ? WHERE id = ?', JSON.stringify(list.slice(-30)), Date.now(), id);
    }
    return this.fbGet(id);
  }
  fbDelete(id) { this.init(); this.q('DELETE FROM fb WHERE id = ?', id); return true; }
  fbNew() { this.init(); return this.q("SELECT COUNT(*) AS n FROM fb WHERE status = 'moi'")[0]?.n || 0; }
}

// ---------- đọc thông tin trình duyệt (không lưu chuỗi gốc)
export const isBot = ua => !ua || ua.length < 20 || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|monitor|uptime|python|curl|wget|httpclient|axios|node-fetch|go-http|java\/|scrapy|phantom|selenium|puppeteer|playwright/i.test(ua);
export function parseUA(ua = '') {
  const dev = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua) ? 'Máy tính bảng' : /Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua) ? 'Điện thoại' : 'Máy tính';
  const br = /coc_coc_browser/i.test(ua) ? 'Cốc Cốc' : /Zalo/i.test(ua) ? 'Zalo (trong app)' : /FBAN|FBAV|FB_IAB/i.test(ua) ? 'Facebook (trong app)' : /musical_ly|TikTok|BytedanceWebview/i.test(ua) ? 'TikTok (trong app)'
    : /Instagram/i.test(ua) ? 'Instagram (trong app)' : /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Khác';
  const os = /Windows NT/.test(ua) ? 'Windows' : /iPhone|iPad|iPod/.test(ua) ? 'iOS / iPadOS' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'ChromeOS'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Khác';
  return { dev, br, os };
}
// nguồn truy cập từ trang giới thiệu (referrer) và utm_source
const SOURCES = [[/chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google/, 'Trợ lý AI'], [/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/coccoc\.com$/, 'Cốc Cốc'], [/(^|\.)yahoo\./, 'Yahoo'], [/duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, 'Facebook'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)tiktok\.com$/, 'TikTok'], [/(^|\.)zalo\.me$|zaloapp\.com$/, 'Zalo'],
  [/(^|\.)discord(app)?\.(com|gg)$/, 'Discord'], [/(^|\.)reddit\.com$/, 'Reddit'], [/(^|\.)(twitter\.com|x\.com|t\.co)$/, 'X (Twitter)'], [/(^|\.)instagram\.com$/, 'Instagram']];
export function sourceOf(ref, utm, selfHost) {
  const u = String(utm || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
  let host = '';
  try { host = ref ? new URL(ref).hostname.replace(/^www\.|^m\.|^l\./, '') : ''; } catch { host = ''; }
  if (host && selfHost && (host === selfHost || host.endsWith('.' + selfHost))) host = '';
  const name = (u && (SOURCES.find(([re]) => re.test(u + '.com'))?.[1] || u)) || (host && (SOURCES.find(([re]) => re.test(host))?.[1] || host)) || '';
  return { src: name, ref: host };
}
export async function visitorHash(salt, day, ip, ua) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${day}|${ip}|${ua}`));
  return [...new Uint8Array(d).slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}
