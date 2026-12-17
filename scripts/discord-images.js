// Vẽ sẵn ảnh cho bot Discord lúc build (không vẽ trên Worker → không tốn CPU hay lượt gọi Worker của gói Free).
// Ảnh nằm trong public/dc/ và được phục vụ như file tĩnh: Discord tải ảnh không làm Worker chạy.
//   public/dc/c/<id đội hình>.webp   ảnh đội hình (tướng, sao, trang bị, tộc hệ, chỉ số)
//   public/dc/u/<slug tướng>.webp    thẻ tướng (tộc hệ, trang bị hay dùng, đội hình có tướng)
//   public/dc/i/<slug trang bị>.webp thẻ trang bị (mô tả, tướng cầm hợp nhất)
//   public/dc/tier.webp              tier list đội hình (lệnh /doihinh không ghi tên, /banva)
//   public/data/dc-anh.json          danh sách ảnh đã vẽ → bot chỉ gắn ảnh có thật
// Không có thư viện vẽ (@napi-rs/canvas) hoặc lỗi → bỏ qua, build vẫn chạy, bot trả lời bằng chữ như cũ.
// Không có số liệu lõi trong ảnh (dự án cam kết không thống kê lõi).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PUB = path.join(ROOT, 'public');
const OUT = path.join(PUB, 'dc');
const W = 1200, H = 630;
const C = { bg: '#121110', panel: '#1c1a17', panel2: '#24211d', line: '#3d3832', text: '#dcd6cc', mute: '#a8a196', white: '#f6f3ee', accent: '#f0b23e', gold: '#f5c451',
  tier: { S: '#ff6b7a', A: '#ff9f5a', B: '#ffd25a', C: '#9be15d', D: '#6cc7ff' },
  cost: { 1: '#8f9aa6', 2: '#22c55e', 3: '#3b9dff', 4: '#c45ee8', 5: '#f2a20d', 6: '#c3adff', 7: '#c3adff' },
  trait: { 1: '#a0715e', 2: '#9aa4af', 3: '#e9b949', 4: '#c3adff' } };
const F = 'BVP';

// Tìm thư viện vẽ: thư mục cài riêng lúc build (DC_RENDER_DIR) hoặc node_modules của dự án
function loadLib() {
  const dirs = [process.env.DC_RENDER_DIR, ROOT].filter(Boolean);
  for (const d of dirs) {
    try {
      const req = createRequire(path.join(path.resolve(d), 'x.js'));
      const canvas = req('@napi-rs/canvas');
      let fontDir = null;
      try { fontDir = path.join(path.dirname(req.resolve('@fontsource/be-vietnam-pro/package.json')), 'files'); } catch { /* không có font */ }
      return { ...canvas, fontDir };
    } catch { /* thử chỗ khác */ }
  }
  return null;
}

const readJson = f => { try { return JSON.parse(fs.readFileSync(path.join(PUB, 'data', f), 'utf8')); } catch { return null; } };
const fmt = v => (v == null || !Number.isFinite(+v) ? '–' : String(+v).replace('.', ','));
const fmtPct = v => (v == null || !Number.isFinite(+v) ? '–' : `${fmt(v)}%`);
const carryOf = c => (c.units || []).find(u => u.carry === true || (c.carry && u.id === c.carry)) || c.units?.[0] || {};
const safe = s => /^[a-z0-9-]{1,80}$/.test(String(s || ''));

