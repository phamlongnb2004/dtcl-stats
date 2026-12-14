// Tạo ảnh chia sẻ (đội hình / tier list) bằng canvas ngay trên trình duyệt — không cần máy chủ.
// Khổ ảnh: dọc 1080×1920 (TikTok, Reels, Story), ngang 1200×630 (Facebook, Zalo), vuông 1080×1080.
export const FORMATS = {
  doc: { w: 1080, h: 1920, label: 'Dọc 9:16 (TikTok, Reels)' },
  ngang: { w: 1200, h: 630, label: 'Ngang (Facebook, Zalo)' },
  vuong: { w: 1080, h: 1080, label: 'Vuông (Instagram, Zalo)' },
};
const C = { bg: '#121110', panel: '#1c1a17', line: '#3d3832', text: '#dcd6cc', mute: '#a8a196', white: '#f6f3ee', accent: '#f0b23e', gold: '#f5c451',
  tier: { S: '#ff6b7a', A: '#ff9f5a', B: '#ffd25a', C: '#9be15d', D: '#6cc7ff' }, cost: { 1: '#8f9aa6', 2: '#22c55e', 3: '#3b9dff', 4: '#c45ee8', 5: '#f2a20d', 6: '#c3adff', 7: '#c3adff' } };
const FONT = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';

const cache = new Map();
// Hình ddragon đã nằm trong bộ nhớ đệm của trình duyệt (tải bằng <img> thường) có thể bị chặn khi vẽ lên canvas.
// Lỗi thì tải lại bằng địa chỉ khác một chút (?cors=1) để trình duyệt lấy bản mới có quyền vẽ.
function tryImg(src, ms) {
  return new Promise(res => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    const t = setTimeout(() => res(null), ms);
    im.onload = () => { clearTimeout(t); res(im); };
    im.onerror = () => { clearTimeout(t); res(null); };
    im.src = src;
  });
}
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (cache.has(src)) return cache.get(src);
  const p = tryImg(src, 8000).then(im => im || tryImg(`${src}${src.includes('?') ? '&' : '?'}cors=1`, 8000));
  cache.set(src, p);
  return p;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function text(ctx, s, x, y, { size = 32, weight = 700, color = C.white, align = 'left', max } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  let str = String(s ?? '');
  if (max) while (str.length > 1 && ctx.measureText(str).width > max) str = str.slice(0, -2) + '…';
  ctx.fillText(str, x, y);
}
const initials = s => String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
async function icon(ctx, src, name, x, y, size, border, useImages) {
  rr(ctx, x, y, size, size, size * 0.18); ctx.fillStyle = C.panel; ctx.fill();
  const im = useImages ? await loadImg(src) : null;
  if (im) { ctx.save(); rr(ctx, x, y, size, size, size * 0.18); ctx.clip(); ctx.drawImage(im, x, y, size, size); ctx.restore(); }
  else text(ctx, initials(name), x + size / 2, y + size * 0.62, { size: size * 0.36, weight: 700, color: C.text, align: 'center' });
  if (border) { ctx.lineWidth = Math.max(3, size * 0.05); ctx.strokeStyle = border; rr(ctx, x, y, size, size, size * 0.18); ctx.stroke(); }
}
function background(ctx, w, h) {
  // Nền phẳng, một vạch màu nhấn ở cạnh trên
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = C.accent; ctx.fillRect(0, 0, w, Math.max(6, Math.round(w / 180)));
}
const LOGO = '/assets/brand/logo-ngang-lon.png';
async function footer(ctx, w, h, info, pad) {
  const s = w / 1080;
  ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(0, h - 92 * s, w, 92 * s);
  // Logo MetaCoVN; nếu đã đổi tên web (SITE_NAME khác) hoặc chưa tải được logo thì ghi tên bằng chữ
  const logo = (!info.site || info.site === 'MetaCoVN') ? await loadImg(LOGO) : null;
  if (logo) { const lh = 36 * s; ctx.drawImage(logo, pad, h - 84 * s, lh * logo.naturalWidth / logo.naturalHeight, lh); }
  else text(ctx, info.site, pad, h - 50 * s, { size: 30 * s, weight: 700, color: C.accent });
  text(ctx, info.host || '', w - pad, h - 50 * s, { size: 26 * s, weight: 700, color: C.white, align: 'right' });
  text(ctx, 'Không được Riot Games bảo trợ hay xác nhận.', pad, h - 18 * s, { size: 18 * s, weight: 500, color: C.mute });
}

// ----- Ảnh một đội hình
export async function drawComp(canvas, comp, info, fmt = 'doc', useImages = true) {
  const { w, h } = FORMATS[fmt]; canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const wide = fmt === 'ngang', s = wide ? 0.8 : 1, pad = Math.round(64 * s);
  background(ctx, w, h);
  const units = comp.units || [];
  const cols = wide ? Math.min(units.length, 9) : 4;
  const gap = 18 * s, size = Math.min(wide ? 104 : 200, (w - pad * 2 - gap * (cols - 1)) / cols);
  const rowH = size + (wide ? 70 : 110) * s;
  let y = wide ? 70 : fmt === 'vuong' ? 90 : 170;
  if (fmt === 'doc') { // căn giữa theo chiều dọc để ảnh không bị trống phía dưới
    const content = 190 + Math.ceil(units.length / cols) * rowH + 30 + 150 + 50 + 110;
    y = Math.max(170, Math.round((h - 92 - content) / 2) + 40);
  }
  text(ctx, `META TFT MÙA ${info.set} · BẢN ${info.patch}`, pad, y, { size: 30 * s, weight: 700, color: C.accent });
  y += 72 * s;
  // tier + tên
  if (comp.tier) { rr(ctx, pad, y - 56 * s, 70 * s, 70 * s, 14 * s); ctx.fillStyle = C.tier[comp.tier] || C.gold; ctx.fill(); text(ctx, comp.tier, pad + 35 * s, y - 2 * s, { size: 48 * s, weight: 700, color: '#111', align: 'center' }); }
  text(ctx, comp.name, pad + (comp.tier ? 90 * s : 0), y, { size: (wide ? 50 : 62) * s, weight: 700, max: w - pad * 2 - 90 * s });
  y += 38 * s;
  text(ctx, (comp.traits || []).slice(0, 5).map(t => `${t.num} ${t.name}`).join(' · '), pad, y + 10 * s, { size: 26 * s, weight: 600, color: C.text, max: w - pad * 2 });
  y += 50 * s;

  // tướng
  for (let i = 0; i < units.length; i++) {
    const u = units[i], cx = pad + Math.max(0, (w - pad * 2 - (cols * size + (cols - 1) * gap)) / 2) + (i % cols) * (size + gap), cy = y + Math.floor(i / cols) * rowH + 20 * s;
    await icon(ctx, u.icon, u.name, cx, cy, size, C.cost[u.cost] || C.line, useImages);
    if (u.carry) { ctx.lineWidth = 6 * s; ctx.strokeStyle = C.gold; rr(ctx, cx - 6 * s, cy - 6 * s, size + 12 * s, size + 12 * s, size * 0.2); ctx.stroke(); }
    if (u.star === 3) text(ctx, '★★★', cx + size / 2, cy + 4 * s, { size: 26 * s, weight: 700, color: C.gold, align: 'center' });
    const its = (u.items || []).slice(0, 3), isz = size * 0.3;
    for (let k = 0; k < its.length; k++) await icon(ctx, its[k].icon, its[k].name, cx + (size - its.length * isz) / 2 + k * isz, cy + size - isz * 0.55, isz - 2, '#000', useImages);
    text(ctx, u.name, cx + size / 2, cy + size + (wide ? 30 : 46) * s, { size: (wide ? 18 : 26) * s, weight: 700, color: C.text, align: 'center', max: size + gap });
  }
  y += Math.ceil(units.length / cols) * rowH + 30 * s;

  // chỉ số
  // đội hình ban biên tập soạn: không có số liệu trận, hiện hạng / lối chơi / độ khó thay cho chỉ số
  const stats = comp.editor
    ? [['Hạng', comp.tier || '–'], ['Lối chơi', comp.style?.label || '–'], ['Độ khó', comp.difficulty || '–'], ['Nguồn', 'Biên tập']]
    : [['Vị trí TB', comp.avg?.toFixed?.(2) ?? '–'], ['Top 4', comp.top4 != null ? `${comp.top4.toFixed(1)}%` : '–'], ['Top 1', comp.win != null ? `${comp.win.toFixed(1)}%` : '–'], ['Số trận', (comp.games || 0).toLocaleString('vi-VN')]];
  const bw = (w - pad * 2 - gap * 3) / 4, bh = (wide ? 100 : 150) * s;
  if (y + bh > h - 120 * s) y = h - 120 * s - bh;
  stats.forEach(([l, v], i) => {
    const bx = pad + i * (bw + gap);
    rr(ctx, bx, y, bw, bh, 18 * s); ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, v, bx + bw / 2, y + bh * 0.52, { size: (wide ? (comp.editor ? 26 : 36) : (comp.editor ? 34 : 50)) * s, weight: 700, color: i === 0 ? C.accent : C.white, align: 'center', max: bw - 20 * s });
    text(ctx, l, bx + bw / 2, y + bh * 0.82, { size: (wide ? 18 : 24) * s, weight: 600, color: C.mute, align: 'center' });
  });
  y += bh + 50 * s;
  if (!wide && y < h - 260) {
    text(ctx, `${comp.editor ? 'Cấp' : 'Cấp phổ biến'}: Lv ${comp.level}${comp.difficulty ? ` · Độ khó: ${comp.difficulty}` : ''}`, pad, y, { size: 30, weight: 700, color: C.text });
    if (comp.contest) text(ctx, `Đụng hàng: ${comp.contest.rate.toFixed(0)}% số trận có người khác cùng chủ lực`, pad, y + 50, { size: 26, weight: 600, color: C.mute, max: w - pad * 2 });
    text(ctx, comp.editor ? 'Đội hình do ban biên tập soạn, chưa có số liệu trận' : `Số liệu ${info.sample} xếp hạng cao thủ máy chủ ${info.server}`, pad, y + 100, { size: 24, weight: 500, color: C.mute, max: w - pad * 2 });
  }
  await footer(ctx, w, h, info, pad);
}