export async function main() {
  const lib = loadLib();
  if (!lib) { console.log('Ảnh Discord: chưa có @napi-rs/canvas → bỏ qua (bot trả lời bằng chữ)'); return; }
  const { createCanvas, loadImage, GlobalFonts, fontDir } = lib;
  if (fontDir) for (const sub of ['vietnamese', 'latin-ext', 'latin']) for (const wt of [500, 700]) {
    const f = path.join(fontDir, `be-vietnam-pro-${sub}-${wt}-normal.woff2`);
    if (fs.existsSync(f)) GlobalFonts.registerFromPath(f, F);
  }
  const meta = readJson('meta.json'), comps = readJson('comps.json') || [], units = readJson('units.json') || [], items = readJson('items.json') || [];
  if (!meta || !comps.length) { console.log('Ảnh Discord: chưa có số liệu → bỏ qua'); return; }
  // đội đang ẩn ở admin (KV "site", cf-build.sh tải về DC_SITE_FILE): không đưa vào tier list
  let hidden = [];
  try { if (process.env.DC_SITE_FILE) hidden = (JSON.parse(fs.readFileSync(process.env.DC_SITE_FILE, 'utf8'))?.hidden || []).map(String).sort(); } catch { hidden = []; }
  const hiddenSet = new Set(hidden);

  // ----- tải icon (ddragon / CommunityDragon), giữ trong bộ nhớ; DC_ICON_DIR = thư mục icon có sẵn (chạy thử không cần mạng)
  const imgs = new Map();
  const iconDir = process.env.DC_ICON_DIR;
  function img(src) {
    if (!src || typeof src !== 'string') return Promise.resolve(null);
    if (imgs.has(src)) return imgs.get(src);
    const p = (async () => {
      try {
        if (src.startsWith('/')) return await loadImage(fs.readFileSync(path.join(PUB, src)));
        const local = iconDir && path.join(iconDir, path.basename(new URL(src).pathname));
        if (local && fs.existsSync(local)) return await loadImage(fs.readFileSync(local));
        if (!/^https:\/\//.test(src)) return null;
        const r = await fetch(src, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) return null;
        return await loadImage(Buffer.from(await r.arrayBuffer()));
      } catch { return null; }
    })();
    imgs.set(src, p);
    return p;
  }
  // tải trước mọi icon cần dùng (8 cái một lúc)
  const want = new Set(['/assets/brand/logo-ngang-lon.png']);
  for (const c of comps) for (const u of c.units || []) { want.add(u.icon); for (const i of u.items || []) want.add(i.icon); }
  for (const c of comps) for (const t of c.traits || []) want.add(t.icon);
  for (const u of units) { want.add(u.icon); for (const t of u.traits || []) want.add(t.icon); for (const i of u.items || []) want.add(i.icon); for (const z of u.builds || []) for (const i of z.items || []) want.add(i.icon); }
  for (const it of items) { want.add(it.icon); for (const h of it.holders || []) want.add(h.icon); }
  const list = [...want].filter(Boolean);
  for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(img));
  const logo = await img('/assets/brand/logo-ngang-lon.png');

  // ----- nét vẽ dùng chung
  const rr = (x, ax, ay, w, h, r) => { x.beginPath(); x.roundRect(ax, ay, w, h, r); };
  function text(x, s, ax, ay, { size = 28, weight = 700, color = C.white, align = 'left', max } = {}) {
    x.font = `${weight} ${size}px ${F}`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'alphabetic';
    let str = String(s ?? '');
    if (max) while (str.length > 1 && x.measureText(str).width > max) str = str.slice(0, -2) + '…';
    x.fillText(str, ax, ay);
    return x.measureText(str).width;
  }
  function wrap(x, s, ax, ay, { size = 24, weight = 500, color = C.text, max = 400, lines = 4, lh = 1.4 } = {}) {
    x.font = `${weight} ${size}px ${F}`;
    const words = String(s || '').replace(/\s+/g, ' ').trim().split(' ');
    const out = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (x.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
      if (out.length === lines) break;
    }
    if (out.length < lines && cur) out.push(cur);
    if (out.length === lines && words.join(' ').length > out.join(' ').length) out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…';
    out.forEach((l, i) => text(x, l, ax, ay + i * size * lh, { size, weight, color }));
    return out.length * size * lh;
  }
  const initials = s => String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  async function icon(x, src, name, ax, ay, size, border, { radius = 0.18, bw } = {}) {
    rr(x, ax, ay, size, size, size * radius); x.fillStyle = C.panel2; x.fill();
    const im = await img(src);
    if (im) { x.save(); rr(x, ax, ay, size, size, size * radius); x.clip(); x.drawImage(im, ax, ay, size, size); x.restore(); }
    else text(x, initials(name), ax + size / 2, ay + size * 0.62, { size: size * 0.36, color: C.text, align: 'center' });
    if (border) { x.lineWidth = bw || Math.max(2, size * 0.045); x.strokeStyle = border; rr(x, ax, ay, size, size, size * radius); x.stroke(); }
  }
  function badge(x, label, ax, ay, size, color) {
    rr(x, ax, ay, size, size, size * 0.22); x.fillStyle = color; x.fill();
    text(x, label, ax + size / 2, ay + size * 0.74, { size: size * 0.7, color: '#111', align: 'center' });
  }
  function frame(x) {
    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    x.fillStyle = C.accent; x.fillRect(0, 0, W, 8);
  }
  function footer(x, right) {
    x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(0, H - 58, W, 58);
    if (logo) { const lh = 30; x.drawImage(logo, 40, H - 44, lh * logo.width / logo.height, lh); }
    else text(x, 'MetaCoVN', 40, H - 20, { size: 26, color: C.accent });
    text(x, right, W - 40, H - 22, { size: 20, weight: 500, color: C.mute, align: 'right', max: 700 });
  }
  const foot = `metacovn.com · Bản ${meta.patchLabel || meta.patch} · ${(meta.matches || 0).toLocaleString('vi-VN')} trận ${(meta.platform || 'vn2').toUpperCase()}`;
  // ô chỉ số: [[nhãn, giá trị], ...]
  function stats(x, list, ax, ay, w, h) {
    const gap = 14, bw = (w - gap * (list.length - 1)) / list.length;
    list.forEach(([l, v], i) => {
      const bx = ax + i * (bw + gap);
      rr(x, bx, ay, bw, h, 14); x.fillStyle = C.panel; x.fill(); x.strokeStyle = C.line; x.lineWidth = 2; x.stroke();
      text(x, v, bx + bw / 2, ay + h * 0.55, { size: Math.min(34, h * 0.42), color: i === 0 ? C.accent : C.white, align: 'center', max: bw - 16 });
      text(x, l, bx + bw / 2, ay + h * 0.85, { size: Math.min(18, h * 0.22), weight: 500, color: C.mute, align: 'center', max: bw - 16 });
    });
  }
  // chip tộc hệ: nền theo bậc (đồng / bạc / vàng / cầu vồng), icon + "5 K/DA"
  async function traitChips(x, traits, ax, ay, maxW, h = 40) {
    let cx = ax;
    for (const t of traits) {
      x.font = `700 ${h * 0.5}px ${F}`;
      const im = await img(t.icon), lead = im ? h + 4 : 16; // không có icon thì không chừa chỗ
      const label = `${t.num} ${t.name}`, tw = x.measureText(label).width, w = lead + tw + 16;
      if (cx + w > ax + maxW) break;
      rr(x, cx, ay, w, h, h / 2); x.fillStyle = C.panel2; x.fill();
      x.lineWidth = 2; x.strokeStyle = C.trait[t.style] || C.line; x.stroke();
      if (im) x.drawImage(im, cx + 8, ay + h * 0.15, h * 0.7, h * 0.7);
      text(x, label, cx + lead, ay + h * 0.68, { size: h * 0.5, color: C.white });
      cx += w + 10;
    }
  }
  // một tướng: ô vuông viền theo giá, vòng vàng nếu là chủ lực, sao, 3 trang bị, tên
  async function unitTile(x, u, ax, ay, size, nameSize) {
    await icon(x, u.icon, u.name, ax, ay, size, C.cost[u.cost] || C.line, { bw: Math.max(3, size * 0.04) });
    if (u.carry) { x.lineWidth = 5; x.strokeStyle = C.gold; rr(x, ax - 7, ay - 7, size + 14, size + 14, size * 0.22); x.stroke(); }
    if (u.star === 3) {
      rr(x, ax + size / 2 - size * 0.3, ay - size * 0.1, size * 0.6, size * 0.22, size * 0.11); x.fillStyle = '#111'; x.fill();
      text(x, '★★★', ax + size / 2, ay + size * 0.075, { size: size * 0.17, color: C.gold, align: 'center' });
    }
    const its = (u.items || []).slice(0, 3), isz = Math.round(size * 0.32);
    for (let k = 0; k < its.length; k++) await icon(x, its[k].icon, its[k].name, ax + (size - its.length * isz) / 2 + k * isz, ay + size - isz * 0.62, isz - 3, '#000', { radius: 0.12, bw: 2 });
    text(x, u.name, ax + size / 2, ay + size + nameSize + (its.length ? isz * 0.38 : 8), { size: nameSize, color: C.text, align: 'center', max: size + 20 });
  }
  const save = async (cv, rel) => {
    const f = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, await cv.encode('webp', 88));
  };

  // ----- ảnh đội hình
  async function drawComp(c) {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    frame(x);
    const pad = 44;
    if (c.tier) badge(x, c.tier, pad, 34, 62, C.tier[c.tier] || C.gold);
    const nx = pad + (c.tier ? 80 : 0);
    text(x, c.name, nx, 82, { size: 46, max: 560 });
    // chỉ số bên phải đầu ảnh
    const st = [['Hạng TB', fmt(c.avg)], ['Top 4', fmtPct(c.top4)], ['Top 1', fmtPct(c.win)]];
    stats(x, st, W - pad - 440, 28, 440, 76);
    const sub = [c.style?.label, c.difficulty ? `Độ khó: ${c.difficulty}` : '', c.games ? `${c.games.toLocaleString('vi-VN')} trận` : ''].filter(Boolean).join(' · ');
    text(x, sub, nx, 118, { size: 20, weight: 500, color: C.mute, max: 600 });
    await traitChips(x, (c.traits || []).filter(t => t.style >= 1).slice(0, 8), pad, 142, W - pad * 2);
    // bàn cờ: 1 hàng nếu ≤ 7 tướng, 2 hàng nếu nhiều hơn
    const us = (c.units || []).slice(0, 12), rows = us.length > 7 ? 2 : 1, cols = Math.ceil(us.length / rows);
    const top = 206, bottom = H - 70, gap = 30;
    const nameSize = rows === 1 ? 22 : 19;
    const rowH = (bottom - top) / rows;
    const size = Math.floor(Math.min(rows === 1 ? 150 : 124, (W - pad * 2 - gap * (cols - 1)) / cols, rowH - nameSize - 34));
    const left = (W - (cols * size + (cols - 1) * gap)) / 2;
    for (let i = 0; i < us.length; i++) {
      const r = Math.floor(i / cols), k = i % cols;
      const inRow = r === rows - 1 ? us.length - cols * (rows - 1) : cols;
      const off = (cols - inRow) * (size + gap) / 2; // hàng thiếu thì căn giữa
      await unitTile(x, us[i], left + off + k * (size + gap), top + 18 + r * rowH, size, nameSize);
    }
    footer(x, foot);
    await save(cv, `c/${c.id}.webp`);
  }

  // ----- tier list đội hình
  async function drawTier() {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    frame(x);
    const pad = 36;
    text(x, `TIER LIST ĐỘI HÌNH · BẢN ${meta.patchLabel || meta.patch}`, pad, 62, { size: 34, max: W - pad * 2 });
    text(x, `Mùa ${meta.set || ''} · ${(meta.matches || 0).toLocaleString('vi-VN')} trận Cao Thủ trở lên máy chủ ${(meta.platform || 'vn2').toUpperCase()}`, pad, 94, { size: 20, weight: 500, color: C.accent, max: W - pad * 2 });
    const tiers = [...'SABCD'].map(t => [t, comps.filter(c => c.tier === t && !c.editor && !hiddenSet.has(c.id))]).filter(([, l]) => l.length);
    // mỗi đội = 1 viên: icon chủ lực + tên đầy đủ, xếp nối tiếp và xuống dòng; thu nhỏ dần tới khi vừa khung
    const y0 = 116, avail = H - 66 - y0, labelW = 56, inner = W - pad * 2 - labelW - 24;
    const nameOf = c => String(c.name || '').trim();
    let size = 52, fs_ = 20, layout = [];
    for (; size >= 28; size -= 2) {
      fs_ = Math.round(size * 0.38); x.font = `700 ${fs_}px ${F}`;
      layout = tiers.map(([t, l]) => {
        const rows = [[]]; let w = 0;
        for (const c of l) {
          const pw = Math.min(inner, size + 16 + x.measureText(nameOf(c)).width + 14);
          if (w && w + pw > inner) { rows.push([]); w = 0; }
          rows[rows.length - 1].push([c, pw]); w += pw + 10;
        }
        return [t, rows];
      });
      const total = layout.reduce((a, [, rows]) => a + rows.length * (size + 10) + 10 + 6, 0);
      if (total <= avail) break;
    }
    let y = y0;
    for (const [t, rows] of layout) {
      const bh = rows.length * (size + 10) + 10;
      rr(x, pad, y, W - pad * 2, bh, 12); x.fillStyle = C.panel; x.fill();
      rr(x, pad, y, labelW, bh, 12); x.fillStyle = C.tier[t]; x.fill();
      text(x, t, pad + labelW / 2, y + bh / 2 + 14, { size: Math.min(40, bh * 0.7), color: '#111', align: 'center' });
      for (let r = 0; r < rows.length; r++) {
        let cx = pad + labelW + 12; const cy = y + 10 + r * (size + 10);
        for (const [c, pw] of rows[r]) {
          const carry = carryOf(c);
          rr(x, cx, cy, pw, size, size / 2); x.fillStyle = C.panel2; x.fill();
          await icon(x, carry.icon, carry.name, cx + 3, cy + 3, size - 6, C.cost[carry.cost] || C.line, { radius: 0.5, bw: 2 });
          text(x, nameOf(c), cx + size + 8, cy + size / 2 + fs_ * 0.36, { size: fs_, color: C.white, max: pw - size - 18 });
          cx += pw + 10;
        }
      }
      y += bh + 6;
    }
    footer(x, 'metacovn.com/comps');
    await save(cv, 'tier.webp');
  }

  // ----- thẻ tướng
  const compById = new Map(comps.map(c => [c.id, c]));
  async function drawUnit(u) {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    frame(x);
    const pad = 44, big = 200;
    await icon(x, u.icon, u.name, pad, 44, big, C.cost[u.cost] || C.line, { bw: 6 });
    const nx = pad + big + 32;
    text(x, u.name, nx, 92, { size: 52, max: 520 });
    let bx = nx;
    if (u.tier) { badge(x, u.tier, nx, 112, 40, C.tier[u.tier] || C.gold); bx += 52; }
    rr(x, bx, 112, 104, 40, 20); x.fillStyle = C.cost[u.cost] || C.line; x.fill();
    text(x, `${u.cost} vàng`, bx + 52, 140, { size: 20, color: '#111', align: 'center' });
    await traitChips(x, (u.traits || []).map(t => ({ ...t, num: '', style: 2 })), nx, 168, W - nx - pad, 38);
    stats(x, [['Hạng TB', fmt(u.avg)], ['Top 4', fmtPct(u.top4)], ['Top 1', fmtPct(u.win)], ['Tỉ lệ chọn', fmtPct(u.pick)]], nx, 222, W - nx - pad, 64);
    // trang bị hay dùng + bộ đồ tốt nhất
    const y1 = 300;
    text(x, 'Trang bị hay dùng', pad, y1 + 6, { size: 22, color: C.accent });
    const its = (u.items || []).filter(i => i.icon).sort((a, b) => (b.games || 0) - (a.games || 0)).slice(0, 5); // món nhiều trận nhất
    for (let k = 0; k < its.length; k++) {
      const ix = pad + k * 112;
      await icon(x, its[k].icon, its[k].name, ix, y1 + 22, 76, '#000', { radius: 0.12 });
      text(x, `TB ${fmt(its[k].avg)}`, ix + 38, y1 + 122, { size: 17, weight: 500, color: C.mute, align: 'center' });
    }
    if (!its.length) text(x, 'Chưa đủ trận để thống kê', pad, y1 + 60, { size: 20, weight: 500, color: C.mute });
    // bộ 3 món có nhiều trận nhất (bộ đứng đầu thường chỉ vài trận)
    const b = [...(u.builds || [])].filter(z => z.items?.length).sort((p, q) => (q.games - p.games) || (p.avg - q.avg))[0];
    const rx = 640;
    text(x, 'Bộ đồ hay dùng', rx, y1 + 6, { size: 22, color: C.accent });
    if (b) {
      for (let k = 0; k < b.items.length; k++) await icon(x, b.items[k].icon, b.items[k].name, rx + k * 88, y1 + 22, 76, '#000', { radius: 0.12 });
      text(x, `TB ${fmt(b.avg)} · ${b.games} trận`, rx + 280, y1 + 70, { size: 20, weight: 500, color: C.text, max: W - rx - 280 - pad });
    } else text(x, 'Chưa đủ trận để thống kê', rx, y1 + 60, { size: 20, weight: 500, color: C.mute });
    // đội hình có tướng này
    const cs = (u.comps || []).map(id => compById.get(id)).filter(Boolean).slice(0, 3);
    const y2 = 466;
    text(x, 'Đội hình có tướng này', pad, y2, { size: 22, color: C.accent });
    if (!cs.length) text(x, 'Chưa có', pad, y2 + 40, { size: 20, weight: 500, color: C.mute });
    const cw = (W - pad * 2 - 28) / 3;
    for (let k = 0; k < cs.length; k++) {
      const c = cs[k], cx = pad + k * (cw + 14);
      rr(x, cx, y2 + 14, cw, 70, 12); x.fillStyle = C.panel; x.fill();
      const carry = carryOf(c);
      await icon(x, carry.icon, carry.name, cx + 10, y2 + 23, 52, C.cost[carry.cost] || C.line);
      if (c.tier) badge(x, c.tier, cx + 72, y2 + 33, 32, C.tier[c.tier] || C.gold);
      text(x, c.name, cx + (c.tier ? 114 : 74), y2 + 57, { size: 20, color: C.white, max: cw - (c.tier ? 124 : 84) });
    }
    footer(x, foot);
    await save(cv, `u/${u.slug}.webp`);
  }

  // ----- thẻ trang bị
  async function drawItem(it) {
    const cv = createCanvas(W, H), x = cv.getContext('2d');
    frame(x);
    const pad = 44, big = 150;
    await icon(x, it.icon, it.name, pad, 44, big, C.accent, { radius: 0.14, bw: 4 });
    const nx = pad + big + 30;
    text(x, it.name, nx, 92, { size: 48, max: W - nx - pad - (it.tier ? 60 : 0) });
    if (it.tier) { x.font = `700 48px ${F}`; badge(x, it.tier, Math.min(nx + x.measureText(it.name).width + 16, W - pad - 48), 54, 48, C.tier[it.tier] || C.gold); }
    if (it.games) stats(x, [['Hạng TB', fmt(it.avg)], ['Top 4', fmtPct(it.top4)], ['Top 1', fmtPct(it.win)], ['Tỉ lệ chọn', fmtPct(it.pick)]], nx, 112, W - nx - pad, 72);
    else text(x, 'Chưa đủ trận để thống kê', nx, 150, { size: 22, weight: 500, color: C.mute });
    // công thức ghép
    const from = (it.from || []).slice(0, 2);
    let y = 230;
    if (from.length) {
      text(x, 'Ghép từ', pad, y + 6, { size: 22, color: C.accent });
      for (let k = 0; k < from.length; k++) await icon(x, from[k].icon, from[k].name, pad + 100 + k * 64, y - 26, 52, '#000', { radius: 0.12 });
      y += 50;
    }
    const desc = String(it.desc || '').replace(/<[^>]+>/g, ' ');
    if (desc) y += wrap(x, desc, pad, y + 10, { size: 21, max: W - pad * 2, lines: 3 }) + 8;
    // tướng cầm hợp nhất
    // tướng cầm hợp nhất: chỉ tính tướng đủ 20 trận với món này, xếp theo hạng TB
    const hs0 = (it.holders || []).filter(h => (h.games || 0) >= 20).sort((p, q) => p.avg - q.avg);
    const hs = (hs0.length ? hs0 : it.holders || []).slice(0, 6);
    const y2 = (from.length || desc) ? Math.max(y + 20, 380) : 262; // không có công thức/mô tả thì kéo phần tướng lên
    text(x, 'Tướng cầm hợp nhất', pad, y2, { size: 22, color: C.accent });
    if (!hs.length) text(x, 'Chưa đủ trận để thống kê', pad, y2 + 40, { size: 20, weight: 500, color: C.mute });
    const hsz = Math.min(150, H - 70 - y2 - 84), cell = (W - pad * 2) / 6;
    for (let k = 0; k < hs.length; k++) {
      const cx = pad + k * cell + cell / 2;
      await icon(x, hs[k].icon, hs[k].name, cx - hsz / 2, y2 + 18, hsz, C.line);
      text(x, hs[k].name || '', cx, y2 + 18 + hsz + 28, { size: 20, color: C.text, align: 'center', max: cell - 10 });
      text(x, `TB ${fmt(hs[k].avg)}${hs[k].games ? ` · ${hs[k].games} trận` : ''}`, cx, y2 + 18 + hsz + 52, { size: 16, weight: 500, color: C.mute, align: 'center', max: cell - 10 });
    }
    footer(x, foot);
    await save(cv, `i/${it.slug}.webp`);
  }

  // ----- vẽ hết, ghi danh sách
  fs.rmSync(OUT, { recursive: true, force: true });
  const done = { c: [], u: [], i: [], tier: false };
  const t0 = Date.now();
  for (const c of comps) if (safe(c.id) && !c.editor) { try { await drawComp(c); done.c.push(c.id); } catch (e) { console.warn('! ảnh đội', c.id, e.message); } }
  try { await drawTier(); done.tier = true; } catch (e) { console.warn('! ảnh tier list', e.message); }
  for (const u of units) if (safe(u.slug) && (u.games || u.comps?.length)) { try { await drawUnit(u); done.u.push(u.slug); } catch (e) { console.warn('! ảnh tướng', u.slug, e.message); } }
  for (const it of items) if (safe(it.slug) && (it.games || it.desc)) { try { await drawItem(it); done.i.push(it.slug); } catch (e) { console.warn('! ảnh trang bị', it.slug, e.message); } }
  const v = String(meta.updatedAt || Date.now()).slice(-8);
  fs.writeFileSync(path.join(PUB, 'data', 'dc-anh.json'), JSON.stringify({ v, hid: hidden, ...done }));
  const miss = list.length - (await Promise.all(list.map(img))).filter(Boolean).length;
  console.log(`Ảnh Discord: ${done.c.length} đội hình, ${done.u.length} tướng, ${done.i.length} trang bị${done.tier ? ', tier list' : ''} trong ${((Date.now() - t0) / 1000).toFixed(0)} giây${miss ? ` (${miss} icon không tải được, thay bằng chữ cái)` : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch(e => { console.warn('Ảnh Discord lỗi, bỏ qua:', e.message); });
}