// ----- Ảnh tier list đội hình
export async function drawTierList(canvas, comps, info, fmt = 'doc', useImages = true) {
  const { w, h } = FORMATS[fmt]; canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const wide = fmt === 'ngang', pad = wide ? 44 : 56, s = w / 1080;
  background(ctx, w, h);
  let y = wide ? 62 : 120;
  text(ctx, (info.title || 'TIER LIST ĐỘI HÌNH DTCL').toUpperCase(), pad, y, { size: (wide ? 40 : 56), weight: 700, max: w - pad * 2 });
  text(ctx, info.subtitle || `Meta TFT Mùa ${info.set} · Bản ${info.patch} · ${info.sample}`, pad, y + (wide ? 36 : 52), { size: wide ? 20 : 28, weight: 600, color: C.accent, max: w - pad * 2 });
  y += wide ? 62 : 100;
  const tiers = [...'SABCD'].map(t => [t, comps.filter(c => c.tier === t)]).filter(([, l]) => l.length);
  const bottom = h - 110 * s, avail = bottom - y;
  const labelW = wide ? 54 : 80;
  // mỗi hạng: 1+ hàng icon chủ lực
  const gap = wide ? 8 : 12, nameH = wide ? 0 : 30;
  // thu nhỏ icon tới khi mọi hạng vừa khung (không đè lên chân ảnh)
  let size = wide ? 58 : 104, perRow = 1;
  for (; size > 28; size -= 2) {
    perRow = Math.max(1, Math.floor((w - pad * 2 - labelW - 16) / (size + gap)));
    const total = tiers.reduce((a, [, l]) => a + Math.ceil(l.length / perRow) * (size + nameH + gap) + 10 + (wide ? 6 : 10), 0);
    if (total <= avail) break;
  }
  for (const [t, list] of tiers) {
    const rows = Math.ceil(list.length / perRow), bh = rows * (size + nameH + gap) + 10;
    rr(ctx, pad, y, w - pad * 2, bh, 14); ctx.fillStyle = C.panel; ctx.fill();
    rr(ctx, pad, y, labelW, bh, 14); ctx.fillStyle = C.tier[t]; ctx.fill();
    text(ctx, t, pad + labelW / 2, y + bh / 2 + Math.min(wide ? 14 : 22, bh * 0.25), { size: Math.min(wide ? 40 : 60, bh * 0.75), weight: 700, color: '#111', align: 'center' });
    for (let i = 0; i < list.length; i++) {
      const c = list[i], carry = (c.units || []).find(u => u.carry) || c.units?.[0] || {};
      const x = pad + labelW + 14 + (i % perRow) * (size + gap), yy = y + 8 + Math.floor(i / perRow) * (size + nameH + gap);
      await icon(ctx, carry.icon, carry.name, x, yy, size, C.cost[carry.cost] || C.line, useImages);
      if (nameH) text(ctx, (c.name || '').split(' ').slice(0, 2).join(' '), x + size / 2, yy + size + 24, { size: 17, weight: 600, color: C.text, align: 'center', max: size + gap });
    }
    y += bh + (wide ? 6 : 10);
  }
  await footer(ctx, w, h, info, pad);
}

// Vẽ; nếu ảnh tướng chặn tải chéo (canvas bị "bẩn") thì vẽ lại bằng chữ cái
export async function render(kind, canvas, data, info, fmt) {
  const fn = kind === 'tier' ? drawTierList : drawComp;
  try { await document.fonts?.load?.(`700 40px "Be Vietnam Pro"`); } catch { /* bỏ qua */ }
  const srcs = kind === 'tier' ? [] : (data.units || []).flatMap(u => [u.icon, ...(u.items || []).map(i => i.icon)]);
  await Promise.all(srcs.map(loadImg));
  await fn(canvas, data, info, fmt, true);
  try { canvas.toDataURL('image/png').slice(0, 10); return true; } catch { await fn(canvas, data, info, fmt, false); return false; }
}
