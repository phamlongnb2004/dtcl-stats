// ===== Giao diện web thống kê DTCL (không cần framework) =====
import { seoText } from './seo-text.js';
import { FORMATS, render as renderShare } from './share.js';
import { buildCustom, applyStyle } from './comp-edit.js';
import { augComps } from './aug-match.js';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = { meta: {}, comps: [], units: [], items: [], traits: [], augments: [], boards: {}, unlocks: null, posts: [], pages: [], movers: null, regions: null, odds: null, site: {} };
const by = {};

// ---------- tải dữ liệu
async function load() {
  const get = async (f, fb) => { try { const r = await fetch(f.startsWith('/') ? f : `/data/${f}`, { cache: 'no-cache' }); if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return fb; return await r.json(); } catch { return fb; } };
  const [meta, comps, units, items, traits, posts, movers, regions, odds, live, augments, unlocks, heroComps] = await Promise.all([
    get('meta.json', {}), get('comps.json', []), get('units.json', []), get('items.json', []), get('traits.json', []), get('posts.json', { posts: [], pages: [] }),
    get('movers.json', null), get('regions.json', null), get('odds.json', null),
    // cài đặt từ trang admin (thông báo, ghim/ẩn đội hình, bài viết mới) — không có thì web vẫn chạy bình thường
    get('/api/live', { site: {}, posts: [], pages: [] }),
    get('augments.json', []),
    // điều kiện mở khoá tướng (content/unlocks.json → public/data/unlocks.json); không có thì ẩn trang
    get('unlocks.json', null),
    // đội hình cho lõi riêng của tướng (content/hero-comps.json): chơi đúng tướng đó làm chủ lực 3 sao
    get('hero-comps.json', null),
  ]);
  const site = live.site || {};
  // bài viết từ trang admin: cùng đường dẫn thì bản admin thay bản có sẵn
  const merge = (base, extra) => { const m = new Map((base || []).map(p => [p.slug, p])); for (const p of extra || []) m.set(p.slug, p); return [...m.values()]; };
  const allPosts = merge(posts.posts, live.posts).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const allPages = merge(posts.pages, live.pages);
  const hidden = new Set(site.hidden || []);
  // Lối chơi sửa tay trong admin thắng phần tự tính; đội hình tự soạn của ban biên tập (không có số liệu) đứng cạnh đội hình từ số liệu
  for (const c of comps) applyStyle(c, live.styles?.[c.key]);
  const lookup = { unitById: Object.fromEntries(units.map(u => [u.id, u])), traitById: Object.fromEntries(traits.map(t => [t.id, t])), itemById: Object.fromEntries(items.map(i => [i.id, i])) };
  const dataIds = new Set(comps.map(c => c.id));
  const customs = Object.values(live.custom || {}).map(def => { try { return buildCustom(def, lookup); } catch { return null; } }).filter(c => c && c.units.length >= 3);
  for (const c of customs) {
    if (dataIds.has(c.id)) c.id = `${c.id}-bien-tap`;
    // đội hình từ số liệu cùng chủ lực + tộc hệ chính → dẫn sang xem số liệu thật
    const m = comps.find(d => d.carry === c.carry && (d.main?.id || null) === (c.main?.id || null)) || comps.find(d => d.carry === c.carry);
    if (m) c.dataMatch = m.id;
    applyStyle(c, live.styles?.[c.key]);
  }
  comps.push(...customs);
  // Lõi riêng của tướng (DA_<Tướng>19_HeroAugment): đội hình đánh đúng tướng đó làm chủ lực, nhắm 3 sao.
  // Ban biên tập đã đặt lõi này làm Lõi chủ đạo cho một đội trong admin thì dùng đội đó, không thêm đội ở đây.
  const nameKey = s => String(s || '').normalize('NFC').toLowerCase().trim();
  const itemByName = new Map(items.map(i => [nameKey(i.name), i.id]));
  for (const a of augments || []) {
    const m = String(a.id).match(/^DA_([A-Za-z]+\d+)_HeroAugment$/i);
    const h = m && heroComps?.comps?.[`da_${m[1].toLowerCase()}`];
    if (!h || comps.some(c => live.guides?.[c.key]?.coreAug === a.id)) continue;
    const def = { ...h, by: h.by || null, updatedAt: heroComps.updated || null,
      units: (h.units || []).map(u => ({ ...u, items: (u.items || []).map(n => lookup.itemById[n] ? n : itemByName.get(nameKey(n))).filter(Boolean) })) };
    let c; try { c = buildCustom(def, lookup); } catch { continue; }
    if (!c || c.units.length < 3) continue;
    if (dataIds.has(c.id) || comps.some(x => x.id === c.id)) c.id = `${c.id}-loi`;
    c.key = `hero|${a.id}`; c.heroAug = a.id;
    const tk = h.tank && c.units.find(u => u.id === h.tank && !u.carry); if (tk) tk.tank = true;
    if (Array.isArray(h.swaps)) c.swaps = h.swaps.filter(x => x && x.to);
    const dm = comps.find(d => !d.editor && d.carry === c.carry);
    if (dm) c.dataMatch = dm.id;
    applyStyle(c, live.styles?.[c.key]);
    comps.push(c);
  }
  Object.assign(D, { meta, comps: comps.filter(c => !hidden.has(c.id)), units, items, traits, posts: allPosts, pages: allPages, movers, regions, odds: site.odds || odds, site, augments: augments || [], notices: live.notices || [], noticeAuto: live.noticeAuto || { data: true, posts: true }, boards: live.boards || {}, guides: live.guides || {}, augpicks: live.augpicks || {} });
  // Tên do ban biên tập đặt trong admin (vd. "Zeri Exodia") thay tên tự đặt
  // Lõi chủ đạo do ban biên tập chọn; chưa đặt tên thì gọi "<tướng của lõi / chủ lực> <tên lõi>" (vd. "Renekton Cứu Hộ Sẵn Sàng")
  const augById = Object.fromEntries((augments || []).map(a => [a.id, a]));
  const unitById = Object.fromEntries(units.map(u => [u.id, u]));
  for (const c of D.comps) {
    const g = D.guides[c.key];
    const core = g?.coreAug && augById[g.coreAug];
    // Chỉ lõi riêng của tướng (Hero Augment) mới tạo thành "đội hình đánh theo lõi" và đặt tên theo lõi,
    // giống metatft.gg (Renekton Cứu Hộ Sẵn Sàng, Olaf Rìu Khúc Tột Đỉnh). Lõi tộc hệ như Vòng Tròn / Vương Miện
    // chỉ cho Ấn nên không đổi tên đội hình.
    if (c.heroAug && augById[c.heroAug]) { c.coreAug = augById[c.heroAug]; c.tags = [...(c.tags || []), 'core']; }
    const hero = !c.heroAug && core && String(core.id).match(/^DA_([A-Za-z]+\d+)_HeroAugment$/i);
    if (hero) { c.coreAug = core; c.tags = [...(c.tags || []), 'core']; }
    if (g?.name) { c.autoName = c.name; c.name = g.name; }
    else if (hero) {
      const who = unitById[`da_${hero[1].toLowerCase()}`]?.name || unitById[c.carry]?.name || '';
      c.autoName = c.name; c.name = `${who} ${core.name}`.trim();
    }
  }
  if (site.announcement !== undefined && site.announcement !== null) D.meta.announcement = site.announcement;
  by.unit = Object.fromEntries(units.map(u => [u.id, u]));
  by.unitSlug = Object.fromEntries(units.map(u => [u.slug, u]));
  by.comp = Object.fromEntries(comps.map(c => [c.id, c]));
  by.itemId = Object.fromEntries(items.map(i => [i.id, i]));
  by.itemSlug = Object.fromEntries(items.map(i => [i.slug, i]));
  by.trait = Object.fromEntries(traits.map(t => [t.id, t]));
  by.traitSlug = Object.fromEntries(traits.map(t => [t.slug, t]));
  by.augId = Object.fromEntries(D.augments.map(a => [a.id, a]));
  by.augSlug = Object.fromEntries(D.augments.map(a => [a.slug, a]));
  D.unlocks = unlocks?.champions?.length ? unlocks : null;
  // Tướng phải mở khoá trong trận, tra theo slug tướng của web
  by.unlock = Object.fromEntries((D.unlocks?.champions || []).filter(c => c.unit?.slug && by.unitSlug[c.unit.slug]).map(c => [c.unit.slug, c]));
}
const pinned = () => (D.site.pinned || []).map(id => by.comp[id]).filter(c => c && D.comps.includes(c));
const SERVER = { vn2: 'Việt Nam', kr: 'Hàn Quốc', jp1: 'Nhật Bản', euw1: 'Châu Âu', eun1: 'Bắc Âu', na1: 'Bắc Mỹ', br1: 'Brazil', tw2: 'Đài Loan', th2: 'Thái Lan', sg2: 'Singapore', ph2: 'Philippines', oc1: 'Châu Đại Dương', tr1: 'Thổ Nhĩ Kỳ', ru: 'Nga', la1: 'Mỹ Latinh Bắc', la2: 'Mỹ Latinh Nam', me1: 'Trung Đông' };
const serverName = pf => SERVER[pf] || String(pf || '').toUpperCase();

// ---------- tiện ích hiển thị
const initials = s => esc(String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?');
window.__ph = (el) => { const d = document.createElement('span'); d.className = 'ph-img ' + (el.className || ''); d.innerHTML = initials(el.alt); el.replaceWith(d); };
const img = (src, alt, cls = '') => src
  ? `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="__ph(this)">`
  : `<span class="ph-img ${cls}">${initials(alt)}</span>`;
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? '–' : (+v).toFixed(d));
const pctf = v => (v === null || v === undefined ? '–' : `${(+v).toFixed(1)}%`);
const avgClass = v => (v == null ? '' : v <= 4.0 ? 'good' : v >= 4.8 ? 'bad' : '');
const unitHref = u => `/units/${(by.unit[u.id] || u).slug || u.id}/`;
const itemHref = it => `/items/${(by.itemId[it.id] || it).slug || it.id}/`;
const traitHref = t => `/traits/${(by.trait[t.id] || t).slug || t.id}/`;
const set = () => D.meta.set ?? '';
const pv = () => D.meta.patchLabel || D.meta.patch || '';

function timeAgo(ts) {
  if (!ts) return '–';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 60) return `${Math.max(m, 1)} phút trước`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} giờ trước`;
  return `${Math.round(h / 24)} ngày trước`;
}
const dateVN = d => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

// Ổ khoá cho tướng phải mở khoá trong trận (hình vẽ riêng của web). Bấm/rê vào hiện kỹ năng + cách mở khoá.
const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="4.5" y="10" width="15" height="11" rx="3" fill="currentColor"/><rect x="11" y="13.6" width="2" height="4" rx="1" fill="#15130f"/></svg>';
const unlockOf = u => by.unlock?.[(by.unit[u?.id] || u)?.slug] || null;
const lockMark = u => (unlockOf(u) ? `<span class="lock-mark" data-tip="unit:${esc((by.unit[u.id] || u).id)}" role="button" tabindex="0" aria-label="${esc(`Cách mở khoá ${(by.unit[u.id] || u).name}`)}">${LOCK_SVG}</span>` : '');
function champ(u, { star, items = [], carry, flex, rate, showName = true } = {}) {
  const full = by.unit[u.id] || u;
  const tip = flex ? `${full.name} · linh hoạt, có mặt ${rate}% số trận` : full.name;
  return `<a class="champ${carry ? ' carry' : ''}${flex ? ' flex' : ''}${unlockOf(full) ? ' locked' : ''}" href="${unitHref(full)}" data-tip="unit:${esc(full.id)}" aria-label="${esc(tip)}">
    <span class="img cost-${full.cost}">${img(full.icon, full.name)}${lockMark(full)}${star >= 3 ? `<span class="stars">${'✭'.repeat(Math.min(star, 4))}</span>` : ''}</span>
    ${items.length ? `<span class="items">${items.map(it => img(it.icon, it.name)).join('')}</span>` : ''}
    ${showName ? `<span class="name">${esc(full.name)}</span>` : ''}
  </a>`;
}
const traitChip = t => `<a class="trait s${t.style || 0}" href="${traitHref(t)}" title="${esc(t.name)}">${img(t.icon, t.name)}${t.num ?? ''}</a>`;
const traitText = ts => ts.map(t => `<a href="${traitHref(t)}">${esc(t.name)}</a>`).join(', ');
const itemIcon = (it, size = 32) => `<a href="${itemHref(it)}" data-tip="item:${esc(it.id)}" aria-label="${esc(it.name)}">${img(it.icon, it.name, 'item-ic')}</a>`;
const tierBox = (t, sm) => (t ? `<span class="tier ${t}${sm ? ' sm' : ''}">${t}</span>` : '');
const diffBadge = d => `<span class="badge ${d === 'Dễ' ? 'easy' : d === 'Khó' ? 'hard' : 'mid'}">${esc(d)}</span>`;
const crumb = parts => `<div class="breadcrumb">${[[esc(D.meta.siteName || 'Trang chủ'), '/'], ...parts].map(([t, h], i, a) => (i < a.length - 1 && h ? `<a href="${h}">${t}</a>` : t)).join(' / ')}</div>`;
const demoFlag = () => (D.meta.demo ? `<div class="demo-flag">Đang hiển thị <b>dữ liệu giả lập</b> để xem thử giao diện. Chạy <code>npm run update</code> với Riot API key để lấy số liệu thật.</div>` : '');
const sample = () => `${(D.meta.matches || 0).toLocaleString('vi-VN')} trận`;
const num = n => (n || 0).toLocaleString('vi-VN');
const TIER_VN = { CHALLENGER: 'Thách Đấu', GRANDMASTER: 'Đại Cao Thủ', MASTER: 'Cao Thủ', DIAMOND: 'Kim Cương', EMERALD: 'Lục Bảo' };
// Giờ cập nhật luôn theo giờ Việt Nam, dù người xem ở đâu
const timeVN = ts => (ts ? new Date(ts).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
// Dòng nhỏ cho biết số liệu tính từ bao nhiêu trận, lúc nào, nguồn nào (minh bạch số liệu)
function dataNote(extra = '') {
  const m = D.meta;
  const tiers = (m.tiers || []).map(t => TIER_VN[t] || t).join(', ');
  const parts = [extra, `Tính từ <b>${sample()}</b> (${num(m.boards)} đội)${tiers ? ` hạng ${esc(tiers)}` : ''}${m.platform ? ` máy chủ ${esc(String(m.platform).toUpperCase())}` : ''}`,
    `Bản ${esc(pv())}`, `Cập nhật lúc ${timeVN(m.updatedAt)} (giờ Việt Nam)`, 'Nguồn: Riot Games API'].filter(Boolean);
  return `<p class="data-note">${parts.join(' · ')}</p>`;
}

function distChart(arr) {
  if (!arr?.length) return '';
  const max = Math.max(...arr, 1);
  return `<div class="dist">${arr.map((v, i) => `<div><span>${v.toFixed(0)}%</span><i style="height:${(v / max) * 80}%"></i><b>#${i + 1}</b></div>`).join('')}</div>`;
}
function statCards(o) {
  const cell = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
  return `<div class="stats">${cell(fmt(o.avg), 'Vị trí TB')}${cell(pctf(o.top4), 'Top 4')}${cell(pctf(o.win), 'Top 1')}${cell(pctf(o.pick), 'Tỉ lệ chọn')}${cell((o.games || 0).toLocaleString('vi-VN'), 'Số trận')}</div>`;
}

// Bảng có thể sắp xếp
function sortableTable(el, rows, cols, sortKey, asc = true) {
  let key = sortKey, dir = asc;
  const draw = () => {
    const col = cols.find(c => c.key === key);
    const val = r => (col?.sort ? col.sort(r) : r[key]);
    const sorted = [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y) * (dir ? 1 : -1);
    });
    el.innerHTML = `<div class="table-wrap"><table class="data"><thead><tr>${cols.map(c => `<th data-k="${c.key}" class="${c.key === key ? 'sorted' + (dir ? ' asc' : '') : ''} ${c.cls || ''}" style="${c.w ? `width:${c.w}` : ''}">${c.label}</th>`).join('')}</tr></thead>
      <tbody>${sorted.map(r => `<tr>${cols.map(c => `<td class="${c.cls || ''}">${c.render(r)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" style="text-align:center;padding:30px">Không có dữ liệu</td></tr>`}</tbody></table></div>`;
    $$('th', el).forEach(th => th.onclick = () => {
      const k = th.dataset.k, c = cols.find(x => x.key === k);
      if (c.nosort) return;
      if (k === key) dir = !dir; else { key = k; dir = c.defAsc ?? true; }
      draw();
    });
  };
  draw();
}

// Bài hướng dẫn tộc hệ (có trait:) không chen vào mục "bài viết mới"; xem ở trang tộc hệ và danh mục riêng
const newsPosts = () => D.posts.filter(p => !p.trait);
const traitGuide = t => D.posts.find(p => p.trait && String(p.trait).split(',').map(x => x.trim()).includes(t.id));
function sidebar() {
  const cats = [...new Set(D.posts.map(p => p.category).filter(Boolean))].sort();
  return `<aside class="sidebar">
    <h3>Danh mục</h3><ul>${cats.map(c => `<li><a href="/category/${slug(c)}/">${esc(c)}</a></li>`).join('') || '<li>Chưa có bài viết</li>'}</ul>
    <h3>Bài viết gần đây</h3>${newsPosts().slice(0, 4).map(p => `<a class="recent" href="/${p.slug}/">${artImg(postArt(p), 'recent-art')}<span>${esc(p.title)}</span><small>${esc(authorOf(p))} · ${dateVN(p.date)}</small></a>`).join('')}
  </aside>`;
}
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const SEO = () => seoText(D.meta);
function setSeo(o) {
  document.title = o.title;
  const put = (sel, attr, v) => { const el = $(sel); if (el) el.setAttribute(attr, v); };
  if (o.desc) { put('meta[name=description]', 'content', o.desc); put('meta[property="og:description"]', 'content', o.desc); }
  put('meta[property="og:title"]', 'content', o.title);
  const canon = $('link[rel=canonical]');
  if (canon) { const u = new URL(canon.href); canon.href = u.origin + location.pathname; put('meta[property="og:url"]', 'content', canon.href); }
}
// Tên mùa từ CommunityDragon đôi khi là mã nội bộ ("Set10") → ẩn đi
const setLabel = () => D.site?.seasonName || D.meta.seasonName || (/^set\s*\d+$/i.test(D.meta.setName || '') ? '' : D.meta.setName || '');
const tierOrder = 'SABCD';
const miniDist = arr => (arr?.length ? `<div class="mini-dist" title="Phân bố thứ hạng #1 → #8">${arr.map(v => `<i style="height:${Math.max(8, (v / Math.max(...arr, 1)) * 100)}%"></i>`).join('')}</div>` : '');

// ---------- TRANG CHỦ
function compCard(c) {
  const carry = by.unit[c.carry] || c.units.find(u => u.carry) || c.units[0] || {};
  const core = c.units.filter(u => u.id !== carry.id).sort((a, b) => (b.cost - a.cost) || ((b.items?.length || 0) - (a.items?.length || 0))).slice(0, 4);
  return `<a class="comp-card" href="/comps/${c.id}/" data-style="${esc(c.style?.type || '')}" data-diff="${esc(c.difficulty || '')}">
    <span class="lead cost-${carry.cost || 1}">${img(carry.icon, carry.name)}</span>
    <span class="info"><b>${esc(c.name)}</b>${needAug(c) ? `<small class="need-aug">Chỉ khi có lõi ${esc(needAug(c).name)}</small>` : ''}<span class="core">${core.map(u => `<span class="cost-${(by.unit[u.id] || u).cost}" title="${esc(u.name)}">${img((by.unit[u.id] || u).icon, u.name)}</span>`).join('')}</span></span>
    ${c.editor ? '<span class="num ed"><b>Biên tập</b>Chưa có số liệu</span>' : `<span class="num"><b class="${avgClass(c.avg)}">${fmt(c.avg)}</b>Top4 ${pctf(c.top4)}${c.contest ? `<small class="cc-${c.contest.rate >= 35 ? 'hard' : c.contest.rate <= 15 ? 'easy' : 'mid'}" title="${c.contest.rate.toFixed(0)}% số trận có người khác cùng chủ lực">Đụng ${c.contest.rate.toFixed(0)}%</small>` : ''}</span>`}
  </a>`;
}


// ---------- Nhóm Zalo: link đặt ở admin → Chân trang & mùa (ô Zalo); mã QR vẽ ngay trên trình duyệt từ link
const zaloLink = () => { const z = D.site?.social?.zalo || ''; return /^https:\/\/(www\.)?zalo\.me\//.test(z) ? z : ''; };
async function qrInto(el, text) {
  try {
    const { default: qrcode } = await import('/assets/vendor/qrcode.js');
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: 'Mã QR nhóm Zalo' });
  } catch { el.remove(); }
}
function zaloBand() {
  const z = zaloLink(); if (!z) return '';
  setTimeout(() => $$('[data-qr]').forEach(el => qrInto(el, el.dataset.qr)));
  return `<section class="zalo-band">
    <div class="zb-text"><span class="zb-kicker">Cộng đồng MetaCoVN</span><h2>Vào nhóm Zalo nhận meta mỗi bản mới</h2>
      <p>Báo tier list ngay ngày ra bản, hỏi đáp đội hình, lên đồ với người chơi cùng rank. Miễn phí.</p>
      <a class="btn primary" href="${esc(z)}" target="_blank" rel="noopener">Vào nhóm Zalo</a></div>
    <figure class="zb-qr"><div data-qr="${esc(z)}" aria-label="Mã QR nhóm Zalo"></div><figcaption>Quét bằng Zalo</figcaption></figure>
  </section>`;
}

// Khung mời vào server Discord (trang chủ): chỉ hiện khi đã có link mời thật ở admin › Chân trang & mùa.
// Bên phải là ô chat mô phỏng lệnh /doihinh của bot, dùng đúng 3 đội hình mạnh nhất đang hiện trên web.
function discordBand(top) {
  const d = discordLink(); if (!d) return '';
  const rows = (top || []).slice(0, 3).map((c, i) => { const u = by.unit[c.carry] || {};
    return `<li><span class="db-rank">${i + 1}</span><span class="mini-champ cost-${u.cost || 1}">${img(u.icon, u.name)}</span><b>${esc(c.name)}</b><em>TB ${fmt(c.avg)}</em></li>`; }).join('');
  return `<section class="dc-band" aria-label="Server Discord MetaCoVN">
    <div class="db-glow" aria-hidden="true"></div>
    <div class="db-text">
      <span class="db-kicker">${DC_GLYPH}Cộng đồng Discord</span>
      <h2>Vào server Discord <span>MetaCoVN</span></h2>
      <ul class="db-perks">
        <li><i aria-hidden="true">⚡</i><span>Gõ <code>/doihinh</code> <code>/tuong</code> <code>/trangbi</code>, bot trả số liệu kèm ảnh</span></li>
        <li><i aria-hidden="true">🔔</i><span>Báo bản mới, bài mới ở kênh <code>#tin-moi-metacovn</code></span></li>
        <li><i aria-hidden="true">💬</i><span>Hỏi đội hình, khoe top 1 cùng người chơi VN2</span></li>
      </ul>
      <a class="db-btn" href="${esc(d)}" target="_blank" rel="noopener" data-dc-join="band">${DC_GLYPH}Tham gia miễn phí</a>
    </div>
    ${rows ? `<div class="db-demo" aria-hidden="true">
      <div class="db-msg me"><span class="db-av u">B</span><div><b>Bạn</b><span class="db-cmd">/doihinh</span></div></div>
      <div class="db-msg"><span class="db-av"><img src="/assets/brand/icon-192.png" alt=""></span><div><b>MetaCoVN <i>APP</i></b>
        <div class="db-embed"><strong>Top đội hình bản ${esc(pv() || '')}</strong><ol>${rows}</ol></div></div></div>
    </div>` : ''}
  </section>`;
}
// Nút Discord nhỏ cạnh chuông thông báo, hiện ở mọi trang khi có link mời
function dcHeadBtn() {
  const d = discordLink(), top = $('.header-top');
  if (!d || !top || $('#dc-head')) return;
  const a = document.createElement('a');
  a.id = 'dc-head'; a.className = 'dc-head'; a.href = d; a.target = '_blank'; a.rel = 'noopener';
  a.setAttribute('aria-label', 'Vào server Discord MetaCoVN'); a.title = 'Vào server Discord MetaCoVN';
  a.dataset.dcJoin = 'head';
  a.innerHTML = `${DC_GLYPH}<span>Discord</span>`;
  const bell = $('.nt-bell-wrap', top); bell ? top.insertBefore(a, bell) : top.append(a);
  dcEv('head', 'view');
}
// Đếm lượt thấy / lượt bấm nút mời vào Discord (cùng cách đếm với Thống kê: mã ngẫu nhiên trên máy, không đếm máy admin / Do Not Track).
// "Thấy" chỉ ghi 1 lần mỗi ngày mỗi chỗ trên một máy (đỡ tốn lượt ghi); "bấm" ghi mỗi lần bấm.
// Chỉ biết người xem đã bấm nút, không biết họ có vào server thật hay không.
function dcEv(spot, ev) {
  if (typeof trkOff === 'function' && trkOff()) return;
  if (ev === 'view') {
    const seen = ntStore.get('dc-seen') || {}, today = new Date().toDateString();
    if (seen[spot] === today) return;
    seen[spot] = today; ntStore.set('dc-seen', seen);
  }
  const body = JSON.stringify({ s: spot, e: ev, v: trkVid() });
  try { if (!navigator.sendBeacon('/api/hit/dc', new Blob([body], { type: 'text/plain' }))) throw 0; }
  catch { fetch('/api/hit/dc', { method: 'POST', body, keepalive: true }).catch(() => {}); }
}
document.addEventListener('click', e => { const a = e.target.closest('[data-dc-join]'); if (a) dcEv(a.dataset.dcJoin, 'go'); });
// khung Discord ở trang chủ: tính "thấy" khi khung hiện được một nửa trên màn hình
function dcBandWatch() {
  const el = $('.dc-band'); if (!el) return;
  if (!('IntersectionObserver' in window)) { dcEv('band', 'view'); return; }
  const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); dcEv('band', 'view'); } }, { threshold: 0.5 });
  io.observe(el);
}

// Lọc tier list trang chủ theo lối chơi / độ khó
function tierFilter() {
  const bar = $('.tl-filter'); if (!bar) return;
  const tl = bar.closest('.sec-head').nextElementSibling;
  bar.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', bar).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const f = b.dataset.f;
    $$('.comp-card', tl).forEach(c => { c.hidden = !!f && (f === 'easy' ? c.dataset.diff !== 'Dễ' : c.dataset.style !== f); });
    $$('.tl-row', tl).forEach(r => { r.hidden = !$$('.comp-card', r).some(c => !c.hidden); });
  };
}
// ---------- Theo dõi đội hình (lưu trên máy người xem): báo trong chuông khi đội đổi hạng
const follows = () => ntStore.get('follow') || {};
function followBtn(c) {
  const on = !!follows()[c.id];
  return `<button class="btn ghost follow-btn" data-follow="${esc(c.id)}" aria-pressed="${on}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span>${on ? 'Đang theo dõi' : 'Theo dõi'}</span></button>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-follow]'); if (!b) return;
  const f = follows(), id = b.dataset.follow, c = by.comp[id];
  if (f[id]) delete f[id]; else if (c) f[id] = c.tier || '';
  ntStore.set('follow', f);
  const on = !!f[id];
  b.setAttribute('aria-pressed', String(on)); $('span', b).textContent = on ? 'Đang theo dõi' : 'Theo dõi';
  toastMsg(on ? `Đã theo dõi ${c?.name || ''}. Đội đổi hạng sẽ có báo trong chuông.` : 'Đã bỏ theo dõi.');
});
function followPanel() {
  const list = Object.keys(follows()).map(id => by.comp[id]).filter(Boolean);
  if (!list.length) return '';
  return `<div class="sec-head"><h2>Đội Đang Theo Dõi</h2><small class="data-note" style="margin:0">Lưu trên trình duyệt này</small></div><div class="tl-items cards follow-list">${list.map(compCard).join('')}</div>`;
}
// So hạng đã lưu với hạng hiện tại → mục báo trong chuông, rồi lưu hạng mới
function followChanges() {
  const f = follows(), out = [], rank = t => 'SABCD'.indexOf(t);
  const seen = ntStore.get('follow-log') || [];
  for (const [id, old] of Object.entries(f)) {
    const c = by.comp[id]; if (!c || !c.tier || !old || old === c.tier) continue;
    seen.unshift({ id: `fl-${id}-${old}-${c.tier}-${D.meta.updatedAt || ''}`, at: D.meta.updatedAt || Date.now(), up: rank(c.tier) < rank(old), name: c.name, old, now: c.tier, href: `/comps/${id}/` });
    f[id] = c.tier;
  }
  ntStore.set('follow', f); ntStore.set('follow-log', seen.slice(0, 10));
  for (const x of seen.slice(0, 10)) out.push({ id: x.id, at: x.at, tone: x.up ? 'green' : 'red', icon: x.up ? '↑' : '↓', title: `${x.name} ${x.up ? 'lên' : 'tụt'} từ ${x.old} ${x.up ? 'lên' : 'xuống'} ${x.now}`, sub: 'Đội bạn đang theo dõi.', href: x.href });
  return out;
}

function compTierList(comps) {
  return `<div class="tierlist">${[...tierOrder].map(t => { const list = comps.filter(c => c.tier === t); return list.length ? `<div class="tl-row ${t}"><div class="tl-label">${t}</div><div class="tl-items cards">${list.map(compCard).join('')}</div></div>` : ''; }).join('')}</div>`;
}
// Linh Thú trang chủ: nghiêng theo chuột (bồng bềnh, phát sáng, lấp lánh làm bằng CSS)
function legendTilt() {
  const st = $('#legend-stage');
  if (!st || matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(hover: none)').matches) return;
  const hex = st.querySelector('.legend-hex');
  let raf = 0;
  st.onmousemove = e => {
    const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { hex.style.setProperty('--rx', `${(-y * 14).toFixed(2)}deg`); hex.style.setProperty('--ry', `${(x * 16).toFixed(2)}deg`); hex.style.setProperty('--px', `${(x * -10).toFixed(1)}px`); hex.style.setProperty('--py', `${(y * -10).toFixed(1)}px`); });
  };
  st.onmouseleave = () => { ['--rx', '--ry', '--px', '--py'].forEach(k => hex.style.removeProperty(k)); };
}
function pageHome() {
  setTimeout(legendTilt);
  setTimeout(tierFilter);
  setTimeout(dcBandWatch);
  setSeo(SEO().home());
  const traits = D.traits.filter(t => t.comps > 0);
  const topUnits = D.units.filter(u => u.avg != null && (u.tier === 'S' || u.tier === 'A')).sort((a, b) => a.avg - b.avg).slice(0, 12);
  const label = setLabel();
  const dataComps = D.comps.filter(c => !c.editor);
  const best = dataComps.filter(c => c.tier === 'S' || c.tier === 'A').sort((a, b) => a.avg - b.avg);
  const top3 = (best.length >= 3 ? best : [...dataComps].sort((a, b) => a.avg - b.avg)).slice(0, 3);
  // Ảnh lớn ở đầu trang: Linh Thú (ảnh chính thức của Riot) đổi theo ngày; chưa có thì dùng ảnh tướng chủ lực mạnh nhất
  const art = D.meta.art || [];
  const day = Math.floor(Date.now() / 864e5);
  const L = D.meta.artLead || art[day % (art.length || 1)];
  const lead = L ? { src: L.img, alt: L.name, kind: 'legend', chibi: !!L.chibi }
    : (() => { const u = by.unit[top3[0]?.carry]; return { src: u?.tile || u?.icon || null, alt: u?.name || '', kind: 'unit' }; })();
  const styles = [['reroll', 'Reroll', 'Đội hình dùng tướng rẻ lên 3 sao', 'reroll'], ['fast8', 'Lên cấp 8', 'Giữ máu, lên 8 rồi mới roll', 'fast8'], ['fast9', 'Lên cấp 9', 'Lên 9 tìm tướng 5 vàng', 'fast9']]
    .map(([k, t, d, tab]) => ({ k, t, d, tab, c: dataComps.filter(c => c.style?.type === k).sort((a, b) => a.avg - b.avg)[0], n: D.comps.filter(c => c.style?.type === k).length }));
  const topAugs = (D.augments || []).filter(a => a.games >= 20).sort((a, b) => a.avg - b.avg).slice(0, 8);
  const posts = newsPosts().slice(0, 5);
  // Nền banner: ảnh splash (ảnh trong game của Riot) của chủ lực 3 đội hình mạnh nhất
  const heroTiles = [...new Set(top3.map(c => by.unit[c.carry]?.tile).filter(Boolean))].slice(0, 3);
  // Ba thẻ giới thiệu dùng Linh Thú Hiệp Sĩ Cánh Cụt (ảnh Linh Thú chính thức), đổi biến thể theo ngày
  const pengus = art.filter(a => /cánh cụt|pengu/i.test(a.name));
  const pg = i => (pengus.length ? pengus[(day * 3 + i * 7) % pengus.length] : art[(day + i * 11) % (art.length || 1)]);
  const why = [
    ['Số liệu từ trận thật', `${num(D.meta.matches)} trận xếp hạng ${esc((D.meta.tiers || []).map(t => TIER_VN[t] || t).slice(-1)[0] || 'cao')} trở lên của máy chủ ${esc(serverName(D.meta.platform))}, tính lại sau mỗi lần cập nhật.`, '/comps/'],
    ['Theo kịp từng bản vá', `Đang ở bản ${esc(pv() || '–')}. Bản vá mới (kể cả B, C) được nhận tự động, số liệu cũ không trộn vào.`, '/ai-len-ai-xuong/'],
    ['Hướng dẫn bằng tiếng Việt', 'Tướng đầu trận, vị trí, đồ chuẩn và lõi nên chọn cho từng đội hình, do ban biên tập viết.', '/category/huong-dan/'],
  ];
  const heroCard = (c, i) => { const u = by.unit[c.carry] || {}; return `<a class="hero-comp n${i}" href="/comps/${c.id}/"><span class="hx cost-${u.cost || 1}">${img(u.icon, u.name)}</span><span class="hc-txt"><b>${esc(c.name)}</b><small>${tierBox(c.tier, 1)} Vị trí TB <em class="${avgClass(c.avg)}">${fmt(c.avg)}</em></small></span></a>`; };
  return `
  <section class="hero">
    <div class="hero-bg" aria-hidden="true">${heroTiles.map((t, i) => `<span class="hb hb${i}"><img src="${esc(t)}" alt="" loading="${i ? 'lazy' : 'eager'}" onerror="this.remove()"></span>`).join('')}</div>
    <div class="hero-text">
      <span class="eyebrow"><i></i>Bản ${esc(pv() || '–')} · Mùa ${esc(set())}</span>
      ${label ? `<div class="season-mark"><span class="sm-num">${esc(set())}</span><span class="sm-name"><small>Mùa giải</small>${esc(label)}</span></div>` : ''}
      <h1>Meta TFT Mùa ${esc(set())}<span class="sr-only"> – </span><span class="hl">Đội Hình DTCL Mạnh Nhất</span></h1>
      <p>Tier list đội hình, tướng, trang bị và lõi nâng cấp từ trận xếp hạng ${esc((D.meta.tiers || []).map(t => TIER_VN[t] || t).join(', '))} máy chủ ${esc(serverName(D.meta.platform))}, chỉ tính bản mới nhất.</p>
      <div class="hero-cta"><a class="btn primary" href="/comps/">Xem tier list đội hình</a><a class="btn ghost" href="/team-builder/">Team Builder</a><a class="btn ghost" href="/augments/">Lõi nâng cấp</a></div>
      <dl class="stat-strip">
        <div><dt>Bản</dt><dd>${esc(pv() || '–')}</dd></div>
        <div><dt>Trận</dt><dd>${num(D.meta.matches)}</dd></div>
        <div><dt>Đội hình</dt><dd>${D.comps.length}</dd></div>
        <div><dt>Cập nhật</dt><dd>${timeAgo(D.meta.updatedAt)}</dd></div>
      </dl>
    </div>
    <div class="hero-art" aria-hidden="${lead.src ? 'false' : 'true'}">
      <figure class="legend-wrap"><div class="legend-stage" id="legend-stage"><span class="lh-aura"></span>${[...Array(7)].map((_, i) => `<i class="lh-spark s${i}"></i>`).join('')}<div class="legend-hex">${artImg(lead, 'lh-art')}</div><span class="lh-shadow"></span></div>${lead.alt ? `<figcaption class="lh-cap">${lead.kind === 'legend' ? (lead.chibi ? 'Tí Nị mới nhất' : 'Linh Thú mới') : 'Chủ lực mạnh nhất'}<b>${esc(lead.alt)}</b></figcaption>` : ''}</figure>
      <div class="hero-comps">${top3.map(heroCard).join('')}</div>
    </div>
  </section>
  ${art.length ? `<div class="why-row">${why.map(([t, d, h], i) => { const a = pg(i); return `<a class="why-card" href="${h}"><span class="why-pet"><img src="${esc(a?.img || '')}" alt="${esc(a?.name || '')}" loading="lazy" onerror="this.remove()"></span><b>${t}</b><span>${d}</span></a>`; }).join('')}</div>` : ''}
  ${demoFlag()}${dataNote()}
  ${pinned().length ? `<div class="sec-head"><h2>Đề Cử</h2></div><div class="tl-items cards pinned">${pinned().map(compCard).join('')}</div>` : ''}
  ${followPanel()}
  <div class="sec-head"><h2>Tier List Đội Hình</h2><div class="tl-filter" role="group" aria-label="Lọc đội hình">${[['', 'Tất cả'], ['fast9', 'Lên cấp 9'], ['fast8', 'Lên cấp 8'], ['reroll', 'Reroll'], ['easy', 'Dễ chơi']].map(([k, t], i) => `<button data-f="${k}" aria-pressed="${!i}">${t}</button>`).join('')}</div><span class="sec-actions"><button class="btn ghost sm" onclick="__share('tier')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>Tạo ảnh</button><a href="/comps/">Xem chi tiết ›</a></span></div>
  ${D.comps.length ? compTierList(D.comps) : '<div class="panel">Chưa có dữ liệu</div>'}
  ${discordBand(top3)}

  <div class="sec-head"><h2>Chọn Lối Chơi</h2><span class="sec-actions"><small class="data-note" style="margin:0">Tự tính từ cấp cuối trận và số tướng 3 sao</small></span></div>
  <div class="style-cards">${styles.map(s => { const u = s.c && by.unit[s.c.carry]; return `<a class="style-card st-${s.k}" href="/comps/?tab=${s.tab}">
    <span class="sc-art">${u ? artImg({ src: u.tile || u.icon, alt: u.name, kind: 'unit' }) : ''}</span>
    <span class="sc-body"><span class="sc-kicker">${s.n} đội hình</span><b>${s.t}</b><span>${s.d}</span>
    ${s.c ? `<span class="sc-best"><span class="mini-champ cost-${u?.cost || 1}">${img(u?.icon, u?.name)}</span>Mạnh nhất: <em>${esc(s.c.name)}</em> <span class="num ${avgClass(s.c.avg)}">${fmt(s.c.avg)}</span></span>` : '<span class="sc-best">Chưa có đội hình kiểu này</span>'}</span></a>`; }).join('')}</div>

  ${topAugs.length ? `<div class="sec-head"><h2>Lõi Nâng Cấp Mạnh Nhất</h2><a href="/augments/">Xem tất cả lõi ›</a></div>
  <div class="aug-strip">${topAugs.map(a => `<a class="aug-chip" href="/augments/${a.slug}/" title="${esc(a.name)}">${augImg(a)}<span class="ac-name">${esc(a.name)}</span><span class="num ${avgClass(a.avg)}">${fmt(a.avg)}</span></a>`).join('')}</div>` : ''}

  <div class="sec-head"><h2>Bài Viết Mới</h2><a href="/category/${slug(posts[0]?.category || 'tin-tuc')}/">Xem thêm bài viết ›</a></div>
  ${posts.length ? `<div class="post-grid">${postCard(posts[0], true)}<div class="post-side">${posts.slice(1).map(p => postCard(p)).join('')}</div></div>` : '<div class="panel">Chưa có bài viết</div>'}

  ${zaloBand()}
  <div class="sec-head"><h2>Công Cụ</h2></div>
  <div class="tool-cards">
    <a class="tool-card" href="/team-builder/"><span class="tc-ic">${(() => { const u = by.unit[top3[0]?.carry]; return u ? img(u.icon, u.name) : ''; })()}</span><b>Team Builder</b><span>Xếp đội hình trên bàn cờ, xem tộc hệ, copy mã dán vào game.</span></a>
    <a class="tool-card" href="/augments/"><span class="tc-ic aug">${topAugs[0] ? augImg(topAugs[0]) : ''}</span><b>Lõi nâng cấp</b><span>${D.augments[0]?.catalog ? 'Tra cứu hiệu ứng mọi lõi mùa này và lõi nên chọn cho từng đội hình.' : 'Lõi nào giúp về top cao nhất, chọn ở 2-1, 3-2 hay 4-2.'}</span></a>
    <a class="tool-card" href="/ai-len-ai-xuong/"><span class="tc-ic">${(() => { const it = D.items.find(i => i.type === 'completed' && i.tier === 'S') || D.items[0]; return it ? img(it.icon, it.name) : ''; })()}</span><b>Ai lên, ai xuống</b><span>${moverTeaser()}</span></a>
    <a class="tool-card" href="/so-sanh-server/"><span class="tc-ic">${(() => { const t = traits[0]; return t ? img(t.icon, t.name) : ''; })()}</span><b>Meta ${esc(serverName(D.meta.platform))} vs ${esc(serverName(D.meta.comparePlatform || 'kr'))}</b><span>${D.meta.hasRegions ? `Đội hình nào máy chủ ${esc(serverName(D.meta.platform))} chơi khác ${esc(serverName(D.meta.comparePlatform))}.` : 'Sẽ có khi lấy được trận máy chủ so sánh.'}</span></a>
    <a class="tool-card" href="/may-tinh-roll/"><span class="tc-ic ico"><svg viewBox="0 0 24 24"><path d="${ICONS.calc}"/></svg></span><b>Máy tính roll</b><span>Tỉ lệ ra đủ bản lên 2, 3 sao theo cấp và số vàng; vàng cần để lên cấp 8, 9.</span></a>
    <a class="tool-card" href="/tao-tier-list/"><span class="tc-ic ico"><svg viewBox="0 0 24 24"><path d="${ICONS.list}"/></svg></span><b>Tự tạo tier list</b><span>Kéo thả đội hình, tướng vào hạng S đến D rồi tải ảnh đăng Facebook, TikTok.</span></a>
    ${D.meta.hasLeaderboard ? `<a class="tool-card" href="/bang-xep-hang/"><span class="tc-ic ico"><svg viewBox="0 0 24 24"><path d="${ICONS.trophy}"/></svg></span><b>Bảng xếp hạng</b><span>Top Thách Đấu máy chủ Việt Nam và đội hình các cao thủ hay chơi.</span></a>` : ''}
    <a class="tool-card" href="/luyen-tap/"><span class="tc-ic">${(() => { const it = D.items.find(i => i.type === 'component'); return it ? img(it.icon, it.name) : ''; })()}</span><b>Góc luyện tập</b><span>Đố ghép trang bị, đoán tộc hệ cho người mới.</span></a>
  </div>

  <div class="home-bottom">
    <div class="panel"><h3>Tướng Mạnh Nhất</h3><div class="unit-strip">${topUnits.map(u => `<a class="champ" href="/units/${u.slug}/" title="${esc(u.name)}"><span class="img cost-${u.cost}">${img(u.icon, u.name)}</span><span class="name">${esc(u.name)}</span><span class="sub ${avgClass(u.avg)}">${fmt(u.avg)}</span></a>`).join('') || 'Chưa đủ dữ liệu'}</div>
      <p style="margin:12px 0 0"><a href="/units/">Tier list tướng ›</a></p></div>
    <div class="panel"><h3>Đội Hình Theo Tộc Hệ</h3><div class="trait-list">${traits.slice(0, 16).map(t => `<a href="/comps/?trait=${t.id}">${img(t.icon, t.name, 'item-ic')}${esc(t.name)}</a>`).join('')}${traits.length > 16 ? `<a class="tl-more" href="/traits/">+${traits.length - 16} tộc hệ ›</a>` : ''}</div></div>
  </div>`;
}

// ---------- ĐỘI HÌNH
// Độ đụng hàng: % số trận có người khác trong sảnh cũng lấy cùng tướng chủ lực
const contestBadge = c => (c.contest ? `<span class="badge ${c.contest.rate >= 35 ? 'hard' : c.contest.rate <= 15 ? 'easy' : 'mid'}" title="${c.contest.rate.toFixed(0)}% số trận có người khác cùng chủ lực">Đụng hàng ${c.contest.rate.toFixed(0)}%</span>` : '');
function contestPanel(c) {
  const k = c.contest, carry = c.units.find(u => u.carry) || {};
  if (!k) return `<div class="panel"><h3>Độ Đụng Hàng</h3><p style="margin:0">Chưa đủ trận để tính khi có người cùng chơi ${esc(carry.name || 'chủ lực này')}.</p></div>`;
  const diff = k.shared.avg - k.solo.avg;
  const bar = (label, x, cls) => `<div class="cbar"><span>${label}</span><div><i class="${cls}" style="width:${Math.max(4, x.top4)}%"></i></div><b>TB ${fmt(x.avg)} · Top 4 ${pctf(x.top4)}</b><small>${x.games.toLocaleString('vi-VN')} trận</small></div>`;
  return `<div class="panel"><h3>Độ Đụng Hàng</h3>
    <p style="margin:0 0 12px">Trong <b>${k.rate.toFixed(0)}%</b> số trận có người khác trong cùng sảnh cũng lấy <b>${esc(carry.name || '')}</b> làm chủ lực.
    ${diff >= 0.3 ? `Khi bị tranh, vị trí TB tụt <b class="bad">${diff.toFixed(2)}</b> bậc. Nên chuẩn bị sẵn một hướng dự phòng khi chọn đội hình này.` : diff <= -0.1 ? 'Đội hình này vẫn ổn khi bị tranh.' : 'Bị tranh chỉ ảnh hưởng nhẹ.'}</p>
    ${bar('Một mình', k.solo, 'solo')}${bar('Bị tranh', k.shared, 'shared')}
    <p class="note">Số liệu chung từ các trận đã qua, không phải thông tin về sảnh bạn đang chơi.</p></div>`;
}
const shareInfo = () => ({ site: D.meta.siteName || '', host: location.host, set: set(), patch: pv(), sample: sample(), server: serverName(D.meta.platform) });
function openShare(kind, data, title, extra = {}) {
  const box = document.createElement('div');
  box.className = 'modal';
  box.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="x" aria-label="Đóng">✕</button></div>
    <div class="tabs" id="share-fmt">${Object.entries(FORMATS).map(([k, f], i) => `<button data-f="${k}" class="${i ? '' : 'on'}">${esc(f.label)}</button>`).join('')}</div>
    <div class="share-prev"><canvas id="share-canvas"></canvas></div>
    <p class="note" id="share-note">Đang vẽ ảnh…</p>
    <div class="modal-actions"><button class="btn primary" id="share-dl">Tải ảnh</button><button class="btn ghost" id="share-go" hidden>Chia sẻ</button></div></div>`;
  document.body.appendChild(box);
  const cv = $('#share-canvas', box), note = $('#share-note', box);
  let fmtKey = 'doc';
  const fname = () => `${slug(title)}-${fmtKey}.png`;
  const draw = async () => {
    note.textContent = 'Đang vẽ ảnh…';
    const okImg = await renderShare(kind, cv, data, { ...shareInfo(), ...extra }, fmtKey);
    note.textContent = okImg ? 'Ảnh đã sẵn sàng.' : 'Không tải được hình tướng nên ảnh dùng chữ cái thay hình.';
  };
  const blob = () => new Promise(r => cv.toBlob(r, 'image/png'));
  $('#share-dl', box).onclick = async () => { const b = await blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fname(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const go = $('#share-go', box);
  if (navigator.canShare) {
    go.hidden = false;
    go.onclick = async () => { const f = new File([await blob()], fname(), { type: 'image/png' }); if (navigator.canShare({ files: [f] })) navigator.share({ files: [f], title, text: `${title} – ${location.href}` }).catch(() => {}); };
  }
  $$('#share-fmt button', box).forEach(b => b.onclick = () => { fmtKey = b.dataset.f; $$('#share-fmt button', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
  const close = () => box.remove();
  $('.x', box).onclick = close; box.onclick = e => { if (e.target === box) close(); };
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  draw();
}
window.__share = (kind, id) => {
  if (kind === 'comp') { const c = by.comp[id]; if (c) openShare('comp', c, c.name); }
  else openShare('tier', D.comps, `Tier list đội hình Mùa ${set()}`);
};

function compRow(c) {
  return `<div class="comp ${c.tier}" data-id="${c.id}">
    <div class="tierbox">${tierBox(c.tier)}</div>
    <div class="body">
      <div class="head"><h3>${tierBox(c.tier, 1)}<a href="/comps/${c.id}/">${esc(c.name)}</a></h3>
        <div class="traits">${c.traits.map(traitChip).join('')}</div>
        <div class="meta">${c.coreAug ? `<a class="badge core-aug${needAug(c) ? ' need' : ''}" href="${augHref(c.coreAug)}" title="${needAug(c) ? `Chỉ đánh khi có lõi ${esc(c.coreAug.name)}` : `Đánh theo lõi ${esc(c.coreAug.name)}`}">${augImg(c.coreAug)}<span>${needAug(c) ? 'Chỉ khi có lõi ' : ''}${esc(c.coreAug.name)}</span></a>` : ''}${c.editor ? '<span class="badge editor" title="Đội hình do ban biên tập soạn tay, chưa có số liệu trận">Biên tập</span>' : ''}${(D.site.pinned || []).includes(c.id) ? '<span class="badge pin">Đề cử</span>' : ''}${styleBadge(c)}${diffBadge(c.difficulty)}${contestBadge(c)}</div></div>
      <div class="board">${c.units.map(u => champ(u, { star: u.star, items: u.items, carry: u.carry, flex: u.flex, rate: u.rate })).join('')}</div>
    </div>
    ${c.editor ? `<div class="side ed-side"><div><b>Chưa có số liệu</b>Đội hình do ban biên tập soạn</div>${c.dataMatch && by.comp[c.dataMatch] ? `<a href="/comps/${esc(c.dataMatch)}/">Xem số liệu đội gần giống ›</a>` : ''}</div>` : `<div class="side">
      <div><b class="${avgClass(c.avg)}">${fmt(c.avg)}</b>Vị trí TB</div>
      <div><b>${pctf(c.top4)}</b>Top 4</div>
      <div><b>${pctf(c.win)}</b>Top 1</div>
      <div><b>${pctf(c.pick)}</b>${c.games.toLocaleString('vi-VN')} trận</div>
      <div class="mini">${miniDist(c.placements)}</div>
    </div>`}
    <button class="toggle" aria-label="Mở rộng">⌄</button>
    <div class="detail">${deployPanel(c)}<p class="dp-more"><a href="/comps/${c.id}/">${c.editor ? 'Xem chi tiết đội hình: trang bị, lối chơi, hướng dẫn ›' : 'Xem chi tiết đội hình: phân tích trang bị, lối chơi, phân bố thứ hạng ›'}</a></p></div>
  </div>`;
}

function pageComps(q) {
  setSeo(SEO().comps());
  const traitsInComps = D.traits.filter(t => t.comps > 0);
  setTimeout(() => {
    let tab = ['all', 'reroll', 'fast8', 'fast9', 'core', 'solo'].includes(q.get('tab')) ? q.get('tab') : 'all', trait = q.get('trait') || '';
    const list = $('#comp-list');
    const draw = () => {
      const rows = D.comps.filter(c => (tab === 'all' || (tab === 'solo' ? c.contest && c.contest.rate <= 20 : c.tags.includes(tab))) && (!trait || c.traits.some(t => t.id === trait)));
      list.innerHTML = ([...tierOrder].map(t => { const g = rows.filter(c => c.tier === t); return g.length ? `<div class="tier-head"><span class="tier ${t}">${t}</span><h2>Hạng ${t}</h2><small>${g.length} đội hình</small></div>${g.map(compRow).join('')}` : ''; }).join('')
        + rows.filter(c => !tierOrder.includes(c.tier)).map(compRow).join('')) || '<div class="panel">Không có đội hình phù hợp.</div>';
      const u = new URL(location.href); u.searchParams.delete('tab'); u.searchParams.delete('trait');
      if (tab !== 'all') u.searchParams.set('tab', tab); if (trait) u.searchParams.set('trait', trait);
      history.replaceState(null, '', u.pathname + u.search);
    };
    $$('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('.tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    const sel = $('#trait-sel'); sel.value = trait; sel.onchange = () => { trait = sel.value; draw(); };
    draw();
  });
  return `${crumb([['Đội Hình DTCL']])}
  <h1>${esc(SEO().comps().h1)}</h1>
  <p class="intro">Tổng hợp top đội hình DTCL mạnh nhất mùa ${esc(set())} phiên bản ${esc(pv())}, tính từ ${sample()} xếp hạng cao thủ. Nhấn vào tên từng đội hình để xem chi tiết cách lên đồ và phân bố thứ hạng.</p>
  ${demoFlag()}${dataNote()}
  <div class="toolbar"><span class="pill">Patch ${esc(pv())}</span><span class="pill">Cập nhật lần cuối: ${timeAgo(D.meta.updatedAt)}</span>
    <select id="trait-sel"><option value="">Đội Hình Tiêu Biểu</option>${traitsInComps.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
  <div class="tabs"><button data-t="all">Tất Cả</button><button data-t="reroll">Reroll</button><button data-t="fast8">Fast 8</button><button data-t="fast9">Fast 9</button>${D.comps.some(c => c.coreAug) ? '<button data-t="core" title="Đội hình đánh theo một lõi nâng cấp">Lõi</button>' : ''}<button data-t="solo" title="Đội hình ít khi bị người khác tranh chủ lực">Ít đụng hàng</button></div>
  <button class="btn ghost sm share-btn" onclick="__share('tier')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>Tạo ảnh tier list</button>
  ${pinned().length ? `<div class="tier-head"><span class="tier pin"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/></svg></span><h2>Đề Cử</h2><small>Do ban biên tập chọn</small></div>${pinned().map(compRow).join('')}` : ''}
  <div id="comp-list"></div>`;
}

function pageComp(id) {
  const c = by.comp[id];
  if (!c) return page404();
  setSeo(SEO().comp(c));
  const carry = c.units.find(u => u.carry);
  const related = (c.related || []).map(r => by.comp[r]).filter(Boolean);
  return `${crumb([['Đội Hình DTCL', '/comps/'], [esc(c.name)]])}
  ${c.editor ? `<div class="h1-row"><h1>${esc(c.name)}</h1><span class="h1-actions">${copyBtn(c, 'primary')}<a class="btn ghost" href="/team-builder/?comp=${encodeURIComponent(c.id)}">Team Builder</a><button class="btn ghost" onclick="__share('comp','${esc(c.id)}')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>Tạo ảnh chia sẻ</button></span></div>` : compHero(c, `<span class="h1-actions">${copyBtn(c, 'primary')}${followBtn(c)}<a class="btn ghost" href="/team-builder/?comp=${encodeURIComponent(c.id)}">Team Builder</a><button class="btn ghost" onclick="__share('comp','${esc(c.id)}')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>Tạo ảnh chia sẻ</button></span>`)}
  ${c.editor ? `<p class="intro">Cập nhật lần cuối: ${dateVN(D.meta.updatedAt)} · Bản ${esc(pv())}</p>` : ''}
  ${needAugWarn(c)}
  ${c.editor ? editorNote(c) : `${demoFlag()}${dataNote(`Đội hình này: <b>${num(c.games)} trận</b>`)}`}
  <h2 class="sec-h">Triển Khai Đội Hình</h2>
  <div id="comp-list" class="comp-detail">${compRow(c).replace('class="comp ', 'class="comp open solo-detail ')}</div>
  ${guidePanel(c)}
  <h2 class="sec-h">Phân Tích Trang Bị</h2>
  ${itemAnalysis(c).replace('<h3>Phân Tích Trang Bị</h3>', '')}
  ${tipsPanel(c)}
  ${c.editor ? `<div class="grid2">${stylePanel(c)}<div class="panel"><h3>Tộc Hệ</h3><div class="traits" style="gap:8px">${c.traits.map(t => `${traitChip(t)} <span style="margin-right:8px">${esc(t.name)}</span>`).join('')}</div>
      <p style="margin-top:14px">Chủ lực: ${carry ? `<a href="${unitHref(carry)}"><b>${esc(carry.name)}</b></a>` : '–'} · Độ khó: ${diffBadge(c.difficulty)}</p></div></div>` : `
  <h2 class="sec-h">Số Liệu</h2>
  ${buildPanel(c)}
  <div class="grid2">
    <div class="panel"><h3>Phân Bố Thứ Hạng</h3>${distChart(c.placements)}</div>
    <div class="panel"><h3>Tộc Hệ</h3><div class="traits" style="gap:8px">${c.traits.map(t => `${traitChip(t)} <span style="margin-right:8px">${esc(t.name)}</span>`).join('')}</div>
      <p style="margin-top:14px">Chủ lực: ${carry ? `<a href="${unitHref(carry)}"><b>${esc(carry.name)}</b></a>` : '–'} · Cấp độ phổ biến: <b>Lv ${c.level}</b> · Độ khó: ${diffBadge(c.difficulty)}</p></div>
  </div>
  <div class="grid2">${stylePanel(c)}${compAugPanel(c) || `<div class="panel"><h3>Lõi Nâng Cấp Hợp Nhất</h3><p>Chưa đủ trận có lõi nâng cấp cho đội hình này.</p></div>`}</div>
  ${contestPanel(c)}
  ${histPanel('comps', c.id, c.name)}`}
  ${related.length ? `<h2 class="sec-h">Đội Hình Liên Quan</h2>${related.map(compRow).join('')}` : ''}`;
}


// ---------- Đầu trang chi tiết đội hình: hạng, nhãn, 5 ô số có so sánh
function compHero(c, acts = '') {
  const pool = D.comps.filter(x => !x.editor && x.games >= 100).sort((a, b) => a.avg - b.avg);
  const rank = pool.indexOf(c) + 1;
  const ct = c.contest, drop = ct?.solo && ct?.shared ? ct.shared.avg - ct.solo.avg : null;
  const boards = D.meta.boards || 0;
  const cell = (label, val, sub, cls = '') => `<div class="ch-kpi"><span>${label}</span><b>${val}</b><small class="${cls}">${sub}</small></div>`;
  const tags = [c.style?.label, c.difficulty ? `Độ khó: ${c.difficulty}` : '', c.traits.filter(t => t.style >= 2).slice(0, 5).map(t => `${t.num} ${t.name}`).join(' · ')].filter(Boolean);
  return `<section class="ch">
    <div class="ch-top">
      <span class="ch-tier t-${esc(c.tier || 'C')}">${esc(c.tier || '–')}</span>
      <div class="ch-title"><h1>${esc(c.name)}</h1>
        <div class="ch-tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}<span class="ch-tag-line">Bản ${esc(pv())} · ${num(c.games)} trận ${esc(((D.meta.tiers || []).map(t => TIER_VN[t] || t).slice(-1)[0]) || 'cao')}+</span></div></div>
      ${acts}
    </div>
    <div class="ch-kpis">
      ${cell('Vị trí trung bình', fmt(c.avg), rank ? (rank === 1 ? `Tốt nhất trong ${pool.length} đội nhiều trận` : `Hạng ${rank} / ${pool.length} đội nhiều trận`) : 'Chưa đủ 100 trận để xếp hạng', rank && rank <= 3 ? 'good' : '')}
      ${cell('Top 4', pctf(c.top4), c.top4 >= 50 ? `+${(c.top4 - 50).toFixed(1)} điểm so với mức 50%` : `Dưới mức 50% chung`, c.top4 >= 60 ? 'good' : c.top4 < 50 ? 'bad' : '')}
      ${cell('Top 1', pctf(c.win), c.win > 0 ? `Cứ khoảng ${Math.max(1, Math.round(100 / c.win))} trận về nhất 1 lần` : 'Chưa có trận về nhất', c.win >= 20 ? 'good' : '')}
      ${cell('Tỉ lệ chọn', pctf(c.pick), boards ? `${num(c.games)} / ${num(boards)} đội` : `${num(c.games)} trận`)}
      ${ct ? cell('Đụng hàng', `${ct.rate.toFixed(1)}%`, drop == null ? 'Số trận có người cùng chủ lực' : drop > 0.05 ? `Tụt ${drop.toFixed(2)} bậc khi bị tranh` : 'Bị tranh vẫn giữ được phong độ', drop > 0.4 ? 'bad' : drop != null && drop <= 0.05 ? 'good' : '') : cell('Số trận', num(c.games), 'Trong bản hiện tại')}
    </div>
  </section>`;
}
// Bộ đồ cho chủ lực: bộ 3 món tốt nhất (đủ trận) và món lẻ tốt nhất, lấy từ số liệu của tướng
function buildPanel(c) {
  const holders = c.units.filter(u => u.items?.length).slice(0, 3).map(u => by.unit[u.id]).filter(Boolean);
  const rows = [];
  for (const u of holders) {
    const bs = (u.builds || []).filter(b => b.games >= 10).sort((a, b) => a.avg - b.avg).slice(0, 2);
    for (const b of bs) rows.push({ u, items: b.items, avg: b.avg, games: b.games, kind: 'Bộ 3 món' });
    const one = (u.items || []).filter(i => i.games >= 40).sort((a, b) => a.avg - b.avg).slice(0, 2);
    for (const i of one) rows.push({ u, items: [i], avg: i.avg, games: i.games, kind: 'Một món' });
  }
  if (!rows.length) return '';
  const lo = Math.min(...rows.map(r => r.avg)), hi = Math.max(...rows.map(r => r.u.avg), ...rows.map(r => r.avg));
  rows.sort((a, b) => a.avg - b.avg).splice(7);
  return `<div class="panel bp"><div class="bp-h"><h3>Bộ Đồ Cho Chủ Lực</h3><small>Xếp theo vị trí trung bình khi tướng cầm đồ đó (mọi đội hình). Bộ 3 món tính từ 10 trận, món lẻ từ 40 trận.</small></div>
    <div class="bp-rows">${rows.map(r => { const d = r.avg - r.u.avg; return `<div class="bp-row">
      <span class="bp-u">${champ(r.u, { showName: false })}<b>${esc(r.u.name)}</b></span>
      <span class="bp-it">${r.items.map(i => itemIcon(i)).join('')}<small>${r.items.length === 1 ? esc(r.items[0].name) : r.kind}</small></span>
      <span class="bp-bar"><i style="width:${Math.max(6, Math.round((hi + 0.3 - r.avg) / (hi + 0.3 - lo + 0.3) * 100))}%" class="${d < -0.3 ? 'good' : ''}"></i></span>
      <b class="num ${avgClass(r.avg)}">${fmt(r.avg)}</b>
      <small class="bp-d ${d < 0 ? 'good' : 'bad'}">${d < 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(2)} so với ${esc(r.u.name)} nói chung</small>
      <small class="bp-g">${num(r.games)} trận</small></div>`; }).join('')}</div></div>`;
}

// ---------- Biểu đồ qua các bản (tải history.json khi cần)
let histP = null;
const getHistory = () => histP ||= fetch('/data/history.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
function histChart(H, pts) {
  const W = 640, Hh = 220, L = 40, R = 46, T = 16, B = 34, n = H.patches.length;
  const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
  const avgs = pts.map(p => p[2]), lo = Math.max(1, Math.floor(Math.min(...avgs) - 0.3)), hi = Math.min(8, Math.ceil(Math.max(...avgs) + 0.3));
  const y = v => T + (v - lo) / (hi - lo || 1) * (Hh - T - B); // vị trí 1 ở trên
  const pmax = Math.max(...pts.map(p => p[1])) * 1.15 || 1, bw = Math.min(34, (W - L - R) / n * 0.5);
  const yb = v => Hh - B - v / pmax * (Hh - T - B) * 0.55;
  const grid = []; for (let v = lo; v <= hi; v += (hi - lo > 3 ? 1 : 0.5)) grid.push(v);
  return `<svg class="hist-svg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Vị trí trung bình và tỉ lệ chọn qua các bản">
    ${grid.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="hg"/><text x="${L - 8}" y="${y(v) + 4}" class="hl" text-anchor="end">${v}</text>`).join('')}
    ${pts.map(p => `<rect x="${x(p[0]) - bw / 2}" y="${yb(p[1])}" width="${bw}" height="${Hh - B - yb(p[1])}" rx="3" class="hb"><title>Tỉ lệ chọn ${p[1]}%</title></rect><text x="${x(p[0])}" y="${yb(p[1]) - 5}" class="hl hbl" text-anchor="middle">${p[1]}%</text>`).join('')}
    <polyline points="${pts.map(p => `${x(p[0])},${y(p[2])}`).join(' ')}" class="hline"/>
    ${pts.map(p => `<circle cx="${x(p[0])}" cy="${y(p[2])}" r="5" class="hdot"><title>Bản ${esc(H.patches[p[0]].label)}: vị trí TB ${p[2]}, top 4 ${p[3]}%, ${p[4]} trận</title></circle><text x="${x(p[0])}" y="${y(p[2]) - 10}" class="hv" text-anchor="middle">${p[2].toFixed(2)}</text>`).join('')}
    ${H.patches.map((p, i) => `<text x="${x(i)}" y="${Hh - 10}" class="hx" text-anchor="middle">${esc(p.label)}</text>`).join('')}
  </svg>`;
}
function histPanel(kind, id, name) {
  const box = `hist-${kind}-${String(id).replace(/[^\w-]/g, '')}`;
  getHistory().then(H => {
    const el = document.getElementById(box); if (!el) return;
    const pts = H?.[kind]?.[id];
    if (!pts) { el.remove(); return; }
    const a = pts[0], b = pts[pts.length - 1], d = b[2] - a[2];
    el.innerHTML = `<h3>${esc(name)} Qua Các Bản</h3>
      <div class="hist-legend"><span><i class="lg-line"></i>Vị trí trung bình (càng cao càng tốt)</span><span><i class="lg-bar"></i>Tỉ lệ chọn</span></div>
      ${histChart(H, pts)}
      <p class="note">Từ bản ${esc(H.patches[a[0]].label)} đến ${esc(H.patches[b[0]].label)}: vị trí trung bình ${Math.abs(d) < 0.05 ? 'gần như không đổi' : d < 0 ? `tốt lên <b class="good">${Math.abs(d).toFixed(2)}</b> bậc` : `tụt <b class="bad">${d.toFixed(2)}</b> bậc`}, tỉ lệ chọn từ ${a[1]}% thành ${b[1]}%. Chỉ tính các bản có đủ trận.</p>`;
    el.hidden = false;
  });
  return `<div class="panel hist-panel" id="${box}" hidden></div>`;
}

// ---------- TƯỚNG
function pageUnits() {
  setSeo(SEO().units());
  const costs = [...new Set(D.units.map(u => u.cost))].sort((a, b) => a - b);
  setTimeout(() => {
    const st = { q: '', cost: new Set(), tier: new Set() };
    const el = $('#units-table');
    const cols = [
      { key: 'name', label: 'Tướng', w: '24%', render: u => `<a class="uname" href="/units/${u.slug}/" data-tip="unit:${esc(u.id)}"><span class="img cost-${u.cost}">${img(u.icon, u.name)}${lockMark(u)}</span>${esc(u.name)}</a>` },
      { key: 'tier', label: 'Tier', render: u => tierBox(u.tier, 1), sort: u => (u.tier ? 'SABCD'.indexOf(u.tier) : null) },
      { key: 'cost', label: 'Cost', render: u => `<b class="costc-${u.cost}">${u.cost}</b>` },
      { key: 'traits', label: 'Hệ/Tộc', nosort: true, cls: 'hide-sm', render: u => traitText(u.traits) },
      { key: 'avg', label: 'Vị trí TB', render: u => `<span class="num ${avgClass(u.avg)}">${fmt(u.avg)}</span>` },
      { key: 'top4', label: 'Top 4', defAsc: false, render: u => `<span class="num">${pctf(u.top4)}</span>` },
      { key: 'win', label: 'Top 1', defAsc: false, cls: 'hide-sm', render: u => `<span class="num">${pctf(u.win)}</span>` },
      { key: 'pick', label: 'Tỉ lệ chọn', defAsc: false, render: u => `<span class="num">${pctf(u.pick)}</span>` },
      { key: 'games', label: 'Số trận', defAsc: false, cls: 'hide-sm', render: u => `<span class="num">${(u.games || 0).toLocaleString('vi-VN')}</span>` },
    ];
    let view = new URL(location.href).searchParams.get('view') === 'table' ? 'table' : 'tier';
    const draw = () => {
      const q = slug(st.q);
      const rows = D.units.filter(u => (!q || slug(u.name).includes(q) || u.traits.some(t => slug(t.name).includes(q)))
        && (!st.cost.size || st.cost.has(u.cost)) && (!st.tier.size || st.tier.has(u.tier)));
      if (view === 'table') return sortableTable(el, rows, cols, 'tier');
      el.innerHTML = `<div class="tierlist">${[...tierOrder].map(t => { const g = rows.filter(u => u.tier === t).sort((a, b) => (a.cost - b.cost) || (a.avg - b.avg)); return g.length ? `<div class="tl-row ${t}"><div class="tl-label">${t}</div><div class="tl-items">${g.map(u => `<a class="champ${unlockOf(u) ? ' locked' : ''}" href="/units/${u.slug}/" data-tip="unit:${esc(u.id)}" aria-label="${esc(u.name)} · TB ${fmt(u.avg)}"><span class="img cost-${u.cost}">${img(u.icon, u.name)}${lockMark(u)}</span><span class="name">${esc(u.name)}</span><span class="sub ${avgClass(u.avg)}">${fmt(u.avg)}</span></a>`).join('')}</div></div>` : ''; }).join('')}</div>`
        + (rows.some(u => !u.tier) ? `<p style="margin-top:12px;font-size:12.5px">${rows.filter(u => !u.tier).length} tướng chưa đủ trận để xếp hạng, xem ở <a href="/units/?view=table">bảng số liệu</a>.</p>` : '');
    };
    $$('#unit-view button').forEach(b => { b.classList.toggle('on', b.dataset.v === view); b.onclick = () => { view = b.dataset.v; $$('#unit-view button').forEach(x => x.classList.toggle('on', x === b)); history.replaceState(null, '', view === 'table' ? '/units/?view=table' : '/units/'); draw(); }; });
    $('#f-q').oninput = e => { st.q = e.target.value; draw(); };
    $$('.chip').forEach(ch => ch.onclick = () => {
      const s = st[ch.dataset.f], v = ch.dataset.f === 'cost' ? +ch.dataset.v : ch.dataset.v;
      s.has(v) ? s.delete(v) : s.add(v); ch.classList.toggle('on'); draw();
    });
    $('#f-reset').onclick = () => { st.q = ''; st.cost.clear(); st.tier.clear(); $('#f-q').value = ''; $$('.chip').forEach(c => c.classList.remove('on')); draw(); };
    draw();
  });
  return `${crumb([['Tướng DTCL']])}
  <h1>${esc(SEO().units().h1)}</h1>
  <p class="intro">Tổng hợp các tướng DTCL mùa ${esc(set())} kèm thống kê bản ${esc(pv())} (${sample()}). Nhấp vào từng tướng để xem trang bị chuẩn và đội hình tối ưu.</p>
  ${demoFlag()}${dataNote()}
  <div class="with-sidebar"><div>
    <table class="filters">
      <tr><th>Tìm Kiếm</th><td><input id="f-q" placeholder="Tìm kiếm tướng hoặc tộc hệ"></td></tr>
      <tr><th>Vàng</th><td>${costs.map(c => `<span class="chip costc-${c}" data-f="cost" data-v="${c}">${c}</span>`).join('')}</td></tr>
      <tr><th>Tier</th><td>${['S', 'A', 'B', 'C', 'D'].map(t => `<span class="chip" data-f="tier" data-v="${t}">${t}</span>`).join('')}</td></tr>
      <tr><th></th><td><button class="reset" id="f-reset">Xoá bộ lọc</button></td></tr>
    </table>
    <div class="tabs" id="unit-view"><button data-v="tier">Tier list</button><button data-v="table">Bảng số liệu</button></div>
    <div id="units-table"></div>
  </div>${sidebar()}</div>`;
}

function pageUnit(s) {
  const u = by.unitSlug[s];
  if (!u) return page404();
  setSeo(SEO().unit(u));
  const st = u.stats || {};
  const comps = (u.comps || []).map(id => by.comp[id]).filter(Boolean);
  const topItems = u.items.slice(0, 5);
  const traits = u.traits.map(t => by.trait[t.id] || t);
  const as = v => (v == null ? '–' : Array.isArray(v) ? v.join('/') : (Math.round(v * 100) / 100));
  return `${crumb([['Tướng DTCL', '/units/'], [esc(u.name)]])}
  <h1>${esc(u.name)} DTCL Mùa ${esc(set())} – Build / Đội Hình / Lên Đồ</h1>
  <p class="intro">Thông tin ${esc(u.name)} DTCL mùa ${esc(set())} mới nhất: lên đồ chuẩn và đội hình ${esc(u.name)} mạnh nhất theo dữ liệu bản ${esc(pv())}.</p>
  ${demoFlag()}${dataNote(`${esc(u.name)}: <b>${num(u.games)} trận</b>`)}
  <div class="unit-hero">
    <div>
      <div class="unit-card">
        <div class="art cost-${u.cost}" style="border-color:var(--c${u.cost})">${img(u.tile || u.icon, u.name)}
          <div class="cap"><b>${esc(u.name)}</b><div class="traits" style="margin-top:4px">${traits.map(t => `<a class="trait" href="${traitHref(t)}">${img(t.icon, t.name)}${esc(t.name)}</a>`).join('')}</div></div></div>
        <ul class="kv">
          <li>Giá <b class="costc-${u.cost}">${u.cost}</b></li>
          <li>Mana <b>${st.initialMana ?? 0}/${st.mana ?? '–'}</b></li>
          <li>Máu <b>${st.hp ? [1, 1.8, 3.24].map(m => Math.round(st.hp * m)).join('/') : '–'}</b></li>
          <li>Sát thương <b>${st.ad ? [1, 1.5, 2.25].map(m => Math.round(st.ad * m)).join('/') : '–'}</b></li>
          <li>Tốc độ đánh <b>${as(st.as)}</b></li>
          <li>Tầm đánh <b>${st.range ?? '–'}</b></li>
          <li>Giáp <b>${st.armor ?? '–'}</b></li>
          <li>Kháng Phép <b>${st.mr ?? '–'}</b></li>
        </ul>
        ${u.ability?.name ? `<div class="ability"><h3>Kỹ Năng: ${esc(u.ability.name)}</h3>${esc(String(u.ability.desc).replace(/\\n/g, '\n'))}</div>` : ''}
      </div>
      ${unlockPanel(u)}
    </div>
    <div>
      ${statCards(u)}
      <div class="panel"><h3>Trang Bị Hàng Đầu</h3><div class="item-row">${topItems.map(it => itemIcon(it)).join('') || 'Chưa đủ dữ liệu'}</div>
        ${topItems.length ? `<p>Trang bị ${esc(u.name)} TFT mùa ${esc(set())} tốt nhất gồm: ${topItems.map(it => `<a href="${itemHref(it)}">${esc(it.name)}</a>`).join(', ')}.</p>` : ''}</div>
      <div class="panel"><h3>Lên Đồ ${esc(u.name)}</h3>
        <div class="table-wrap"><table class="data"><thead><tr><th>Trang Bị</th><th>Vị Trí TB</th><th>Top 4</th><th>Tỉ Lệ Chọn</th></tr></thead><tbody>
        ${u.builds.map(b => `<tr><td><span class="item-row">${b.items.map(it => itemIcon(it)).join('')}</span></td><td class="num ${avgClass(b.avg)}">${fmt(b.avg)}</td><td class="num">${pctf(b.top4)}</td><td class="num">${pctf(b.pick)}</td></tr>`).join('') || '<tr><td colspan="4">Chưa đủ dữ liệu</td></tr>'}
        </tbody></table></div></div>
      <div class="panel"><h3>Phân Bố Thứ Hạng</h3>${distChart(u.placements)}</div>
      <div class="panel"><h3>Trang Bị Riêng Lẻ</h3><div class="table-wrap"><table class="data"><thead><tr><th>Trang bị</th><th>Vị Trí TB</th><th>Tỉ lệ cầm</th><th>Số lần</th></tr></thead><tbody>
        ${u.items.map(it => `<tr><td><a class="uname" href="${itemHref(it)}">${img(it.icon, it.name, 'item-ic')} ${esc(it.name)}</a></td><td class="num ${avgClass(it.avg)}">${fmt(it.avg)}</td><td class="num">${pctf(it.pick)}</td><td class="num">${it.games}</td></tr>`).join('')}
      </tbody></table></div></div>
    </div>
  </div>
  ${histPanel('units', u.slug, u.name)}
  <h2 style="margin-top:20px">Đội Hình ${esc(u.name)}</h2>
  ${comps.map(compRow).join('') || '<div class="panel">Chưa có đội hình nổi bật chứa tướng này.</div>'}
  <h2 style="margin-top:20px">Hệ/Tộc ${esc(u.name)}</h2>
  <div class="grid2">${traits.map(traitPanel).join('')}</div>`;
}

function traitPanel(t) {
  return `<div class="panel"><h3><a href="${traitHref(t)}" style="color:#fff">${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</a></h3>
    ${t.desc ? `<p style="white-space:pre-line">${esc(String(t.desc).replace(/\\n/g, '\n'))}</p>` : ''}
    ${(t.breakpoints || []).length ? `<div class="traits">${t.breakpoints.filter((b, i, a) => a.findIndex(x => x.min === b.min) === i).map(b => `<span class="trait s${b.style}">${b.min} tướng</span>`).join('')}</div>` : ''}
    ${t.games ? `<p style="margin:10px 0 0;font-size:12.5px">Kích hoạt trong ${pctf(t.pick)} đội · Vị trí TB ${fmt(t.avg)} · Top 4 ${pctf(t.top4)}</p>` : ''}</div>`;
}

// ---------- TRANG BỊ
const ITEM_GROUPS = [['completed', 'Trang Bị Thường'], ['emblem', 'Trang Bị Ấn'], ['artifact', 'Trang Bị Tạo Tác'], ['radiant', 'Trang Bị Ánh Sáng'], ['support', 'Trang Bị Hỗ Trợ'], ['trait', 'Trang Bị Tộc Hệ'], ['component', 'Trang Bị Thành Phần']];
function pageItems(q) {
  setSeo(SEO().items());
  const view = q.get('view') === 'table' ? 'table' : 'grid';
  if (view === 'table') setTimeout(() => {
    let type = 'completed';
    const el = $('#items-table');
    const cols = [
      { key: 'name', label: 'Trang bị', render: it => `<a class="uname" href="/items/${it.slug}/">${img(it.icon, it.name, 'item-ic')} ${esc(it.name)}</a>` },
      { key: 'tier', label: 'Tier', render: it => tierBox(it.tier, 1), sort: it => 'SABCD'.indexOf(it.tier) },
      { key: 'avg', label: 'Vị trí TB', render: it => `<span class="num ${avgClass(it.avg)}">${fmt(it.avg)}</span>` },
      { key: 'top4', label: 'Top 4', defAsc: false, render: it => `<span class="num">${pctf(it.top4)}</span>` },
      { key: 'win', label: 'Top 1', defAsc: false, render: it => `<span class="num">${pctf(it.win)}</span>` },
      { key: 'games', label: 'Số lần', defAsc: false, render: it => `<span class="num">${it.games.toLocaleString('vi-VN')}</span>` },
      { key: 'holders', label: 'Tướng cầm tốt nhất', nosort: true, cls: 'hide-sm', render: it => `<span class="item-row">${it.holders.slice(0, 4).map(h => champ(h, { showName: false })).join('')}</span>` },
    ];
    const draw = () => sortableTable(el, D.items.filter(i => i.type === type), cols, 'avg');
    $$('.tabs button').forEach(b => b.onclick = () => { type = b.dataset.t; $$('.tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
    draw();
  });
  return `<h1 class="title-center">Danh Sách Trang Bị DTCL Mùa ${esc(set())}</h1>
  <p class="intro">Tổng hợp tất cả trang bị DTCL mùa ${esc(set())} xuất hiện trong ${sample()}. Nhấp vào từng trang bị để xem công thức, chỉ số và tướng cầm hiệu quả nhất.</p>
  ${demoFlag()}${dataNote()}
  <div class="tabs"><a href="/items/" class="${view === 'grid' ? 'on' : ''}" style="padding:6px 14px">Danh sách</a><a href="/items/?view=table" class="${view === 'table' ? 'on' : ''}" style="padding:6px 14px">Bảng thống kê</a></div>
  ${view === 'grid'
    ? ITEM_GROUPS.map(([t, label]) => { const list = D.items.filter(i => i.type === t).sort((a, b) => a.name.localeCompare(b.name, 'vi')); return list.length ? `<div class="panel"><h3>${label}</h3><div class="items-grid">${list.map(it => `<a href="/items/${it.slug}/">${img(it.icon, it.name)}${esc(it.name)}</a>`).join('')}</div></div>` : ''; }).join('')
    : `<div class="tabs">${ITEM_GROUPS.filter(([t]) => D.items.some(i => i.type === t)).map(([t, l], i) => `<button data-t="${t}" class="${i ? '' : 'on'}">${l.replace('Trang Bị ', '')}</button>`).join('')}</div><div id="items-table"></div>`}`;
}

function pageItem(s) {
  const it = by.itemSlug[s];
  if (!it) return page404();
  setSeo(SEO().item(it));
  return `${crumb([['Trang Bị', '/items/'], [esc(it.name)]])}
  <div class="with-sidebar"><div>
    <h1 style="display:flex;align-items:center;gap:12px">${img(it.icon, it.name, 'item-ic')} ${esc(it.name)} ${tierBox(it.tier)}</h1>
    ${demoFlag()}${dataNote(`${esc(it.name)}: <b>${num(it.games)} lần dùng</b>`)}
    ${it.from?.length ? `<div class="panel"><h3>Công Thức</h3><div class="item-row" style="align-items:center;gap:10px">${it.from.map(f => itemIcon(f) + `<span>${esc(f.name)}</span>`).join('<b style="color:#fff">+</b>')}</div></div>` : ''}
    ${it.desc ? `<div class="panel"><h3>Hiệu Ứng</h3><p style="white-space:pre-line;margin:0">${esc(String(it.desc).replace(/\\n/g, '\n'))}</p></div>` : ''}
    ${it.catalog ? `<div class="panel"><p style="margin:0">${it.type === 'trait' ? 'Trang bị riêng của tộc hệ mùa này, thường dùng một lần nên hiếm khi còn trên bàn cờ lúc hết trận.' : 'Trang bị hỗ trợ cả đội.'} Chưa đủ trận để có số liệu.</p></div>` : statCards(it)}
    ${it.catalog ? '' : `<div class="panel"><h3>Tướng Cầm Tốt Nhất</h3><div class="table-wrap"><table class="data"><thead><tr><th>Tướng</th><th>Vị trí TB</th><th>Số lần</th></tr></thead><tbody>
      ${it.holders.map(h => `<tr><td><a class="uname" href="${unitHref(h)}"><span class="img cost-${by.unit[h.id]?.cost || 1}">${img(h.icon, h.name)}</span>${esc(h.name)}</a></td><td class="num ${avgClass(h.avg)}">${fmt(h.avg)}</td><td class="num">${h.games}</td></tr>`).join('') || '<tr><td colspan="3">Chưa đủ dữ liệu</td></tr>'}
    </tbody></table></div></div>`}
  </div>${sidebar()}</div>`;
}

// ---------- TỘC HỆ
function pageTraits() {
  setSeo(SEO().traits());
  setTimeout(() => sortableTable($('#traits-table'), D.traits, [
    { key: 'name', label: 'Tộc/Hệ', render: t => `<a class="uname" href="/traits/${t.slug}/">${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</a>${(g => g ? ` <a class="guide-chip" href="/${g.slug}/" title="Hướng dẫn ${esc(t.name)}">Hướng dẫn</a>` : '')(traitGuide(t))}` },
    { key: 'avg', label: 'Vị trí TB', render: t => `<span class="num ${avgClass(t.avg)}">${fmt(t.avg)}</span>` },
    { key: 'top4', label: 'Top 4', defAsc: false, render: t => `<span class="num">${pctf(t.top4)}</span>` },
    { key: 'pick', label: 'Tỉ lệ kích hoạt', defAsc: false, render: t => `<span class="num">${pctf(t.pick)}</span>` },
    { key: 'games', label: 'Số đội', defAsc: false, cls: 'hide-sm', render: t => `<span class="num">${num(t.games)}</span>` },
    { key: 'levels', label: 'Theo mốc', nosort: true, cls: 'hide-sm', render: t => t.levels.map(l => `<span class="trait s${l.style}" title="TB ${fmt(l.avg)}">${l.num}: ${fmt(l.avg)}</span>`).join(' ') },
  ], 'pick', false));
  return `${crumb([['Bảng Tỷ Lệ', '/table/'], ['Tộc Hệ']])}<h1>Bảng Tộc Hệ DTCL Mùa ${esc(set())}</h1>
  <p class="intro">Vị trí trung bình và tỉ lệ top 4 của từng tộc hệ theo mốc kích hoạt, bản ${esc(pv())}.${D.posts.some(p => p.trait) ? ` Muốn biết tộc hệ hoạt động thế nào? Xem <a href="/category/huong-dan-toc-he/">Hướng Dẫn Tộc Hệ</a>.` : ''}</p>${demoFlag()}${dataNote()}<div id="traits-table"></div>`;
}
function pageTrait(s) {
  const t = by.traitSlug[s];
  if (!t) return page404();
  setSeo(SEO().trait(t));
  const units = D.units.filter(u => u.traits.some(x => x.id === t.id)).sort((a, b) => a.cost - b.cost);
  const comps = D.comps.filter(c => c.traits.some(x => x.id === t.id));
  return `${crumb([['Tộc Hệ', '/traits/'], [esc(t.name)]])}<h1>${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</h1>
  ${demoFlag()}${dataNote(`${esc(t.name)}: kích hoạt trong <b>${num(t.games)} đội</b>`)}
  ${(g => g ? `<div class="panel trait-guide"><h3>Cách Hoạt Động</h3><p>${esc(g.excerpt)}</p><a class="btn red" href="/${g.slug}/">Đọc hướng dẫn đầy đủ: cách chơi, tướng, đồ, đội hình</a></div>` : '')(traitGuide(t))}
  ${traitPanel(t)}
  <div class="panel"><h3>Tướng</h3><div class="board" style="display:flex;flex-wrap:wrap;gap:8px">${units.map(u => champ(u)).join('')}</div></div>
  <div class="panel"><h3>Hiệu Quả Theo Mốc</h3><div class="table-wrap"><table class="data"><thead><tr><th>Mốc</th><th>Vị trí TB</th><th>Top 4</th><th>Tỉ lệ</th><th>Số đội</th></tr></thead><tbody>
  ${t.levels.map(l => `<tr><td><span class="trait s${l.style}">${l.num}</span></td><td class="num ${avgClass(l.avg)}">${fmt(l.avg)}</td><td class="num">${pctf(l.top4)}</td><td class="num">${pctf(l.pick)}</td><td class="num">${num(l.games)}</td></tr>`).join('')}</tbody></table></div></div>
  ${comps.length ? `<h2>Đội Hình ${esc(t.name)}</h2>${comps.map(compRow).join('')}` : ''}`;
}

// ---------- BẢNG TỶ LỆ
function pageTable() {
  setSeo(SEO().table());
  const groups = {};
  for (const p of D.pages.filter(x => x.group !== 'Thông Tin')) (groups[p.group || 'Hệ Thống'] ||= []).push(p);
  return `<h1 class="title-center">Bảng Tỷ Lệ & Cơ Chế TFT Mùa ${esc(set())}</h1>
  <p class="intro">Tổng hợp bảng thống kê, tỷ lệ và cơ chế trong Đấu Trường Chân Lý. Số liệu thống kê được tính lại mỗi lần cập nhật dữ liệu.</p>
  <h2 class="section-h">Thống Kê</h2>
  <div class="link-grid">
    <a class="link-card" href="/traits/">Bảng Tộc Hệ</a>
    <a class="link-card" href="/items/?view=table">Bảng Trang Bị</a>
    <a class="link-card" href="/units/">Bảng Tướng</a>
    <a class="link-card" href="/may-tinh-roll/">Máy Tính Roll</a>
    <a class="link-card" href="/may-tinh-roll/?tab=len-cap">Vàng Lên Cấp</a>
  </div>
  ${Object.entries(groups).map(([g, list]) => `<h2 class="section-h">${esc(g)}</h2><div class="link-grid">${list.map(p => `<a class="link-card" href="/${p.slug}/">${esc(p.title)}</a>`).join('')}</div>`).join('')}`;
}

// ---------- BÀI VIẾT
function pagePost(p) {
  setSeo(SEO().post(p));
  return `<div class="with-sidebar"><article class="post">
    ${crumb([...(p.category ? [[esc(p.category), `/category/${slug(p.category)}/`]] : p.group && p.group !== 'Thông Tin' ? [['Bảng Tỷ Lệ', '/table/']] : []), [esc(p.title)]])}
    <h1>${esc(p.title)}</h1>${p.type === 'page' && !p.author ? (p.date ? `<p>${dateVN(p.date)}</p>` : '') : `<div class="post-meta">${p.category ? `<a class="cat-chip" href="/category/${slug(p.category)}/">${esc(p.category)}</a>` : ''}${byline(p)}</div>`}
    ${p.cover ? `<img class="cover" src="${esc(p.cover)}" alt="">` : ''}
    ${p.toc?.length > 2 ? `<details class="toc" open><summary>Mục lục</summary><ol>${p.toc.filter(t => t.level === 2).map(t => `<li><a href="#${t.id}" data-anchor>${esc(t.text)}</a></li>`).join('')}</ol></details>` : ''}
    <div class="content">${embedComps(p.html)}</div></article>${sidebar()}</div>`;
}
// Trong bài viết, dòng [[doi-hinh:<mã đội hình>]] được thay bằng khung đội hình đầy đủ (số liệu, bàn cờ, đồ, Ấn…) lấy từ dữ liệu mới nhất.
// Mã đổi theo số liệu nên thử thêm tên gần đúng; không thấy thì để link sang trang đội hình.
function embedComps(html) {
  return String(html)
    // [[toc-he:<id tộc>]] → tướng của tộc (giá, link) + hiệu quả từng mốc
    .replace(/<p>\[\[toc-he:([\w-]+)\]\]<\/p>/g, (_, id) => {
      const t = by.trait[id]; if (!t) return '';
      const units = D.units.filter(u => u.traits.some(x => x.id === t.id)).sort((a, b) => a.cost - b.cost);
      return `<div class="post-trait panel"><h3><a href="${traitHref(t)}">${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</a></h3>
        ${units.length ? `<div class="pt-units">${units.map(u => `<div class="pt-u">${champ(u, { showName: false })}<a href="/units/${u.slug || u.id}/"><b>${esc(u.name)}</b></a><small>${u.cost} vàng</small></div>`).join('')}</div>` : ''}
        ${t.levels?.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Mốc</th><th>Vị trí TB</th><th>Top 4</th><th>Tỉ lệ đội</th></tr></thead><tbody>${t.levels.filter(l => l.games >= 100).map(l => `<tr><td><span class="trait s${l.style}">${l.num}</span></td><td class="num ${avgClass(l.avg)}">${fmt(l.avg)}</td><td class="num">${pctf(l.top4)}</td><td class="num">${pctf(l.pick)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <small class="muted">Số liệu bản ${esc(pv())}, tự cập nhật theo trận mới.</small></div>`;
    })
    // [[doi-hinh-toc:<id tộc>]] → 2 đội mạnh nhất có kích hoạt tộc đó (đủ số trận)
    .replace(/<p>\[\[doi-hinh-toc:([\w-]+)\]\]<\/p>/g, (_, id) => {
      const list = D.comps.filter(c => c.games >= 30 && c.traits.some(x => x.id === id)).sort((a, b) => a.avg - b.avg).slice(0, 2);
      if (!list.length) return `<p class="muted">Chưa có đội hình đủ số trận dùng tộc này. Xem <a href="/comps/">tất cả đội hình</a>.</p>`;
      return list.map(c => `<div class="post-comp comp-detail">${compRow(c).replace('class="comp ', 'class="comp open solo-detail ')}</div>`).join('');
    })
    .replace(/<p>\[\[doi-hinh:([\w-]+)\]\]<\/p>/g, (_, id) => {
    const c = by.comp[id] || D.comps.find(x => x.id.startsWith(id) || slug(x.autoName || '') === id);
    if (!c) return `<p><a href="/comps/">Xem đội hình trên trang Đội Hình</a></p>`;
    return `<div class="post-comp comp-detail">${compRow(c).replace('class="comp ', 'class="comp open solo-detail ')}</div>`;
  });
}
function pageCategory(s) {
  const posts = D.posts.filter(p => slug(p.category) === s);
  const name = posts[0]?.category || s;
  setSeo(SEO().category(name));
  return `<div class="with-sidebar"><div>${crumb([[esc(name)]])}<h1>${esc(name)}</h1>
    ${posts.length ? `<div class="post-cards">${posts.map(p => postCard(p)).join('')}</div>` : '<div class="panel">Chưa có bài viết</div>'}</div>${sidebar()}</div>`;
}
function page404() { setSeo(SEO().notFound()); return `<div class="panel" style="text-align:center;padding:60px"><h1>404</h1><p>Không tìm thấy trang này.</p><a class="btn red" href="/">Về trang chủ</a></div>`; }

// ---------- AI LÊN, AI XUỐNG (so bản này với bản trước)
const MV_MIN = 0.1;
const upList = arr => (arr || []).filter(x => x.delta <= -MV_MIN);
const downList = arr => [...(arr || [])].reverse().filter(x => x.delta >= MV_MIN);
function moverTeaser() {
  const m = D.movers;
  if (!m || m.none) return 'Sẽ có khi dữ liệu đủ hai bản cập nhật.';
  const u = upList(m.units)[0], d = downList(m.units)[0];
  return `Bản ${esc(m.to)} so với ${esc(m.from)}${u ? `: ${esc(u.name)} mạnh lên` : ''}${d ? `, ${esc(d.name)} yếu đi` : ''}.`;
}
function moverRow(x, href) {
  const up = x.delta < 0;
  return `<a class="mv-row" href="${href}"><span class="img cost-${x.cost || 1}">${img(x.icon, x.name)}</span><span class="nm">${esc(x.name)}</span>
    <span class="mv-avg">${fmt(x.avgPrev)} → <b class="${avgClass(x.avgNow)}">${fmt(x.avgNow)}</b></span>
    <span class="mv-delta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(x.delta).toFixed(2)}</span></a>`;
}
function moverStory(m) {
  const cu = upList(m.comps), cd = downList(m.comps), uu = upList(m.units), ud = downList(m.units), iu = upList(m.items);
  const names = (arr, n = 3) => arr.slice(0, n).map(x => `<b>${esc(x.name)}</b>`).join(', ');
  const parts = [];
  if (cu[0]) parts.push(`Sang bản ${esc(m.to)}, đội hình mạnh lên rõ nhất là <b>${esc(cu[0].name)}</b>: vị trí trung bình từ ${fmt(cu[0].avgPrev)} xuống ${fmt(cu[0].avgNow)}, tỉ lệ top 4 ${pctf(cu[0].top4Prev)} → ${pctf(cu[0].top4Now)}.`);
  if (cd[0]) parts.push(`Ngược lại, <b>${esc(cd[0].name)}</b> yếu đi nhiều nhất, vị trí trung bình từ ${fmt(cd[0].avgPrev)} lên ${fmt(cd[0].avgNow)}.`);
  if (uu.length) parts.push(`Tướng đáng chú ý: ${names(uu)} đều leo hạng so với bản ${esc(m.from)}${ud.length ? `, trong khi ${names(ud, 2)} đi xuống` : ''}.`);
  if (iu.length) parts.push(`Về trang bị, ${names(iu, 2)} cho kết quả tốt hơn trước.`);
  if (m.newComps?.length) parts.push(`Đội hình mới nổi: ${names(m.newComps)}.`);
  return parts.length ? parts.map(p => `<p>${p}</p>`).join('') : '<p>Hai bản cập nhật cho kết quả gần như nhau, chưa có thay đổi đáng kể.</p>';
}
function pageMovers() {
  const m = D.movers;
  setSeo(SEO().movers());
  const head = `${crumb([['Ai Lên, Ai Xuống']])}<h1>${esc(SEO().movers().h1)}</h1>`;
  if (!m || m.none) return `${head}${demoFlag()}<div class="panel"><p style="margin:0">Mục này tự so sánh số liệu bản mới với bản trước. ${esc(m?.reason || 'Chưa có dữ liệu.')}. Trang sẽ tự cập nhật khi dữ liệu có đủ hai bản.</p></div>`;
  const block = (title, arr, href, empty) => `<div class="panel"><h3>${title}</h3>${arr.slice(0, 8).map(x => moverRow(x, href(x))).join('') || `<p style="margin:0">${empty}</p>`}</div>`;
  const ch = x => (x.id ? `/comps/${x.id}/` : '/comps/');
  return `${head}
  <p class="intro">Tự động so sánh bản <b>${esc(m.to)}</b> với bản <b>${esc(m.from)}</b> (${m.boardsNow.toLocaleString('vi-VN')} và ${m.boardsPrev.toLocaleString('vi-VN')} đội đã phân tích). Số càng nhỏ càng tốt: vị trí trung bình giảm nghĩa là mạnh lên.${m.skipped ? ` Bản ${esc(m.skipped)} có quá ít trận nên được bỏ qua.` : ''}</p>
  ${demoFlag()}${dataNote(`So sánh ${num(m.boardsNow)} đội bản ${esc(m.to)} với ${num(m.boardsPrev)} đội bản ${esc(m.from)}`)}
  <div class="panel story"><h3>Tóm tắt bản ${esc(m.to)}</h3>${moverStory(m)}</div>
  <div class="grid2">
    ${block('▲ Đội hình mạnh lên', upList(m.comps), ch, 'Không có đội hình nào mạnh lên rõ.')}
    ${block('▼ Đội hình yếu đi', downList(m.comps), ch, 'Không có đội hình nào yếu đi rõ.')}
    ${block('▲ Tướng mạnh lên', upList(m.units), x => `/units/${x.slug}/`, 'Chưa có thay đổi rõ.')}
    ${block('▼ Tướng yếu đi', downList(m.units), x => `/units/${x.slug}/`, 'Chưa có thay đổi rõ.')}
    ${block('▲ Trang bị mạnh lên', upList(m.items), x => `/items/${x.slug}/`, 'Chưa có thay đổi rõ.')}
    ${block('▼ Trang bị yếu đi', downList(m.items), x => `/items/${x.slug}/`, 'Chưa có thay đổi rõ.')}
  </div>
  ${m.newComps?.length ? `<div class="panel"><h3>Đội hình mới nổi bản ${esc(m.to)}</h3>${m.newComps.map(x => `<a class="mv-row" href="${ch(x)}"><span class="img cost-${x.cost}">${img(x.icon, x.name)}</span><span class="nm">${esc(x.name)}</span><span class="mv-avg">TB <b class="${avgClass(x.avgNow)}">${fmt(x.avgNow)}</b> · chọn ${pctf(x.pickNow)}</span></a>`).join('')}</div>` : ''}
  <p class="note">Chỉ tính đội hình, tướng, trang bị có đủ trận ở cả hai bản. Thay đổi dưới ${MV_MIN} bậc không được liệt kê.</p>`;
}

// ---------- SO SÁNH MÁY CHỦ
function pageRegions(q) {
  const r = D.regions, A = serverName(D.meta.platform), B = serverName(D.meta.comparePlatform || r?.b?.platform || 'kr');
  setSeo(SEO().regions());
  const head = `${crumb([['So Sánh Máy Chủ']])}<h1>${esc(SEO().regions().h1)}</h1>`;
  if (!r || r.none) return `${head}${demoFlag()}<div class="panel"><p style="margin:0">Trang này so sánh đội hình được chơi ở máy chủ ${esc(A)} và ${esc(B)} cùng hạng Cao Thủ trở lên. Hiện chưa có đủ trận máy chủ ${esc(B)} (cần Production key của Riot để lấy thêm trận). Trang sẽ tự hiện số liệu sau lần cập nhật đầu tiên có dữ liệu.</p></div>`;
  const comps = r.comps.map(c => ({ ...c, diff: +(c.a.pick - c.b.pick).toFixed(2) }));
  const vnMore = [...comps].filter(c => c.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 5);
  const krMore = [...comps].filter(c => c.diff < 0 && c.b.avg != null).sort((a, b) => a.diff - b.diff).slice(0, 5);
  const gems = comps.filter(c => c.b.avg != null && c.b.avg <= 4.2 && c.a.pick < c.b.pick).sort((a, b) => a.b.avg - b.b.avg).slice(0, 5);
  const ch = x => (x.id ? `/comps/${x.id}/` : '/comps/');
  const row = (x, right) => `<a class="mv-row two" href="${ch(x)}"><span class="img cost-${x.cost}">${img(x.icon, x.name)}</span><span class="nm">${esc(x.name)}<small>${right}</small></span></a>`;
  setTimeout(() => {
    let tab = q.get('tab') === 'units' ? 'units' : 'comps';
    const el = $('#reg-table');
    const pick = (k) => ({ key: k, label: k === 'a' ? `${A} chọn` : `${B} chọn`, defAsc: false, render: x => `<span class="num">${pctf(x[k].pick)}</span>`, sort: x => x[k].pick });
    const avg = (k) => ({ key: 'avg' + k, label: `TB ${k === 'a' ? A : B}`, render: x => `<span class="num ${avgClass(x[k].avg)}">${fmt(x[k].avg)}</span>`, sort: x => x[k].avg });
    const diffCol = { key: 'diff', label: 'Chênh lệch', defAsc: false, render: x => `<span class="num ${x.diff > 0 ? 'good' : x.diff < 0 ? 'bad' : ''}">${x.diff > 0 ? '+' : ''}${x.diff.toFixed(1)}%</span>`, sort: x => x.diff };
    const draw = () => {
      if (tab === 'comps') sortableTable(el, comps, [{ key: 'name', label: 'Đội hình', render: x => `<a class="uname" href="${ch(x)}"><span class="img cost-${x.cost}">${img(x.icon, x.name)}</span>${esc(x.name)}</a>` }, pick('a'), pick('b'), diffCol, avg('a'), avg('b')], 'diff', false);
      else sortableTable(el, r.units.map(u => ({ ...u, diff: +(u.a.pick - u.b.pick).toFixed(2) })), [{ key: 'name', label: 'Tướng', render: x => `<a class="uname" href="/units/${x.slug}/"><span class="img cost-${x.cost}">${img(x.icon, x.name)}</span>${esc(x.name)}</a>` }, pick('a'), pick('b'), diffCol, avg('a'), avg('b')], 'diff', false);
    };
    $$('#reg-tab button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('#reg-tab button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    draw();
  });
  return `${head}
  <p class="intro">Cùng bản ${esc(r.patch)}, cùng hạng Cao Thủ trở lên: ${r.a.matches.toLocaleString('vi-VN')} trận ${esc(A)} và ${r.b.matches.toLocaleString('vi-VN')} trận ${esc(B)}. "Chọn" là tỉ lệ số đội dùng đội hình đó.</p>
  ${demoFlag()}${dataNote(`Máy chủ ${esc(B)}: <b>${num(r.b.matches)} trận</b>`)}
  <div class="grid3">
    <div class="panel"><h3>${esc(A)} chuộng hơn</h3>${vnMore.map(x => row(x, `${pctf(x.a.pick)} so với ${pctf(x.b.pick)}`)).join('') || '<p>Không có chênh lệch rõ.</p>'}</div>
    <div class="panel"><h3>${esc(B)} chuộng hơn</h3>${krMore.map(x => row(x, `${pctf(x.b.pick)} so với ${pctf(x.a.pick)}`)).join('') || '<p>Không có chênh lệch rõ.</p>'}</div>
    <div class="panel"><h3>Mạnh ở ${esc(B)}, ít người ${esc(A)} chơi</h3>${gems.map(x => row(x, `TB ${fmt(x.b.avg)} · ${esc(A)} chọn ${pctf(x.a.pick)}`)).join('') || '<p>Chưa tìm thấy.</p>'}</div>
  </div>
  <div class="tabs" id="reg-tab"><button data-t="comps">Đội hình</button><button data-t="units">Tướng</button></div>
  <div id="reg-table"></div>
  <p class="note">Số liệu tổng hợp, không hiển thị thông tin của từng người chơi.</p>`;
}

// ---------- GÓC LUYỆN TẬP
const DEFAULT_ODDS = {
  note: 'Tỉ lệ cửa hàng và số bản mỗi tướng theo các mùa gần đây. Riot có thể đổi theo mùa; admin sửa được trong trang quản trị.',
  pool: { 1: 30, 2: 25, 3: 18, 4: 10, 5: 9 },
  shop: { 2: [100, 0, 0, 0, 0], 3: [75, 25, 0, 0, 0], 4: [55, 30, 15, 0, 0], 5: [45, 33, 20, 2, 0], 6: [30, 40, 25, 5, 0], 7: [19, 30, 40, 10, 1], 8: [18, 25, 32, 22, 3], 9: [10, 20, 25, 35, 10], 10: [5, 10, 20, 40, 25] },
  slots: 5, rollCost: 2,
  // Kinh nghiệm cần để lên từ cấp (n-1) lên cấp n. Bản 19.1: cấp 7→8 tăng từ 56 lên 60
  xp: { 3: 2, 4: 6, 5: 10, 6: 20, 7: 36, 8: 60, 9: 76, 10: 84 },
};
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const best = (k, v) => { try { const o = +localStorage.getItem(k) || 0; if (v > o) localStorage.setItem(k, v); return Math.max(o, v); } catch { return v; } };
function quiz(el, key, makeQ) {
  let score = 0, streak = 0, n = 0, top = best(key, 0);
  const next = () => {
    const q = makeQ();
    if (!q) { el.innerHTML = '<p>Chưa đủ dữ liệu để tạo câu hỏi.</p>'; return; }
    el.innerHTML = `<div class="quiz-q">${q.html}</div><div class="quiz-opts">${q.opts.map((o, i) => `<button data-i="${i}">${o.html}</button>`).join('')}</div>
      <div class="quiz-bar"><span>Điểm <b>${score}/${n}</b></span><span>Chuỗi đúng <b>${streak}</b></span><span>Kỷ lục <b>${top}</b></span></div>`;
    $$('.quiz-opts button', el).forEach(b => b.onclick = () => {
      const i = +b.dataset.i, ok = q.opts[i].ok;
      n++; if (ok) { score++; streak++; top = best(key, streak); } else streak = 0;
      $$('.quiz-opts button', el).forEach(x => { x.disabled = true; if (q.opts[+x.dataset.i].ok) x.classList.add('right'); });
      if (!ok) b.classList.add('wrong');
      const fb = document.createElement('p'); fb.className = 'quiz-fb ' + (ok ? 'good' : 'bad'); fb.innerHTML = (ok ? 'Chính xác! ' : 'Chưa đúng. ') + (q.explain || '');
      el.appendChild(fb); setTimeout(next, ok ? 1100 : 2400);
    });
  };
  next();
}
function itemQuiz() {
  const recipes = D.items.filter(i => i.type === 'completed' && i.from?.length === 2);
  if (recipes.length < 4) return null;
  const it = recipes[Math.floor(Math.random() * recipes.length)];
  const ic = x => `${img(x.icon, x.name, 'item-ic')} ${esc(x.name)}`;
  if (Math.random() < 0.5) {
    const opts = shuffle([it, ...shuffle(recipes.filter(r => r.id !== it.id)).slice(0, 3)]).map(o => ({ html: ic(o), ok: o.id === it.id }));
    return { html: `<p>Ghép hai món này được trang bị gì?</p><div class="item-row big">${it.from.map(ic).join('<b>+</b>')}</div>`, opts, explain: `${esc(it.from[0].name)} + ${esc(it.from[1].name)} = <b>${esc(it.name)}</b>.` };
  }
  const key = r => r.from.map(f => f.id).sort().join('|');
  const wrong = shuffle(recipes.filter(r => key(r) !== key(it))).slice(0, 3);
  const opts = shuffle([it, ...wrong]).map(o => ({ html: o.from.map(ic).join(' + '), ok: o.id === it.id }));
  return { html: `<p>Công thức của <b>${esc(it.name)}</b> là gì?</p><div class="item-row big">${ic(it)}</div>`, opts, explain: `<b>${esc(it.name)}</b> = ${esc(it.from[0].name)} + ${esc(it.from[1].name)}.` };
}
function traitQuiz() {
  const units = D.units.filter(u => u.traits?.length);
  const traits = D.traits.filter(t => t.name);
  if (units.length < 4 || traits.length < 4) return null;
  const u = units[Math.floor(Math.random() * units.length)];
  const right = u.traits[Math.floor(Math.random() * u.traits.length)];
  const wrong = shuffle(traits.filter(t => !u.traits.some(x => x.id === t.id))).slice(0, 3);
  const opts = shuffle([right, ...wrong]).map(t => ({ html: `${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}`, ok: t.id === right.id }));
  return { html: `<p>Tướng này thuộc tộc hệ nào?</p><div class="quiz-unit"><span class="img cost-${u.cost}">${img(u.icon, u.name)}</span><b>${esc(u.name)}</b><small>${u.cost} vàng</small></div>`,
    opts, explain: `${esc(u.name)}: ${u.traits.map(t => esc(t.name)).join(', ')}.` };
}
// Xác suất: mỗi lượt roll có 5 ô, mỗi ô ra tướng giá c với tỉ lệ cửa hàng, rồi chọn ngẫu nhiên trong bể còn lại
function rollMath(o, cfg) {
  const odds = (cfg.shop[o.level] || [])[o.cost - 1] / 100 || 0;
  const pool = cfg.pool[o.cost] || 0, kinds = Math.max(1, o.kinds);
  const leftOf = got => Math.max(0, pool - o.mine - o.others - got);
  const poolLeft = got => Math.max(1, pool * kinds - o.taken - o.mine - o.others - got);
  const pSlot = got => (odds * leftOf(got)) / poolLeft(got);
  const need = Math.max(0, (o.target || 9) - o.mine), rolls = Math.floor(o.gold / cfg.rollCost);
  if (leftOf(0) < need) return { odds, left: leftOf(0), perRoll: 1 - (1 - pSlot(0)) ** cfg.slots, rolls, pAtLeast1: rolls ? 1 - (1 - pSlot(0)) ** (cfg.slots * rolls) : 0, p3: 0, need, goldTo3: null, impossible: true };
  const binom = (n, k, p) => { let c = 1; for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1); return c * p ** k * (1 - p) ** (n - k); };
  const step = dist => {
    const nd = new Array(dist.length).fill(0);
    dist.forEach((pr, got) => {
      if (!pr) return;
      if (got >= need) { nd[got] += pr; return; }
      const p = pSlot(got);
      for (let k = 0; k <= cfg.slots; k++) nd[Math.min(need, got + k)] += pr * binom(cfg.slots, k, p);
    });
    return nd;
  };
  let dist = new Array(need + 1).fill(0); dist[0] = 1;
  const any1 = 1 - (1 - pSlot(0)) ** cfg.slots;
  let exp = 0, d = dist, atRolls = null;
  for (let r = 1; r <= Math.max(rolls, 400); r++) {
    exp += 1 - d[need];
    d = step(d);
    if (r === rolls) atRolls = d;
    if (d[need] > 0.9999 && r >= rolls) break;
  }
  dist = rolls ? (atRolls || d) : [1];
  const pAtLeast1 = rolls ? 1 - (1 - pSlot(0)) ** (cfg.slots * rolls) : 0;
  return { odds, left: leftOf(0), perRoll: any1, rolls, pAtLeast1, p3: need === 0 ? 1 : (dist[need] || 0), need, goldTo3: need && pSlot(0) > 0 ? exp * cfg.rollCost : null };
}
function rollCalc(el) {
  const cfg = { ...DEFAULT_ODDS, ...(D.odds || {}) };
  const costs = [1, 2, 3, 4, 5];
  el.innerHTML = `<div class="calc">
    <label>Cấp của bạn<select id="rc-level">${Object.keys(cfg.shop).map(l => `<option ${+l === 7 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Giá tướng cần tìm<select id="rc-cost">${costs.map(c => `<option value="${c}" ${c === 3 ? 'selected' : ''}>${c} vàng</option>`).join('')}</select></label>
    <label>Tướng<select id="rc-unit"></select></label>
    <label>Mục tiêu<select id="rc-target"><option value="3">2 sao (3 bản)</option><option value="9" selected>3 sao (9 bản)</option></select></label>
    <label>Bạn đang có (bản)<input id="rc-mine" type="number" min="0" max="9" value="3"></label>
    <label>Người khác đang giữ (bản)<input id="rc-others" type="number" min="0" value="0"></label>
    <label>Tướng khác cùng giá đã ra (bản)<input id="rc-taken" type="number" min="0" value="10"></label>
    <label>Số vàng định roll<input id="rc-gold" type="number" min="0" step="2" value="30"></label>
  </div><div id="rc-out" class="calc-out"></div>
  <details class="note"><summary>Số liệu dùng để tính</summary><p>${esc(cfg.note || '')}</p>
  <div class="table-wrap"><table class="data"><thead><tr><th>Cấp</th>${costs.map(c => `<th>${c} vàng</th>`).join('')}</tr></thead><tbody>${Object.entries(cfg.shop).map(([l, r]) => `<tr><td>${l}</td>${r.map(v => `<td class="num">${v}%</td>`).join('')}</tr>`).join('')}
  <tr><td>Số bản mỗi tướng</td>${costs.map(c => `<td class="num">${cfg.pool[c] ?? '–'}</td>`).join('')}</tr></tbody></table></div></details>`;
  const v = id => +$(id, el).value || 0;
  const fillUnits = () => { const c = v('#rc-cost'); $('#rc-unit', el).innerHTML = `<option value="">(bất kỳ tướng ${c} vàng)</option>` + D.units.filter(u => u.cost === c && u.traits?.length).sort((a, b) => a.name.localeCompare(b.name, 'vi')).map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join(''); };
  const calc = () => {
    const cost = v('#rc-cost'), kinds = D.units.filter(u => u.cost === cost && u.traits?.length).length || 1;
    const base = { level: v('#rc-level'), cost, kinds, mine: v('#rc-mine'), others: v('#rc-others'), taken: v('#rc-taken'), target: v('#rc-target') || 9 };
    const r = rollMath({ ...base, gold: v('#rc-gold') }, cfg);
    const tgt = base.target === 3 ? '2 sao' : '3 sao';
    // Biểu đồ: tỉ lệ đạt mục tiêu theo số vàng roll
    const golds = [10, 20, 30, 40, 50, 60, 80, 100];
    const curve = golds.map(g => ({ g, p: rollMath({ ...base, gold: g }, cfg).p3 }));
    const chart = `<div class="rc-chart"><h4>Tỉ lệ lên ${tgt} theo số vàng roll</h4><div class="rc-bars">${curve.map(x => `<div class="rc-bar${x.g === v('#rc-gold') ? ' on' : ''}"><span class="rc-v">${(x.p * 100).toFixed(x.p < 0.1 ? 1 : 0)}%</span><i style="height:calc((100% - 40px) * ${(Math.max(0.02, x.p / (Math.max(...curve.map(c => c.p)) || 1))).toFixed(3)})"></i><small>${x.g}g</small></div>`).join('')}</div></div>`;
    const p = x => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
    const name = $('#rc-unit', el).selectedOptions[0]?.textContent.replace(/^\(|\)$/g, '') || 'tướng này';
    $('#rc-out', el).innerHTML = r.odds === 0 ? `<p>Ở cấp ${v('#rc-level')} cửa hàng không ra tướng ${cost} vàng.</p>` : r.left <= 0 ? '<p>Bể đã hết bản của tướng này.</p>' : `
      <div class="stats"><div class="stat"><b>${p(r.perRoll)}</b><span>Mỗi lượt roll thấy ít nhất 1 bản</span></div>
      <div class="stat"><b>${p(r.pAtLeast1)}</b><span>Thấy ít nhất 1 bản với ${v('#rc-gold')} vàng (${r.rolls} lượt)</span></div>
      <div class="stat"><b>${p(r.p3)}</b><span>Lên ${tgt} với ${v('#rc-gold')} vàng</span></div>
      <div class="stat"><b>${r.goldTo3 ? Math.round(r.goldTo3) : '–'}</b><span>Vàng trung bình để lên ${tgt}</span></div></div>${chart}
      <p class="note">${r.impossible ? `<b>Không thể lên ${tgt}:</b> bể chỉ còn ${r.left} bản, bạn cần thêm ${r.need}. ` : ''}Còn ${r.left} bản ${esc(name)} trong bể. Ở cấp ${v('#rc-level')}, mỗi ô có ${(r.odds * 100).toFixed(0)}% ra tướng ${cost} vàng. Đây là công cụ học xác suất, không đưa ra lời khuyên cho trận bạn đang chơi.</p>`;
  };
  $('#rc-cost', el).onchange = () => { fillUnits(); calc(); };
  $$('select,input', el).forEach(x => { if (x.id !== 'rc-cost') x.oninput = calc; });
  fillUnits(); calc();
}
function xpCalc(el) {
  const cfg = { ...DEFAULT_ODDS, ...(D.odds || {}) };
  const XP = { ...DEFAULT_ODDS.xp, ...(cfg.xp || {}) };
  const levels = Object.keys(XP).map(Number).sort((a, b) => a - b);
  el.innerHTML = `<div class="calc">
    <label>Cấp hiện tại<select id="xp-from">${[2, ...levels].slice(0, -1).map(l => `<option ${l === 6 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Kinh nghiệm đang có<input id="xp-have" type="number" min="0" value="0"></label>
    <label>Muốn lên cấp<select id="xp-to">${levels.map(l => `<option ${l === 8 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Số vòng giao tranh chờ thêm<input id="xp-rounds" type="number" min="0" max="20" value="0"><small>Mỗi vòng tự được 2 kinh nghiệm</small></label>
  </div><div id="xp-out" class="calc-out"></div>
  <div class="table-wrap" style="margin-top:12px"><table class="data"><thead><tr><th>Lên cấp</th>${levels.map(l => `<th>${l}</th>`).join('')}</tr></thead><tbody>
    <tr><td>Kinh nghiệm cần</td>${levels.map(l => `<td class="num">${XP[l]}</td>`).join('')}</tr>
    <tr><td>Vàng nếu mua hết</td>${levels.map(l => `<td class="num">${Math.ceil(XP[l] / 4) * 4}</td>`).join('')}</tr></tbody></table></div>
  <p class="note">Mỗi lần mua: 4 vàng được 4 kinh nghiệm. Bảng theo bản ${esc(pv())}; ban biên tập sửa được khi Riot đổi.</p>`;
  const v = id => +$(id, el).value || 0;
  const calc = () => {
    const from = v('#xp-from'), to = v('#xp-to');
    if (to <= from) { $('#xp-out', el).innerHTML = '<p>Chọn cấp muốn lên cao hơn cấp hiện tại.</p>'; return; }
    let need = 0; for (let l = from + 1; l <= to; l++) need += XP[l] || 0;
    need = Math.max(0, need - v('#xp-have'));
    const free = v('#xp-rounds') * 2, buy = Math.max(0, need - free), gold = Math.ceil(buy / 4) * 4;
    $('#xp-out', el).innerHTML = `<div class="stats"><div class="stat"><b>${need}</b><span>Kinh nghiệm còn thiếu để lên cấp ${to}</span></div>
      <div class="stat"><b>${gold}</b><span>Vàng cần mua kinh nghiệm${free ? ` (đã trừ ${free} kinh nghiệm từ ${v('#xp-rounds')} vòng)` : ''}</span></div>
      <div class="stat"><b>${gold / 4}</b><span>Số lần bấm mua kinh nghiệm</span></div></div>`;
  };
  $$('select,input', el).forEach(x => { x.oninput = calc; });
  calc();
}
function pageRollTools(q) {
  setSeo(SEO().rollTools());
  const tabs = [['ti-le', 'Tỉ lệ ra tướng'], ['len-cap', 'Vàng lên cấp'], ['bang', 'Bảng tỉ lệ cửa hàng']];
  let tab = tabs.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'ti-le';
  setTimeout(() => {
    const el = $('#rt-box');
    const draw = () => {
      if (tab === 'ti-le') rollCalc(el);
      else if (tab === 'len-cap') xpCalc(el);
      else { const cfg = { ...DEFAULT_ODDS, ...(D.odds || {}) }; el.innerHTML = `<div class="table-wrap"><table class="data"><thead><tr><th>Cấp</th>${[1, 2, 3, 4, 5].map(c => `<th>${c} vàng</th>`).join('')}</tr></thead><tbody>${Object.entries(cfg.shop).map(([l, r]) => `<tr><td>Cấp ${l}</td>${r.map(x => `<td class="num${x ? '' : ' dim'}">${x}%</td>`).join('')}</tr>`).join('')}<tr><td>Số bản mỗi tướng</td>${[1, 2, 3, 4, 5].map(c => `<td class="num">${cfg.pool[c] ?? '–'}</td>`).join('')}</tr><tr><td>Số tướng trong bể</td>${[1, 2, 3, 4, 5].map(c => `<td class="num">${D.units.filter(u => u.cost === c && u.traits?.length).length}</td>`).join('')}</tr></tbody></table></div><p class="note">${esc(cfg.note || '')}</p>`; }
      history.replaceState(null, '', tab === 'ti-le' ? '/may-tinh-roll/' : `/may-tinh-roll/?tab=${tab}`);
    };
    $$('#rt-tab button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('#rt-tab button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    draw();
  });
  return `${crumb([['Máy Tính Roll']])}<h1>${esc(SEO().rollTools().h1)}</h1>
  <p class="intro">Tính tỉ lệ ra đủ bản tướng khi roll ở từng cấp, số vàng cần để lên cấp, và bảng tỉ lệ cửa hàng mùa ${esc(set())}. Nhập số bản người khác đang giữ để kết quả sát với ván đấu.</p>
  <div class="tabs" id="rt-tab">${tabs.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div>
  <div class="panel" id="rt-box"></div>`;
}
// ---------- TỰ TẠO TIER LIST (lưu trên máy người dùng, chia sẻ bằng link hoặc ảnh)
const TL_TIERS = ['S', 'A', 'B', 'C', 'D'];
function pageTierMaker(q) {
  setSeo(SEO().tierMaker());
  const sources = {
    comps: () => D.comps.map(c => { const u = by.unit[c.carry] || {}; return { id: c.id, name: c.name, icon: u.icon, cost: u.cost || 1, tier: c.tier, u }; }),
    units: () => D.units.filter(u => u.traits?.length).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'vi')).map(u => ({ id: u.slug, name: u.name, icon: u.icon, cost: u.cost, tier: u.tier, u })),
  };
  // Link chia sẻ: #m=comps&S=id1,id2&A=...&t=Tiêu đề
  const fromHash = () => { const h = new URLSearchParams(location.hash.slice(1)); if (!h.get('m')) return null; const rows = {}; for (const t of TL_TIERS) rows[t] = (h.get(t) || '').split(',').filter(Boolean); return { mode: h.get('m') === 'units' ? 'units' : 'comps', rows, title: h.get('t') || '' }; };
  const key = m => `mcv-tierlist-${m}-${set()}`;
  const load = m => { try { const x = JSON.parse(localStorage.getItem(key(m)) || 'null'); if (x?.rows) return x; } catch { /* trình duyệt chặn lưu */ } return { rows: Object.fromEntries(TL_TIERS.map(t => [t, []])), title: '' }; };
  const save = st => { try { localStorage.setItem(key(st.mode), JSON.stringify({ rows: st.rows, title: st.title })); } catch { /* bỏ qua */ } };
  const shared = fromHash();
  let mode = shared?.mode || (q.get('loai') === 'tuong' ? 'units' : 'comps');
  let st = shared ? { mode, ...shared } : { mode, ...load(mode) };
  let picked = null, term = '';
  setTimeout(() => {
    const root = $('#tl-maker');
    const all = () => sources[mode]();
    const byId = () => Object.fromEntries(all().map(x => [x.id, x]));
    const chip = x => `<div class="tl-chip cost-${x.cost}${picked === x.id ? ' picked' : ''}" draggable="true" data-id="${esc(x.id)}" title="${esc(x.name)}">${img(x.icon, x.name)}<span>${esc(x.name)}</span></div>`;
    const draw = () => {
      const map = byId();
      for (const t of TL_TIERS) st.rows[t] = (st.rows[t] || []).filter(id => map[id]);
      const placed = new Set(TL_TIERS.flatMap(t => st.rows[t]));
      const t2 = slug(term);
      const pool = all().filter(x => !placed.has(x.id) && (!t2 || slug(x.name).includes(t2)));
      root.innerHTML = `<div class="tl-rows">${TL_TIERS.map(t => `<div class="tl-row" data-tier="${t}"><div class="tl-label t-${t}">${t}</div><div class="tl-drop" data-tier="${t}">${st.rows[t].map(id => chip(map[id])).join('') || '<span class="tl-empty">Kéo vào đây</span>'}</div></div>`).join('')}</div>
        <div class="tl-pool-head"><b>Chưa xếp (${pool.length})</b><input id="tl-q" class="tb-input" placeholder="Tìm…" value="${esc(term)}" autocomplete="off"></div>
        <div class="tl-drop tl-pool" data-tier="">${pool.map(chip).join('') || '<span class="tl-empty">Đã xếp hết</span>'}</div>`;
      $('#tl-q', root).oninput = e => { term = e.target.value; const pos = e.target.selectionStart; draw(); const i = $('#tl-q', root); i.focus(); i.setSelectionRange(pos, pos); };
      save(st);
    };
    const move = (id, tier, beforeId) => {
      for (const t of TL_TIERS) st.rows[t] = st.rows[t].filter(x => x !== id);
      if (tier) { const r = st.rows[tier]; const k = beforeId ? r.indexOf(beforeId) : -1; k >= 0 ? r.splice(k, 0, id) : r.push(id); }
      picked = null; draw();
    };
    // kéo thả (máy tính)
    root.addEventListener('dragstart', e => { const c = e.target.closest('.tl-chip'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; } });
    root.addEventListener('dragover', e => { const d = e.target.closest('.tl-drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
    root.addEventListener('dragleave', e => { const d = e.target.closest('.tl-drop'); if (d) d.classList.remove('over'); });
    root.addEventListener('drop', e => { const d = e.target.closest('.tl-drop'); if (!d) return; e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); const before = e.target.closest('.tl-chip')?.dataset.id; if (id) move(id, d.dataset.tier, before !== id ? before : null); });
    // chạm để chọn rồi chạm hàng (điện thoại)
    root.addEventListener('click', e => {
      const c = e.target.closest('.tl-chip');
      if (c) { picked = picked === c.dataset.id ? null : c.dataset.id; draw(); return; }
      const d = e.target.closest('.tl-drop'); if (d && picked) move(picked, d.dataset.tier, null);
    });
    const tabs = $$('#tl-mode button');
    tabs.forEach(b => { b.classList.toggle('on', b.dataset.m === mode); b.onclick = () => { mode = b.dataset.m; st = { mode, ...load(mode) }; picked = null; term = ''; tabs.forEach(x => x.classList.toggle('on', x === b)); $('#tl-title').value = st.title || ''; history.replaceState(null, '', mode === 'units' ? '/tao-tier-list/?loai=tuong' : '/tao-tier-list/'); draw(); }; });
    $('#tl-title').value = st.title || '';
    $('#tl-title').oninput = e => { st.title = e.target.value.slice(0, 60); save(st); };
    $('#tl-auto').onclick = () => { if (TL_TIERS.some(t => st.rows[t].length) && !confirm('Xếp lại toàn bộ theo số liệu của web?')) return; for (const t of TL_TIERS) st.rows[t] = all().filter(x => x.tier === t).map(x => x.id); draw(); };
    $('#tl-clear').onclick = () => { if (!confirm('Bỏ hết, đưa tất cả về "Chưa xếp"?')) return; for (const t of TL_TIERS) st.rows[t] = []; draw(); };
    $('#tl-link').onclick = async () => {
      const h = new URLSearchParams({ m: mode }); for (const t of TL_TIERS) if (st.rows[t].length) h.set(t, st.rows[t].join(',')); if (st.title) h.set('t', st.title);
      const url = `${location.origin}/tao-tier-list/#${h}`;
      try { await navigator.clipboard.writeText(url); toastMsg('Đã copy link tier list'); } catch { prompt('Copy link này:', url); }
    };
    $('#tl-img').onclick = () => {
      const map = byId(), items = TL_TIERS.flatMap(t => st.rows[t].map(id => { const x = map[id]; return { name: x.name, tier: t, units: [{ icon: x.icon, name: x.name, cost: x.cost, carry: true }] }; }));
      if (!items.length) return toastMsg('Hãy xếp ít nhất một mục vào tier list');
      const title = st.title || (mode === 'units' ? 'Tier list tướng của tôi' : 'Tier list đội hình của tôi');
      openShare('tier', items, title, { title, subtitle: `Meta TFT Mùa ${set()} · Bản ${pv()} · tự xếp trên ${location.host}` });
    };
    draw();
  });
  return `${crumb([['Tạo Tier List']])}<h1>${esc(SEO().tierMaker().h1)}</h1>
  <p class="intro">Tự xếp tier list đội hình hoặc tướng DTCL mùa ${esc(set())} theo ý bạn: kéo thả (máy tính) hoặc chạm để chọn rồi chạm hàng (điện thoại). Tier list tự lưu trên máy, chia sẻ bằng link hoặc tải ảnh đăng Facebook, TikTok.</p>
  <div class="toolbar tl-tools"><div class="tabs" id="tl-mode" style="margin:0"><button data-m="comps">Đội hình</button><button data-m="units">Tướng</button></div>
    <input id="tl-title" class="tb-input" maxlength="60" placeholder="Tiêu đề, ví dụ: Tier list của tôi bản ${esc(pv())}">
    <button class="btn ghost sm" id="tl-auto">Xếp theo số liệu</button><button class="btn ghost sm" id="tl-clear">Bỏ hết</button>
    <button class="btn ghost sm" id="tl-link">Copy link</button><button class="btn primary sm" id="tl-img">Tạo ảnh</button></div>
  <div class="panel" id="tl-maker"></div>`;
}
// ---------- BẢNG XẾP HẠNG (dữ liệu bậc hạng công khai từ Riot API)
function pageLeaderboard(q) {
  setSeo(SEO().leaderboard());
  setTimeout(async () => {
    const el = $('#lb-box');
    const L = await fetch('/data/leaderboard.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (!L?.players?.length) { el.innerHTML = '<p>Bảng xếp hạng đang được cập nhật, quay lại sau ít phút nhé.</p>'; return; }
    let tier = q.get('hang') || '', term = '';
    const draw = () => {
      const t2 = slug(term);
      const list = L.players.filter(p => (!tier || p.tier === tier) && (!t2 || slug(p.name || '').includes(t2)));
      $('#lb-rows').innerHTML = list.map(p => `<tr>
        <td class="num lb-rank r${p.rank <= 3 ? p.rank : ''}">${p.rank}</td>
        <td class="lb-name">${p.name ? `<b>${esc(p.name.split('#')[0])}</b><small>#${esc(p.name.split('#')[1] || '')}</small>` : '<span class="dim">Đang cập nhật tên</span>'}</td>
        <td><span class="lb-tier t-${p.tier.toLowerCase()}">${esc(TIER_VN[p.tier] || p.tier)}</span></td>
        <td class="num"><b>${num(p.lp)}</b> LP</td>
        <td class="num hide-sm">${p.games != null ? num(p.games) : '–'}</td>
        <td class="num hide-sm">${p.wins != null ? num(p.wins) : '–'}</td>
        <td class="num hide-sm ${p.avg != null ? avgClass(p.avg) : ''}">${p.avg != null ? `${fmt(p.avg)}<small class="dim"> / ${p.sample} trận</small>` : '–'}</td>
        <td class="lb-fav">${p.fav.map(c => { const u = by.unit[c.carry] || {}; return `<a href="/comps/${c.id}/" title="${esc(c.name)} · ${c.n} trận">${img(u.icon, c.name)}</a>`; }).join('') || '<span class="dim">–</span>'}</td></tr>`).join('') || '<tr><td colspan="8">Không tìm thấy người chơi.</td></tr>';
    };
    el.innerHTML = `<div class="toolbar" style="gap:8px;flex-wrap:wrap"><div class="tabs" id="lb-tier" style="margin:0">${[['', 'Tất cả'], ['CHALLENGER', 'Thách Đấu'], ['GRANDMASTER', 'Đại Cao Thủ'], ['MASTER', 'Cao Thủ']].filter(([k]) => !k || L.players.some(p => p.tier === k)).map(([k, l]) => `<button data-t="${k}" class="${k === tier ? 'on' : ''}">${l}</button>`).join('')}</div>
      <input class="tb-input" id="lb-q" placeholder="Tìm Riot ID…" autocomplete="off" style="max-width:240px"></div>
      <div class="table-wrap"><table class="data lb"><thead><tr><th>#</th><th>Người chơi</th><th>Bậc</th><th>Điểm</th><th class="hide-sm">Số trận</th><th class="hide-sm">Về nhất</th><th class="hide-sm" title="Vị trí trung bình trong các trận bản ${esc(L.patch)} mà trang đã thu thập">Vị trí TB bản ${esc(L.patch)}</th><th>Hay chơi</th></tr></thead><tbody id="lb-rows"></tbody></table></div>
      <p class="note">Cập nhật ${dateVN(L.updatedAt)}. Bậc, LP, số trận và số lần về nhất lấy từ Riot Games API. Vị trí trung bình và đội hình hay chơi tính trên các trận bản ${esc(L.patch)} trang đã thu thập nên có thể ít hơn số trận thật. Muốn ẩn tên khỏi bảng, xem <a href="/chinh-sach/">Chính sách</a>.</p>`;
    $$('#lb-tier button').forEach(b => b.onclick = () => { tier = b.dataset.t; $$('#lb-tier button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $('#lb-q').oninput = e => { term = e.target.value; draw(); };
    draw();
  });
  return `${crumb([['Bảng Xếp Hạng']])}<h1>${esc(SEO().leaderboard().h1)}</h1>
  <p class="intro">Top người chơi DTCL máy chủ Việt Nam theo điểm LP, kèm đội hình họ hay chơi ở bản ${esc(pv())}. Bấm vào đội hình để xem cách chơi.</p>
  <div class="panel" id="lb-box"><p>Đang tải…</p></div>`;
}
function toastMsg(t) { const d = document.createElement('div'); d.className = 'toast-mini'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }
function pagePractice(q) {
  setSeo(SEO().practice());
  const tabs = [['ghep-do', 'Ghép trang bị'], ['toc-he', 'Đoán tộc hệ'], ['ti-le', 'Tỉ lệ ra tướng']];
  let tab = tabs.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'ghep-do';
  setTimeout(() => {
    const el = $('#practice');
    const draw = () => {
      if (tab === 'ghep-do') quiz(el, 'lt-ghep-do', itemQuiz);
      else if (tab === 'toc-he') quiz(el, 'lt-toc-he', traitQuiz);
      else { el.innerHTML = '<p>Máy tính tỉ lệ đã chuyển sang trang riêng có thêm máy tính lên cấp. <a href="/may-tinh-roll/">Mở Máy Tính Roll ›</a></p>'; rollCalc(el.appendChild(document.createElement('div'))); }
      history.replaceState(null, '', tab === 'ghep-do' ? '/luyen-tap/' : `/luyen-tap/?tab=${tab}`);
    };
    $$('#pr-tab button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('#pr-tab button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    draw();
  });
  return `${crumb([['Góc Luyện Tập']])}<h1>${esc(SEO().practice().h1)}</h1>
  <p class="intro">Luyện nhớ công thức trang bị, tộc hệ của tướng mùa ${esc(set())} và hiểu xác suất roll tướng. Điểm kỷ lục chỉ lưu trên máy của bạn.</p>
  <div class="tabs" id="pr-tab">${tabs.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div>
  <div class="panel" id="practice"></div>`;
}

// ---------- ĐỊNH TUYẾN
// ---------- LÕI NÂNG CẤP (số liệu tính từ trận xếp hạng; lõi Huyền Thoại không có vì Riot không cho hiện tỉ lệ thắng)
const GRADE = { 1: 'Bạc', 2: 'Vàng', 3: 'Kim Cương' };
const gradeChip = g => (g ? `<span class="grade g${g}">${GRADE[g]}</span>` : '');
const augFull = a => (by.augId && by.augId[a.id]) || a;
const augHref = a => `/augments/${augFull(a).slug || slug(a.name)}/`;
const augImg = (a, cls = '') => img(augFull(a).icon, a.name, `aug-ic g${augFull(a).grade || 0} ${cls}`);
const noAugs = () => `<div class="panel empty-note"><b>Chưa có số liệu lõi nâng cấp.</b><p>Số liệu này lấy từ trận xếp hạng do Riot API trả về. Lần cập nhật dữ liệu tới (lệnh <code>npm run update</code>) sẽ có.</p></div>`;

// Đội hình có hướng dẫn gợi ý lõi này (ban biên tập chọn trong admin)
// + đội hình ban biên tập gắn thẳng vào lõi ở admin (mục Gợi ý lõi)
function augGuideComps(id) {
  const add = (D.augpicks?.[id]?.add || []).map(k => D.comps.find(c => c.key === k)).filter(Boolean);
  const g = D.comps.filter(c => guideOf(c)?.coreAug === id || (guideOf(c)?.augs || []).includes(id));
  return [...new Set([...add, ...g])];
}
let augLookObj = null;
const augLook = () => (augLookObj && augLookObj.units === D.units ? augLookObj : (augLookObj = { units: D.units, traits: D.traits, items: D.items }));
// Gợi ý tự động: đội hình có tộc hệ / tướng mà chính lõi nhắc tới (không phải tỉ lệ thắng của lõi)
const augAutoCache = new Map();
function augAuto(a) {
  if (augAutoCache.has(a.id)) return augAutoCache.get(a.id);
  const p = D.augpicks?.[a.id] || {};
  const skip = new Set([...augGuideComps(a.id).map(c => c.key), ...(p.hide || [])]);
  const r = augComps(a, D.comps, augLook(), 12);
  // đội hình cần lõi riêng của tướng khác không được gợi ý cho lõi này
  const res = { off: !!p.off, targets: r.targets, list: p.off ? [] : r.list.filter(x => !skip.has(x.c.key) && (!needAug(x.c) || needAug(x.c).id === a.id)).slice(0, 6) };
  augAutoCache.set(a.id, res);
  return res;
}
const augRow = (c, extra = '') => `<a class="aug-row" href="/comps/${c.id}/"><span class="img cost-${by.unit[c.carry]?.cost || 1}">${img(by.unit[c.carry]?.icon, c.name)}</span><span class="ar-name">${esc(c.name)}${needAug(c) ? `<small class="ar-need">Chỉ khi có lõi ${esc(needAug(c).name)}</small>` : ''}${extra}</span>${c.editor ? '<span class="badge editor">Biên tập</span>' : tierBox(c.tier, 1)}</a>`;
// Lõi riêng của tướng → đội hình lấy đúng tướng đó làm chủ lực (đội biên tập theo lõi, hoặc đội admin đặt lõi chủ đạo)
function heroCompOf(a) {
  const hu = heroUnit(a); if (!hu) return null;
  const list = D.comps.filter(c => c.coreAug?.id === a.id);
  return list.find(c => c.carry === hu.id) || list.find(c => (c.units || []).some(u => u.id === hu.id)) || null;
}
function augHeroPanel(a, c) {
  const hu = heroUnit(a);
  const carry = c.units.find(u => u.id === hu.id) || c.units.find(u => u.carry) || {};
  const tank = c.units.find(u => u.tank) || null;
  const threes = c.units.filter(u => u.star >= 3).sort((x, y) => (y.id === hu.id) - (x.id === hu.id));
  const unitLink = u => `<a class="ahp-u" href="${unitHref(u)}" data-tip="unit:${esc(u.id)}"><span class="img cost-${(by.unit[u.id] || u).cost || 1}">${img((by.unit[u.id] || u).icon, u.name)}</span><span>${esc((by.unit[u.id] || u).name)}</span></a>`;
  const itemLink = it => `<a class="ahp-it" href="${itemHref(it)}" data-tip="item:${esc(it.id)}">${img(it.icon, it.name, 'item-ic')}<span>${esc(it.name)}</span></a>`;
  const build = (lbl, u) => u?.items?.length ? `<div class="ahp-key"><div class="ahp-lbl">${lbl}</div><div class="ahp-build">${unitLink(u)}<div class="ahp-row">${u.items.map(itemLink).join('')}</div></div></div>` : '';
  return `<div class="panel ahp">
    <h3>Đội Hình Đánh Theo Lõi Này</h3>
    <p class="ahp-lead">Lõi riêng của <b>${esc(hu.name)}</b>: chơi ${esc(hu.name)} làm chủ lực và nâng lên <b>3 sao</b>.</p>
    <p class="ahp-need"><b>Chỉ đánh đội này khi đã có lõi ${esc(a.name)}.</b> Không có lõi thì đội yếu hẳn, hãy chọn đội hình khác.</p>
    <a class="ahp-head" href="/comps/${c.id}/"><span class="ahp-name">${esc(c.name)}</span><span class="ahp-badges">${c.editor ? '<span class="badge editor">Biên tập</span>' : tierBox(c.tier, 1)}${styleBadge(c)}</span></a>
    <div class="ahp-units">${c.units.map(u => champ(u, { star: u.star, items: u.items, carry: u.carry })).join('')}</div>
    <div class="ahp-keys">
      <div class="ahp-key ahp-wide"><div class="ahp-lbl">Mục tiêu 3★</div><div class="ahp-row">${threes.map(unitLink).join('')}</div></div>
      ${build('Chủ lực', carry)}
      ${build('Đỡ đòn', tank)}
    </div>
    <a class="btn ghost ahp-go" href="/comps/${c.id}/">Xem cách chơi ${esc(c.name)}</a>
    ${c.editor ? `<p class="data-note" style="margin:10px 0 0">Ban biên tập soạn theo đội hình đang được chơi nhiều ở bản ${esc(pv())}. Đội này chưa có số liệu trận riêng: Riot không cho biết ai đã chọn lõi nào.</p>` : ''}
  </div>`;
}
function augCompsPanel(a) {
  const hu = heroUnit(a), hc = heroCompOf(a);
  const gc = augGuideComps(a.id).filter(c => c !== hc), au0 = augAuto(a);
  // lõi riêng của tướng: chỉ gợi ý thêm những đội cũng lấy tướng đó làm chủ lực
  const au = { ...au0, list: au0.list.filter(x => x.c !== hc && (!hu || x.c.carry === hu.id)) };
  const t = au.targets, names = [...t.traits.map(x => x.name), ...(t.hero ? [] : t.units.map(x => x.name))];
  const hero = t.hero && by.unit[t.hero];
  const what = hero ? `tướng ${esc(hero.name)}` : names.length ? names.slice(0, 4).map(n => `<b>${esc(n)}</b>`).join(', ') : '';
  let body = '';
  if (gc.length) body += `<div class="aug-sub">Ban biên tập chọn</div><div class="aug-list">${gc.map(c => augRow(c)).join('')}</div>`;
  if (au.list.length) body += `<div class="aug-sub">Gợi ý tự động${what ? ` theo ${what} có trong lõi` : ''}</div><div class="aug-list">${au.list.map(x => augRow(x.c, `<small class="ar-why">${x.why.map(esc).join(' · ')}</small>`)).join('')}</div>`;
  const heroP = hc ? augHeroPanel(a, hc) : '';
  if (hc && !body) return heroP;
  if (hc) return `${heroP}<div class="panel"><h3>Đội Hình Khác Lấy ${esc(hu.name)} Làm Chủ Lực</h3>${body}<p class="data-note" style="margin:10px 0 0">Riot không cung cấp tỉ lệ thắng của lõi.</p></div>`;
  if (!body) body = `<p style="margin:0">${what && !au.off ? `Chưa có đội hình nào trong dữ liệu đang đánh theo ${what}.` : 'Lõi này không gắn với tộc hệ hay tướng nào, nên hợp với hầu hết đội hình. Hãy chọn khi hiệu ứng có lợi cho đội bạn đang xếp.'}</p>`;
  const note = au.list.length ? 'Gợi ý tự động dựa vào tộc hệ và tướng có trong mô tả lõi. Với lõi tộc hệ, chỉ lấy đội hình đánh theo tộc hệ đó ở mốc chính (số bên cạnh là mốc tộc hệ đội đang kích), đội dọc xếp trước. Đây không phải tỉ lệ thắng của lõi: Riot không cung cấp số liệu lõi.' : gc.length ? 'Do ban biên tập chọn. Riot không cung cấp tỉ lệ thắng của lõi.' : 'Riot không cung cấp tỉ lệ thắng của lõi.';
  return `<div class="panel"><h3>Đội Hình Nên Chọn Lõi Này</h3>${body}<p class="data-note" style="margin:10px 0 0">${note}</p></div>`;
}
// Lõi riêng của một tướng (mã DA_<Tướng>19_HeroAugment)
function heroUnit(a) { const m = String(a?.id || '').match(/^DA_([A-Za-z]+\d+)_HeroAugment$/i); return m ? by.unit[`da_${m[1].toLowerCase()}`] || null : null; }
// Đội hình xoay quanh lõi riêng của một tướng: chỉ đánh được khi đã có đúng lõi đó
function needAug(c) { return c?.coreAug && heroUnit(c.coreAug) ? c.coreAug : null; }
const needAugWarn = c => { const a = needAug(c); return a ? `<div class="need-aug-warn"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01"/></svg><p><b>Chỉ đánh khi có lõi <a href="${augHref(a)}">${esc(a.name)}</a>.</b> Đội hình này xoay quanh lõi riêng của ${esc(heroUnit(a).name)}. Không có lõi này thì đừng ép đội, hãy chọn đội hình khác.</p></div>` : ''; };
function pageAugCatalog(q) {
  const list = D.augments;
  setSeo(SEO().augments(true));
  const isNew = a => /^DA_19_|^DA_\d+_/.test(a.id) && a.id.startsWith(`DA_${set()}_`);
  setTimeout(() => {
    let tab = ['moi', 'goi-y', 'tuong'].includes(q.get('loc')) ? q.get('loc') : '', term = '';
    const el = $('#aug-grid');
    const draw = () => {
      const t = slug(term);
      const rows = list.filter(a => (!t || slug(a.name + ' ' + (a.desc || '')).includes(t)) && (tab !== 'moi' || isNew(a)) && (tab !== 'goi-y' || heroCompOf(a) || augGuideComps(a.id).length || augAuto(a).list.length) && (tab !== 'tuong' || heroUnit(a)));
      el.innerHTML = rows.length ? rows.map(a => {
        const gc = augGuideComps(a.id), hc = heroCompOf(a), n = gc.length + augAuto(a).list.length;
        return `<a class="aug-card" href="/augments/${a.slug}/">${augImg(a, 'lg')}<div><b>${esc(a.name)}</b>${isNew(a) ? '<span class="badge tag">Mới</span>' : ''}${heroUnit(a) ? `<span class="aug-hero">Lõi của ${esc(heroUnit(a).name)}</span>` : ''}<p>${esc(String(a.desc || '').replace(/\n+/g, ' '))}</p>${hc ? `<small class="aug-gc">Có đội hình ${esc(heroUnit(a).name)} 3★ riêng</small>` : n ? `<small class="aug-gc">${gc.length ? `${gc.length} đội hình ban biên tập chọn` : `Hợp với ${n} đội hình`}</small>` : ''}</div></a>`;
      }).join('') : '<p class="data-note">Không tìm thấy lõi nào.</p>';
      $('#aug-count').textContent = `${rows.length} lõi`;
      const u = new URL(location.href); u.searchParams.delete('loc'); if (tab) u.searchParams.set('loc', tab);
      history.replaceState(null, '', u.pathname + u.search);
    };
    $$('#aug-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('#aug-tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    $('#aug-search').oninput = e => { term = e.target.value; draw(); };
    draw();
  });
  return `${crumb([['Lõi Nâng Cấp']])}
  <h1>${esc(SEO().augments(true).h1)}</h1>
  <p class="intro">Toàn bộ ${num(list.length)} lõi nâng cấp đang có trong mùa ${esc(set())}, kèm hiệu ứng bằng tiếng Việt. Mỗi lõi có gợi ý đội hình hợp, do ban biên tập chọn hoặc tự động theo tộc hệ và tướng mà lõi nhắc tới.</p>
  <div class="toolbar"><div class="tabs" id="aug-tabs" style="margin:0"><button data-t="">Tất Cả</button><button data-t="moi">Mới Mùa ${esc(set())}</button><button data-t="tuong">Lõi Tướng</button><button data-t="goi-y">Có Gợi Ý Đội Hình</button></div>
    <input id="aug-search" class="tb-input" placeholder="Tìm lõi theo tên hoặc hiệu ứng..." autocomplete="off"><span class="data-note" id="aug-count" style="margin:0"></span></div>
  <div class="aug-grid" id="aug-grid"></div>
  <p class="data-note">Từ cuối năm 2024 Riot không còn đưa lõi nâng cấp vào lịch sử đấu, nên không trang nào có tỉ lệ thắng thật của lõi. Tên, ảnh và hiệu ứng lấy từ Data Dragon của Riot.</p>`;
}

function pageAugments(q) {
  if (D.augments[0]?.catalog) return pageAugCatalog(q);
  setSeo(SEO().augments());
  const list = D.augments;
  if (list.length) setTimeout(() => {
    let grade = [1, 2, 3].includes(+q.get('grade')) ? +q.get('grade') : 0, stage = [1, 2, 3].includes(+q.get('stage')) ? +q.get('stage') : 0, term = '';
    const el = $('#aug-table');
    const st = a => (stage ? a.slots[stage - 1] : a);
    const cols = [
      { key: 'name', label: 'Lõi nâng cấp', render: a => `<a class="uname aug-name" href="/augments/${a.slug}/">${augImg(a)}<span>${esc(a.name)}</span></a>` },
      { key: 'tier', label: 'Tier', render: a => tierBox(a.tier, 1), sort: a => 'SABCD'.indexOf(a.tier) },
      { key: 'grade', label: 'Bậc', cls: 'hide-sm', render: a => gradeChip(a.grade) },
      { key: 'avg', label: 'Vị trí TB', render: a => `<span class="num ${avgClass(st(a).avg)}">${fmt(st(a).avg)}</span>`, sort: a => st(a).avg },
      { key: 'top4', label: 'Top 4', defAsc: false, render: a => `<span class="num">${pctf(st(a).top4)}</span>`, sort: a => st(a).top4 },
      { key: 'win', label: 'Top 1', defAsc: false, cls: 'hide-sm', render: a => `<span class="num">${stage ? '–' : pctf(a.win)}</span>` },
      { key: 'games', label: 'Số lần chọn', defAsc: false, render: a => `<span class="num">${num(st(a).games)}</span>`, sort: a => st(a).games },
      { key: 'comps', label: 'Hợp với', nosort: true, cls: 'hide-sm', render: a => `<span class="item-row">${a.comps.slice(0, 3).map(c => `<a class="mini-champ cost-${c.cost}" href="/comps/${c.id}/" title="${esc(c.name)}">${img(c.icon, c.name)}</a>`).join('') || '–'}</span>` },
    ];
    const draw = () => {
      const t = slug(term);
      sortableTable(el, list.filter(a => (!grade || a.grade === grade) && (!t || slug(a.name).includes(t)) && (!stage || a.slots[stage - 1].games >= 3)), cols, 'avg');
      const u = new URL(location.href);
      ['grade', 'stage'].forEach(k => u.searchParams.delete(k));
      if (grade) u.searchParams.set('grade', grade); if (stage) u.searchParams.set('stage', stage);
      history.replaceState(null, '', u.pathname + u.search);
    };
    $$('#aug-grade button').forEach(b => { b.classList.toggle('on', +b.dataset.g === grade); b.onclick = () => { grade = +b.dataset.g; $$('#aug-grade button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    const sel = $('#aug-stage'); sel.value = String(stage); sel.onchange = () => { stage = +sel.value; draw(); };
    $('#aug-search').oninput = e => { term = e.target.value; draw(); };
    draw();
  });
  const top = [...list].filter(a => a.games >= 20).sort((a, b) => a.avg - b.avg).slice(0, 4);
  return `${crumb([['Lõi Nâng Cấp']])}
  <h1>${esc(SEO().augments().h1)}</h1>
  <p class="intro">Xếp hạng lõi nâng cấp mùa ${esc(set())} bản ${esc(pv())} theo vị trí trung bình của người chọn lõi đó, tính từ trận xếp hạng cao. Lọc theo bậc Bạc, Vàng, Kim Cương hoặc theo lượt chọn 2-1, 3-2, 4-2.</p>
  ${demoFlag()}${dataNote()}
  ${list.length ? `${top.length ? `<div class="aug-podium">${top.map((a, i) => `<a class="aug-top" href="/augments/${a.slug}/"><span class="rank">#${i + 1}</span>${augImg(a, 'lg')}<b>${esc(a.name)}</b><span class="num ${avgClass(a.avg)}">${fmt(a.avg)}</span><small>${num(a.games)} lần chọn</small></a>`).join('')}</div>` : ''}
  <div class="toolbar"><div class="tabs" id="aug-grade" style="margin:0"><button data-g="0">Tất Cả</button><button data-g="1">Bạc</button><button data-g="2">Vàng</button><button data-g="3">Kim Cương</button></div>
    <input id="aug-search" class="tb-input" placeholder="Tìm lõi..." autocomplete="off">
    <select id="aug-stage"><option value="0">Mọi lượt chọn</option><option value="1">Chọn ở 2-1</option><option value="2">Chọn ở 3-2</option><option value="3">Chọn ở 4-2</option></select></div>
  <div id="aug-table"></div>
  <p class="data-note">Lõi gắn với Huyền Thoại không có trong bảng vì Riot không cho hiện tỉ lệ thắng của loại lõi này. Bậc lõi lấy theo ảnh biểu tượng của Riot.</p>` : noAugs()}`;
}

function pageAugment(s) {
  const a = by.augSlug[s];
  if (!a) return page404();
  setSeo(SEO().augment(a));
  if (a.catalog) {
    return `${crumb([['Lõi Nâng Cấp', '/augments/'], [esc(a.name)]])}
  <div class="with-sidebar"><div>
    <div class="aug-head">${augImg(a, 'xl')}<div><h1>${esc(a.name)}</h1><div class="meta"><span class="pill">Mùa ${esc(set())}</span><span class="pill">Bản ${esc(pv())}</span></div></div></div>
    ${a.desc ? `<div class="panel"><h3>Hiệu Ứng</h3><p style="white-space:pre-line;margin:0">${esc(a.desc)}</p></div>` : ''}
    ${augCompsPanel(a)}
  </div>${sidebar()}</div>`;
  }
  return `${crumb([['Lõi Nâng Cấp', '/augments/'], [esc(a.name)]])}
  <div class="with-sidebar"><div>
    <div class="aug-head">${augImg(a, 'xl')}<div><h1>${esc(a.name)} ${tierBox(a.tier)}</h1><div class="meta">${gradeChip(a.grade)}<span class="pill">Bản ${esc(pv())}</span></div></div></div>
    ${demoFlag()}${dataNote(`${esc(a.name)}: <b>${num(a.games)} lần chọn</b>`)}
    ${a.desc ? `<div class="panel"><h3>Hiệu Ứng</h3><p style="white-space:pre-line;margin:0">${esc(String(a.desc).replace(/\\n/g, '\n'))}</p></div>` : ''}
    ${statCards(a)}
    <div class="grid2">
      <div class="panel"><h3>Phân Bố Thứ Hạng</h3>${distChart(a.placements)}</div>
      <div class="panel"><h3>Theo Lượt Chọn</h3><div class="table-wrap"><table class="data"><thead><tr><th>Lượt</th><th>Vị trí TB</th><th>Top 4</th><th>Số lần</th></tr></thead><tbody>
        ${a.slots.map(x => `<tr><td>Lõi ${x.slot} <small>(${x.stage})</small></td><td class="num ${avgClass(x.avg)}">${fmt(x.avg)}</td><td class="num">${pctf(x.top4)}</td><td class="num">${num(x.games)}</td></tr>`).join('')}
      </tbody></table></div><p class="data-note" style="margin:10px 0 0">Cùng một lõi, chọn sớm hay muộn cho kết quả khác nhau.</p></div>
    </div>
    <div class="panel"><h3>Đội Hình Hợp Nhất</h3>${a.comps.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Đội hình</th><th>Vị trí TB</th><th>Top 4</th><th>Số trận</th></tr></thead><tbody>
      ${a.comps.map(c => `<tr><td><a class="uname" href="/comps/${c.id}/"><span class="img cost-${c.cost}">${img(c.icon, c.name)}</span>${esc(c.name)}</a></td><td class="num ${avgClass(c.avg)}">${fmt(c.avg)}</td><td class="num">${pctf(c.top4)}</td><td class="num">${num(c.games)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p>Chưa đủ trận để biết.</p>'}</div>
  </div>${sidebar()}</div>`;
}

// Đội hình tự soạn: nói rõ không có số liệu, dẫn sang đội hình từ số liệu gần giống nếu có
function editorNote(c) {
  const m = c.dataMatch && by.comp[c.dataMatch];
  return `<p class="data-note ed-note"><span class="badge editor">Biên tập</span> Đội hình do ban biên tập ${esc(D.meta.siteName || '')} soạn${c.by ? ` (${esc(c.by)})` : ''}${c.updatedAt ? `, cập nhật ${dateVN(c.updatedAt)}` : ''}. Chưa có số liệu trận cho đội hình này nên không có vị trí trung bình hay tỉ lệ top 4.${m ? ` Đội hình gần giống có số liệu: <a href="/comps/${esc(m.id)}/">${esc(m.name)}</a> (${num(m.games)} trận).` : ''}</p>`;
}
// ---------- LỐI CHƠI (tự tính từ cấp cuối trận và số tướng rẻ lên 3 sao)
const styleBadge = c => (c.style ? `<span class="badge style ${c.style.type}" title="${c.style.override ? 'Ban biên tập chọn' : `Cấp trung bình ${c.style.avgLevel}`}">${esc(c.style.label)}</span>` : `<span class="badge lv">Lv ${c.level}</span>`);
function stylePanel(c) {
  const s = c.style;
  if (!s) return '';
  if (s.override && !s.levels?.length) {
    const stars = c.units.filter(u => u.star >= 3);
    return `<div class="panel style-panel"><h3>Lối Chơi <span class="badge style ${s.type}">${esc(s.label)}</span></h3>
      <div class="dp-lv">${s.path.map(l => `<span class="badge lv">Lv ${l}</span>`).join('<span class="dp-arrow">›</span>')}</div>
      ${stars.length ? `<p style="margin:12px 0 0">Mục tiêu 3 sao: ${stars.map(u => `<a href="${unitHref(u)}"><b>${esc(u.name)}</b></a>`).join(', ')}</p>` : ''}
      <p class="data-note" style="margin:10px 0 0">Lối chơi do ban biên tập chọn.</p></div>`;
  }
  const max = Math.max(...s.levels.map(l => l.pct), 1);
  return `<div class="panel style-panel"><h3>Lối Chơi <span class="badge style ${s.type}">${esc(s.label)}</span></h3>
    <div class="lv-bars">${s.levels.map(l => `<div class="${l.level === s.mode ? 'on' : ''}"><b>Cấp ${l.level}</b><span class="bar"><i style="width:${(l.pct / max) * 100}%"></i></span><span class="num">${l.pct.toFixed(0)}%</span></div>`).join('')}</div>
    <dl class="style-facts"><div><dt>Cấp trung bình</dt><dd>${s.avgLevel}</dd></div><div><dt>Lên được cấp 8</dt><dd>${pctf(s.lv8)}</dd></div><div><dt>Lên được cấp 9</dt><dd>${pctf(s.lv9)}</dd></div><div><dt>Có tướng 1–3 vàng 3★</dt><dd>${pctf(s.low3)}</dd></div></dl>
    <p class="data-note" style="margin:10px 0 0">${s.override ? `Lối chơi do ban biên tập chọn${s.auto?.label ? ` (số liệu tự tính: ${esc(s.auto.label)})` : ''}. Biểu đồ trên vẫn` : 'Tự'} tính từ ${num(c.games)} trận: cấp độ lúc hết trận và số tướng rẻ lên 3 sao (Riot có trả hai thông tin này).</p></div>`;
}
function compAugPanel(c) {
  if (!c.augments?.length) return '';
  return `<div class="panel"><h3>Lõi Nâng Cấp Hợp Nhất</h3><div class="aug-list">${c.augments.map(a => `<a class="aug-row" href="${augHref(a)}">${augImg(a)}<span class="ar-name">${esc(a.name)}</span><b class="num ${avgClass(a.avg)}">${fmt(a.avg)}</b><small>${num(a.games)} trận</small></a>`).join('')}</div>
    <p class="data-note" style="margin:10px 0 0">Vị trí trung bình của đội hình này khi có lõi đó.</p></div>`;
}

// ---------- BÀN CỜ (4 hàng × 7 ô). Ô số i = hàng * 7 + cột, hàng 0 là hàng trên cùng (hàng trước)
const ROWS = 4, COLS = 7;
function hexBoard(cells, { edit = false, id = '', sel = null } = {}) {
  let h = `<div class="hexboard${edit ? ' edit' : ''}"${id ? ` id="${id}"` : ''}>`;
  for (let r = 0; r < ROWS; r++) {
    h += `<div class="hex-row${r % 2 ? ' odd' : ''}">`;
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c, x = cells[i], u = x && by.unit[x.id];
      h += `<div class="hex${u ? ` has cost-${u.cost}` : ''}${sel === i ? ' sel' : ''}" data-i="${i}"${u && edit ? ' draggable="true"' : ''}>
        <span class="hex-in">${u ? img(u.icon, u.name) : ''}</span>${u && x.star > 1 ? `<span class="hex-star s${x.star}">${'★'.repeat(x.star)}</span>` : ''}${u ? `<span class="hex-name">${esc(u.name)}</span>` : ''}</div>`;
    }
    h += '</div>';
  }
  return h + '</div>';
}
function boardCells(c) {
  const b = (D.boards || {})[c.key];
  if (!b?.cells || !Object.keys(b.cells).length) return null;
  const cells = {};
  for (const [i, id] of Object.entries(b.cells)) { const cu = c.units.find(u => u.id === id); cells[+i] = { id, star: (b.stars || {})[i] || cu?.star || 2 }; }
  return { cells, note: b.note || '' };
}
// Đồ chống chịu (giống bên tính số liệu): tướng cầm các món này thường đứng hàng trước
const TANK_ITEM_RE = /Warmog|BrambleVest|Gargoyle|DragonsClaw|SpiritVisage|Redemption|Sunfire|SteadfastHeart|ProtectorsVow|Evenshroud|FrozenHeart|NightHarvester|TacticiansShield|Randuin/i;
// Không có vị trí do admin xếp: gợi ý tự động — chủ lực + người cầm đồ tấn công đứng hàng sau, còn lại đứng hàng trước
function autoBoard(c) {
  // Vai trò lấy từ đồ tướng đó hay cầm ở mọi trận (units.json › role); thiếu số liệu thì đoán theo đồ trong đội hình này
  const roleOf = u => {
    const r = by.unit[u.id]?.role;
    if (u.carry) return r === 'fighter' || r === 'front' ? 'fighter' : 'back';
    if (r) return r === 'mid' ? 'fighter' : r;
    const its = (u.items || []).filter(it => !/Emblem|ThiefsGloves/i.test(it.id));
    if (its.length) return its.filter(it => TANK_ITEM_RE.test(it.id)).length * 2 >= its.length ? 'front' : 'back';
    return 'mid';
  };
  const by3 = { front: [], fighter: [], mid: [], back: [] };
  for (const u of c.units) by3[roleOf(u)].push(u);
  by3.back.sort((a, b) => (b.carry - a.carry) || (b.items.length - a.items.length) || (b.cost - a.cost));
  by3.front.sort((a, b) => (b.items.length - a.items.length) || (b.cost - a.cost));
  by3.mid.sort((a, b) => b.cost - a.cost);
  const cells = {};
  const place = (row, list, order) => list.slice(0, 7).forEach((u, k) => { cells[row * COLS + order[k]] = { id: u.id, star: u.star || 2 }; });
  // hàng 0 = hàng đầu (gần đối thủ), hàng 3 = hàng cuối
  place(3, by3.back, [0, 6, 1, 5, 2, 4, 3]);
  by3.fighter.sort((a, b) => (b.carry - a.carry) || (b.items.length - a.items.length) || (b.cost - a.cost));
  // tướng cận chiến: lấp chỗ trống hàng đầu nếu ít tướng đỡ đòn, còn lại đứng hàng 2 (ngay sau hàng đầu)
  const frontFill = by3.front.length < 3 ? by3.fighter.splice(0, 3 - by3.front.length) : [];
  place(0, [...by3.front, ...frontFill], [3, 2, 4, 1, 5, 0, 6]);
  place(1, [...by3.front.slice(7), ...by3.fighter, ...by3.mid], [3, 2, 4, 1, 5, 0, 6]);
  if (by3.back.length > 7) place(2, by3.back.slice(7), [3, 2, 4, 1, 5, 0, 6]);
  return { cells, note: '', auto: true };
}
// Đường lên cấp gợi ý từ lối chơi (Riot chỉ cho cấp cuối trận, không có thời điểm lên cấp)
function levelPath(c) {
  const st = c.style || {}, share = l => (st.levels || []).filter(x => x.level >= l).reduce((a, x) => a + x.pct, 0);
  if (st.override && st.path) return st.path;
  if (st.type === 'reroll') { const r = st.roll || Math.min(st.mode || 7, 7); return share(8) >= 40 ? [r, 8] : [r]; }
  if (st.type === 'fast9') return share(10) >= 25 ? [8, 9, 10] : [8, 9];
  if (st.type === 'fast8') return share(9) >= 35 ? [8, 9] : [8];
  return [7, 8];
}
// Lõi gợi ý: ban biên tập chọn > số liệu (khi Riot có trả lõi) > lõi riêng của các tướng trong đội
function compAugs(c) {
  const g = guideOf(c);
  const ga = [...new Set([g?.coreAug, ...(g?.augs || [])].filter(Boolean))].map(id => by.augId[id]).filter(Boolean);
  if (ga.length) return { list: ga, src: 'guide' };
  if (c.augments?.length) return { list: c.augments, src: 'data' };
  // Không có lõi do ban biên tập chọn: lõi riêng của CHÍNH chủ lực (không lấy lõi của tướng phụ, vd. Sett trong
  // đội Aphelios), rồi lõi tộc hệ mà chính trang lõi đó cũng gợi ý đội này (cùng một luật: đội dọc theo tộc hệ,
  // đúng điều kiện số tướng ghi trong lõi, vd. Biệt Đội Nhỏ chỉ khi ít hơn 3 Heartsteel).
  const carry = c.units.find(u => u.carry) || by.unit[c.carry];
  const hero = carry ? (D.augments || []).filter(a => heroUnit(a)?.id === carry.id) : [];
  const look = augLook();
  const rank = a => (/Circlet/i.test(a.id) ? 0 : /Crown/i.test(a.id) ? 1 : /PrismaticTour/i.test(a.id) ? 3 : 2);
  const traitAugs = (D.augments || []).filter(a => !heroUnit(a)).map(a => ({ a, r: augComps(a, [c], look, 1) }))
    .filter(x => x.r.targets.traits.length && x.r.list.length)
    .sort((x, y) => (y.r.list[0].score - x.r.list[0].score) || (rank(x.a) - rank(y.a))).slice(0, 5).map(x => x.a);
  return { list: [...new Set([...hero, ...traitAugs])], src: 'auto' };
}
// Các giai đoạn: bàn cờ cuối trận + bàn cờ ở cấp thấp hơn (lấy từ ván kết thúc sớm của đội hình này)
function compStages(c) {
  const fin = boardCells(c) || autoBoard(c);
  const out = [{ key: 'cuoi', label: 'Cuối Trận', level: c.style?.mode || c.level, cells: fin.cells, auto: fin.auto, note: fin.note }];
  const st = (c.stages || []).filter(x => x.level < (c.style?.mode || c.level)).slice(-2);
  const names = st.length === 2 ? [['dau', 'Đầu Trận'], ['giua', 'Giữa Trận']] : [['giua', 'Giữa Trận']];
  const pre = st.map((x, i) => {
    const us = x.units.map(e => { const cu = c.units.find(u => u.id === e.id); const u = by.unit[e.id]; return u ? { ...u, items: [], carry: cu?.carry || false, star: cu?.star === 3 ? 3 : 2 } : null; }).filter(Boolean);
    return { key: names[i][0], label: names[i][1], level: x.level, cells: autoBoard({ units: us }).cells, auto: true, games: x.games };
  });
  return [...pre, ...out];
}
window.__stage = (btn, cid, k) => {
  const c = by.comp[cid]; if (!c) return;
  const sg = compStages(c)[k], box = btn.closest('.dp-board');
  $$('.dp-stage button', box).forEach(b => b.classList.toggle('on', b === btn));
  $('.dp-hex', box).innerHTML = hexBoard(sg.cells);
  $('.dp-stage-note', box).innerHTML = stageNote(sg);
};
const stageNote = sg => sg.key === 'cuoi'
  ? (sg.auto ? 'Vị trí gợi ý tự động theo vai trò: đỡ đòn hàng đầu, cận chiến hàng thứ hai, bắn xa và pháp sư hàng cuối.' : `Vị trí do ban biên tập ${esc(D.meta.siteName || '')} xếp.`)
  : `Đội hình hay gặp ở <b>cấp ${sg.level}</b>, tính từ ${num(sg.games)} ván đội hình này kết thúc ở cấp ${sg.level}. Riot chỉ ghi bàn cờ cuối ván nên đây là hình mẫu gần đúng.`;
function deployPanel(c) {
  const g = guideOf(c);
  const stages = compStages(c);
  const fin = stages.length - 1;
  const carry = c.units.find(u => u.carry);
  const holders = c.units.filter(u => u.items.length).sort((a, b) => (b.carry - a.carry) || (b.items.length - a.items.length));
  const flex = c.units.filter(u => u.flex);
  const swaps = (c.swaps || []).filter(s => by.unit[s.to] && !flex.some(f => f.id === s.to));
  const early = (g?.early?.length ? g.early : autoEarly(c)).map(id => c.units.find(u => u.id === id) || by.unit[id]).filter(Boolean);
  const aug = compAugs(c);
  const builds = holders.flatMap(u => (u.builds || []).map(b => ({ u, ...b }))).sort((a, b) => (b.u.carry - a.u.carry) || (a.avg - b.avg)).slice(0, 3);
  const itemsPath = u => u.items.map(it => itemIcon(it)).join('<span class="dp-arrow">›</span>');
  const texts = [['Điều Kiện Chơi', g?.cond], ['Mẹo Mở Khóa', g?.unlock]].filter(([, t]) => t?.html);
  return `<div class="deploy">
    <div class="dp-main">
      <div class="dp-sec dp-board"><div class="dp-board-h"><h4>Đội Hình</h4>${stages.length > 1 ? `<div class="dp-stage">${stages.map((sg, k) => `<button type="button" class="${k === fin ? 'on' : ''}" onclick="__stage(this,'${esc(c.id)}',${k})">${sg.label}<small>Lv ${sg.level}</small></button>`).join('')}</div>` : ''}</div>
        <div class="dp-hex">${hexBoard(stages[fin].cells)}</div>
        <p class="data-note dp-stage-note">${stageNote(stages[fin])}</p>
        ${stages[fin].note ? `<p class="board-note">${esc(stages[fin].note)}</p>` : ''}</div>
      <div class="dp-row dp-row3">
        <div class="dp-sec"><h4>Tướng Đầu Trận</h4><div class="dp-early">${early.map(u => champ(u, { showName: false })).join('')}</div>${g?.early?.length ? '' : '<p class="data-note">Gợi ý: tướng rẻ cùng tộc hệ trong đội hình.</p>'}</div>
        <div class="dp-sec"><h4>Trang Bị Ưu Tiên</h4>${carry && carry.items.length ? `<div class="dp-items">${champ(carry, { showName: false })}<span class="dp-arrow">›</span>${itemsPath(carry)}</div>` : '<p class="data-note">Chưa đủ dữ liệu.</p>'}</div>
        <div class="dp-sec"><h4>Lên Cấp</h4><div class="dp-lv">${levelPath(c).map(l => `<span class="badge lv">Lv ${l}</span>`).join('<span class="dp-arrow">›</span>')}</div><p class="data-note">${esc(c.style?.label || '')}${c.style?.levels?.length ? ` · cấp cuối hay gặp: ${c.style.levels.filter(x => x.pct >= 10).map(x => `${x.level} (${Math.round(x.pct)}%)`).join(', ')}` : ''}</p></div>
      </div>
      <div class="dp-actions">${copyBtn(c, 'ghost')}<a class="btn ghost sm" href="/team-builder/?comp=${encodeURIComponent(c.id)}">Mở Team Builder</a></div>
    </div>
    <aside class="dp-side">
      ${aug.list.length ? `<div class="dp-sec"><h4>Lõi Nâng Cấp</h4><div class="dp-augs">${aug.list.slice(0, 6).map(a => `<a href="${augHref(a)}" data-tip="aug:${esc(a.id)}" aria-label="${esc(a.name)}">${augImg(a)}</a>`).join('')}</div>${aug.src === 'auto' ? '<p class="data-note">Riot không công bố lõi trong dữ liệu trận. Đây là gợi ý tự động theo tộc hệ chính của đội và lõi riêng của chủ lực (nếu có).</p>' : ''}</div>` : ''}
      ${flex.length || swaps.length ? `<div class="dp-sec"><h4>Flex Tướng</h4>
        ${flex.length ? `<div class="dp-flex"><span class="badge tag">Flex</span><span class="dp-arrow">›</span>${flex.map(u => `<span class="dp-fx">${champ(u, { showName: false, flex: true, rate: u.rate })}<small>${u.rate}%</small></span>`).join('')}</div>` : ''}
        ${swaps.map(s => `<div class="dp-flex">${s.from && by.unit[s.from] ? champ(by.unit[s.from], { showName: false }) : '<span class="badge tag">Thêm</span>'}<span class="dp-arrow">›</span>${champ(by.unit[s.to], { showName: false })}<small>khi lên Lv ${s.level}</small></div>`).join('')}</div>` : ''}
      ${builds.length ? `<div class="dp-sec"><h4>Build Khác</h4><div class="dp-builds">${builds.map(b => `<div class="dp-build" title="${esc(b.u.name)}: ${b.items.map(i => esc(i.name)).join(', ')} · ${num(b.games)} trận">${champ(b.u, { showName: false, items: b.items })}<small class="${avgClass(b.avg)}">TB ${fmt(b.avg)}</small></div>`).join('')}</div><p class="data-note">Bộ đồ khác của người cầm đồ, vị trí TB khi dùng bộ đó.</p></div>` : ''}
      ${c.emblems?.length ? `<div class="dp-sec"><h4>Ấn Hay Dùng</h4>${c.emblems.map(e => `<div class="dp-emb">${itemIcon(e.item)}<small><b>${e.rate}%</b> số ván</small><span class="dp-arrow">›</span>${e.holders.filter(h => by.unit[h.unit]).map(h => `<span class="dp-emb-h">${champ(by.unit[h.unit], { showName: false })}<small>${h.share}%</small></span>`).join('')}</div>`).join('')}<p class="data-note">Ấn hay có trong đội hình và tướng hay cầm Ấn đó.</p></div>` : ''}
      ${holders.length > 1 ? `<div class="dp-sec"><h4>Người Cầm Đồ</h4><div class="dp-holders">${holders.slice(0, 4).map(u => champ(u, { showName: false, items: u.items })).join('')}</div></div>` : ''}
      <div class="dp-sec"><h4>Tộc Hệ</h4><div class="dp-traits">${c.traits.map(traitChip).join('')}</div></div>
    </aside>
    ${texts.length || g?.prio?.length ? `<div class="dp-guide">${texts.map(([h, t]) => `<div class="gd-block"><h4>${h}</h4><div class="gd-text">${t.html}</div></div>`).join('')}${g?.prio?.length ? `<div class="gd-block"><h4>Nâng Cấp Ưu Tiên</h4><div class="gd-prio">${g.prio.map(k => `<span class="gd-chip ${k}">${esc(PRIO_LABEL[k]?.[0] || k)}</span>`).join('<span class="dp-arrow">→</span>')}</div>${g.prioNote?.html ? `<div class="gd-text">${g.prioNote.html}</div>` : ''}</div>` : ''}</div>` : ''}
  </div>`;
}
// ---------- Hướng dẫn chơi (ban biên tập viết trong admin › Hướng dẫn đội hình)
const guideOf = c => (D.guides || {})[c.key] || null;
const PRIO_LABEL = { 'kinh-te': ['Kinh Tế', 'coin'], 'trang-bi': ['Trang Bị', 'box'], combat: ['Combat', 'sword'] };
// Chưa có hướng dẫn: gợi ý tướng đầu trận = các tướng rẻ nhất của đội hình (ưu tiên 1–2 vàng, cùng tộc hệ)
function autoEarly(c) {
  // tướng ≤3 vàng có trong đội hình hoặc trong bàn cờ cấp thấp nhất, ưu tiên rẻ và hay có mặt
  const low = (c.stages || [])[0]?.units || [];
  const pool = new Map();
  for (const u of c.units) if (u.cost <= 3) pool.set(u.id, { id: u.id, cost: u.cost, rate: u.rate });
  for (const e of low) { const u = by.unit[e.id]; if (u && u.cost <= 3) pool.set(e.id, { id: e.id, cost: u.cost, rate: Math.max(e.rate, pool.get(e.id)?.rate || 0) }); }
  return [...pool.values()].sort((a, b) => (a.cost - b.cost) || (b.rate - a.rate)).slice(0, 4).map(x => x.id);
}
function guidePanel(c) {
  const g = guideOf(c);
  const early = (g?.early?.length ? g.early : autoEarly(c)).map(id => c.units.find(u => u.id === id) || by.unit[id]).filter(Boolean);
  const texts = [['Điều Kiện Chơi', g?.cond], ['Mẹo Mở Khóa', g?.unlock]].filter(([, t]) => t?.html);
  const prio = g?.prio?.length ? `<div class="gd-block"><h4>Nâng Cấp Ưu Tiên</h4><div class="gd-prio">${g.prio.map(k => `<span class="gd-chip ${k}">${esc(PRIO_LABEL[k]?.[0] || k)}</span>`).join('<span class="dp-arrow">→</span>')}</div>${g.prioNote?.html ? `<div class="gd-text">${g.prioNote.html}</div>` : ''}</div>` : '';
  const gAugs = [...new Set([g?.coreAug, ...(g?.augs || [])].filter(Boolean))].map(id => by.augId[id]).filter(Boolean);
  const augBlock = gAugs.length ? `<div class="gd-block"><h4>Lõi Nên Chọn</h4><div class="gd-augs">${gAugs.map(a => `<a href="${augHref(a)}" data-tip="aug:${esc(a.id)}"${a.id === g.coreAug ? ' class="core"' : ''}>${augImg(a)}<span>${esc(a.name)}</span>${a.id === g.coreAug ? '<em>Chủ đạo</em>' : ''}</a>`).join('')}</div>${g.augNote?.html ? `<div class="gd-text">${g.augNote.html}</div>` : ''}</div>` : '';
  const right = texts.map(([h, t]) => `<div class="gd-block"><h4>${h}</h4><div class="gd-text">${t.html}</div></div>`).join('') + prio + augBlock;
  const earlyBoard = autoBoard({ units: early.map(u => ({ ...u, items: [], carry: false, star: 1 })) }).cells;
  return `<div class="panel guide"><div class="gd-grid">
    <div class="gd-early"><div class="gd-early-h"><b>Đầu Trận</b><span class="dp-arrow">›</span>${early.map(u => champ(u, { showName: false })).join('')}</div>
      ${hexBoard(earlyBoard)}
      ${g?.early?.length ? '' : '<p class="data-note">Gợi ý tự động từ các tướng rẻ trong đội hình.</p>'}</div>
    <div class="gd-side">${right || `<p class="data-note">Ban biên tập ${esc(D.meta.siteName || '')} chưa viết hướng dẫn cho đội hình này. Hãy xem phần trang bị và số liệu bên dưới.</p>`}
      ${g?.by ? `<p class="gd-by">Hướng dẫn bởi <b>${esc(g.by)}</b>${g.updatedAt ? ` · cập nhật ${dateVN(g.updatedAt)}` : ''}</p>` : ''}</div>
  </div></div>`;
}
function tipsPanel(c) {
  const g = guideOf(c);
  return g?.tips?.html ? `<h2 class="sec-h">Mẹo Bổ Sung</h2><div class="panel gd-text">${g.tips.html}</div>` : '';
}
function itemAnalysis(c) {
  const holders = c.units.filter(u => u.items.length).sort((a, b) => (b.carry - a.carry) || (b.items.length - a.items.length));
  if (!holders.length) return '';
  return `<div class="panel"><h3>Phân Tích Trang Bị</h3><div class="ia-list">${holders.map(u => `<div class="ia-row">
      ${champ(u, { showName: false, carry: u.carry })}<div class="ia-name"><b>${esc(u.name)}</b><small>${c.editor ? (u.carry ? 'Chủ lực' : u.tank ? 'Đỡ đòn' : 'Cầm đồ') : `${u.rate}% số trận`}</small></div>
      <span class="ia-lbl">Core</span><span class="item-row">${u.items.map(it => itemIcon(it)).join('')}</span>
      ${u.alt?.length ? `<span class="ia-lbl">Thay Thế</span><span class="item-row alt">${u.alt.map(it => itemIcon(it)).join('')}</span>` : ''}
    </div>`).join('')}</div>
    ${guideOf(c)?.itemNote?.html ? `<div class="gd-text ia-note">${guideOf(c).itemNote.html}</div>` : ''}
    <p class="data-note" style="margin:10px 0 0">${c.editor ? 'Trang bị do ban biên tập chọn.' : 'Core: 3 món hay cầm nhất. Thay thế: các món cũng hay gặp khi thiếu đồ chính.'}</p></div>`;
}
function boardPanel(c) {
  const b = boardCells(c);
  if (!b) return '';
  return `<div class="panel board-panel"><h3>Cách Xếp Vị Trí</h3><div class="board-wrap"><div><span class="row-label">Hàng trước</span>${hexBoard(b.cells)}<span class="row-label">Hàng sau</span></div>
    <div class="board-side">${b.note ? `<p class="board-note">${esc(b.note)}</p>` : ''}<p class="data-note">Vị trí do ban biên tập ${esc(D.meta.siteName || '')} xếp tay. Dữ liệu trận của Riot không có vị trí tướng.</p>
    <a class="btn ghost sm" href="/team-builder/?comp=${encodeURIComponent(c.id)}">Mở trong Team Builder</a></div></div></div>`;
}

// ---------- Thẻ thông tin khi rê chuột / chạm vào lõi, trang bị (giống metatft.gg)
// Máy tính: rê chuột là hiện. Điện thoại: chạm lần 1 hiện thẻ, chạm lần 2 mở trang chi tiết.
const tipBox = (() => { const d = document.createElement('div'); d.className = 'tipcard'; d.hidden = true; d.setAttribute('role', 'tooltip'); document.body.appendChild(d); return d; })();
let tipFor = null;
function tipHtml(key) {
  const [kind, id] = key.split(/:(.+)/);
  if (kind === 'aug') {
    const a = by.augId[id] || D.augments.find(x => x.id === id); if (!a) return '';
    const hu = heroUnit(a);
    return `<div class="tc-h">${augImg(a)}<div><b>${esc(a.name)}</b>${hu ? `<small>Lõi riêng của ${esc(hu.name)}</small>` : a.avg ? `<small>Vị trí TB ${fmt(a.avg)} · ${num(a.games)} trận</small>` : ''}</div></div>${a.desc ? `<p>${esc(a.desc)}</p>` : ''}`;
  }
  if (kind === 'unit') {
    const u = by.unit[id]; if (!u) return '';
    const c = unlockOf(u), st = u.stats || {}, ab = u.ability;
    const traits = (u.traits || []).map(t => by.trait[t.id] || t);
    const top = [...(u.items || [])].sort((a, b) => (b.games || 0) - (a.games || 0)).slice(0, 3);
    const cost = Math.min(u.cost, 7);
    const abHtml = ab?.name || ab?.desc
      ? `<div class="tcu-sec"><div class="tcu-abh"><b>${esc(ab.name || 'Kỹ năng')}</b>${st.mana ? `<span class="tcu-mana">Năng lượng ${st.initialMana ?? 0}/${st.mana}</span>` : ''}</div>${ab.desc ? `<p>${esc(String(ab.desc).replace(/\\n/g, '\n'))}</p>` : ''}</div>`
      : `<div class="tcu-sec tcu-miss">Chưa có mô tả kỹ năng của mùa này. Phần này sẽ tự hiện khi Riot công bố dữ liệu kỹ năng.</div>`;
    return `<div class="tcu">
      <div class="tcu-art cost-${cost}">${img(u.tile || u.icon, u.name)}<div class="tcu-cap"><b>${c ? `<span class="tcu-lock">${LOCK_SVG}</span>` : ''}${esc(u.name)}</b><span class="tcu-cost costc-${cost}"><span class="coin c${cost}"></span>${u.cost}</span></div></div>
      ${traits.length ? `<div class="tcu-traits">${traits.map(t => `<span>${img(t.icon, t.name)}${esc(t.name)}</span>`).join('')}</div>` : ''}
      ${abHtml}
      ${c ? `<div class="tcu-sec tcu-ul"><div class="tcu-ulh"><span class="ul-ic">${LOCK_SVG}</span>Cách mở khoá${ulLevel(c)}</div><p>${condHtml(c)}</p>${c.note ? `<small>${esc(c.note)}</small>` : ''}</div>` : ''}
      ${u.games ? `<div class="tcu-stat">${u.tier ? tierBox(u.tier, 1) : ''}<span>TB <b class="${avgClass(u.avg)}">${fmt(u.avg)}</b></span><span>Top 4 <b>${pctf(u.top4)}</b></span>${top.length ? `<span class="tcu-items" title="Trang bị hay lên">${top.map(it => img(it.icon, it.name, 'item-ic')).join('')}</span>` : ''}</div>` : ''}
      <a class="tcu-more" href="${unitHref(u)}">Xem chi tiết ${esc(u.name)} ›</a>
    </div>`;
  }
  if (kind === 'item') {
    const it = by.itemId[id]; if (!it) return '';
    const from = (it.from || []).map(f => by.itemId[f]).filter(Boolean);
    return `<div class="tc-h">${img(it.icon, it.name, 'item-ic')}<div><b>${esc(it.name)}</b>${it.avg ? `<small>Vị trí TB ${fmt(it.avg)}${it.tier ? ` · Hạng ${esc(it.tier)}` : ''}</small>` : ''}</div></div>${it.desc ? `<p>${esc(it.desc)}</p>` : ''}${from.length ? `<div class="tc-from"><span>Ghép từ</span>${from.map(f => img(f.icon, f.name, 'item-ic')).join('<em>+</em>')}</div>` : ''}`;
  }
  return '';
}
function showTip(el) {
  const html = tipHtml(el.dataset.tip); if (!html) return hideTip();
  tipBox.innerHTML = html; tipBox.hidden = false; tipFor = el;
  const unit = el.dataset.tip.startsWith('unit:');
  tipBox.classList.toggle('tc-unit', unit);
  const r = el.getBoundingClientRect(), w = Math.min(unit ? 340 : 300, innerWidth - 16);
  tipBox.style.width = w + 'px';
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const h = tipBox.offsetHeight;
  const top = r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8;
  tipBox.style.left = left + 'px'; tipBox.style.top = (top + scrollY) + 'px';
}
// Bấm vào ổ khoá: thẻ đứng yên (không mở trang) cho tới khi bấm ra ngoài
let tipPinned = false;
function hideTip() { tipBox.hidden = true; tipFor = null; tipPinned = false; }
const sameTip = (el, t) => { const o = t && t.closest ? t.closest('[data-tip]') : null; return o && o.dataset.tip === el.dataset.tip; };
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || tipPinned) return; const el = e.target.closest('[data-tip]'); if (el && !(tipFor && sameTip(tipFor, el))) showTip(el); });
document.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse' || tipPinned) return; const el = e.target.closest('[data-tip]'); if (el && !el.contains(e.relatedTarget) && !sameTip(el, e.relatedTarget) && !tipBox.contains(e.relatedTarget)) hideTip(); });
tipBox.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !tipPinned && !sameTip(tipFor || tipBox, e.relatedTarget)) hideTip(); });
let lastPointer = 'mouse';
document.addEventListener('pointerdown', e => { lastPointer = e.pointerType; }, true);
document.addEventListener('click', e => {
  const lock = e.target.closest('.lock-mark');
  if (lock) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (tipPinned && tipFor === lock) return hideTip();
    showTip(lock); tipPinned = true; return;
  }
  const el = e.target.closest('[data-tip]');
  if (!el) { if (!tipBox.contains(e.target)) hideTip(); return; }
  if (el.dataset.tipmode === 'hover') { hideTip(); return; }
  if (lastPointer !== 'mouse' && tipFor !== el) { e.preventDefault(); e.stopImmediatePropagation(); showTip(el); }
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return hideTip();
  const lock = e.target.closest?.('.lock-mark');
  if (lock && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showTip(lock); tipPinned = true; }
});
addEventListener('scroll', () => { if (lastPointer === 'mouse' && !tipPinned) hideTip(); }, { passive: true });

// ---------- MÃ ĐỘI HÌNH (dán vào công cụ lên đội hình trong game)
// Dạng 02 (từ Mùa 18): 02 + 10 ô × 3 số hex (ô trống 000) + mã mùa. Tướng chưa có mã thì bỏ qua và báo lại.
function teamCode(ids) {
  const setId = D.meta.teamPlannerSet;
  const list = [...new Set(ids)];
  const codes = list.map(id => by.unit[id]?.tp).filter(Boolean).slice(0, 10);
  if (!setId || !codes.length || D.meta.teamPlannerSrc === 'sorted') return null;
  teamCode.missing = list.filter(id => !by.unit[id]?.tp).map(id => by.unit[id]?.name || id);
  return '02' + [...codes, ...Array(10 - codes.length).fill(0)].map(n => n.toString(16).padStart(3, '0')).join('') + setId;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* trình duyệt chặn → cách cũ */ }
  const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); return ok;
}
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}
const codeHelp = 'Trong game, mở Lên Đội Hình (Team Planner) và dán mã.';
async function copyTeam(ids, name) {
  const code = teamCode(ids);
  const text = code || `${name ? name + ': ' : ''}${[...new Set(ids)].map(id => by.unit[id]?.name || id).join(', ')}`;
  const ok = await copyText(text);
  toast(!ok ? 'Không copy được, hãy thử lại.' : code ? `Đã copy mã đội hình. ${codeHelp}${teamCode.missing?.length ? ` Thêm tay: ${teamCode.missing.join(', ')}.` : ''}` : 'Đã copy danh sách tướng (mùa này chưa có mã đội hình).');
}
window.__copyComp = id => { const c = by.comp[id]; if (c) copyTeam(c.units.map(u => u.id), c.name); };
const copyBtn = (c, cls = 'ghost') => `<button class="btn ${cls}" onclick="__copyComp('${esc(c.id)}')"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>Copy mã đội</button>`;

// ---------- TEAM BUILDER (công cụ lên kế hoạch trước trận, không đọc gì từ trận đang chơi)
function pageBuilder(q) {
  setSeo(SEO().teamBuilder());
  setTimeout(() => builderInit(q));
  const traits = [...new Map(D.units.flatMap(u => u.traits || []).map(t => [t.id, t])).values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return `${crumb([['Team Builder']])}
  <h1>${esc(SEO().teamBuilder().h1)}</h1>
  <p class="intro">Bấm hoặc kéo tướng lên bàn cờ để thử đội hình, xem tộc hệ kích hoạt, rồi copy mã dán vào game hoặc gửi link cho bạn bè. Đây là công cụ lên kế hoạch trước trận, không đọc dữ liệu của trận bạn đang chơi.</p>
  <div class="tb">
    <div class="tb-main panel">
      <div class="tb-bar"><select id="tb-comp"><option value="">Lấy từ đội hình mạnh…</option>${D.comps.map(c => `<option value="${esc(c.id)}">${esc(c.tier || '')} · ${esc(c.name)}</option>`).join('')}</select>
        <span class="tb-count" id="tb-count">0/10 tướng</span>
        <button class="btn primary" id="tb-code"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>Copy mã đội</button>
        <button class="btn ghost" id="tb-link">Copy link</button><button class="btn ghost" id="tb-clear">Xoá hết</button></div>
      <div class="tb-board"><span class="row-label">Hàng trước</span><div id="tb-board"></div><span class="row-label">Hàng sau</span></div>
      <div class="tb-selbar" id="tb-selbar" hidden></div>
      <p class="data-note tb-help">Bấm tướng ở danh sách để thêm vào ô trống (hoặc ô đang chọn). Bấm một tướng trên bàn để chọn, rồi bấm ô khác để đổi chỗ. Trên máy tính có thể kéo thả, chuột phải để bỏ tướng.</p>
      <h3 style="margin-top:14px">Tộc Hệ Kích Hoạt</h3><div id="tb-traits" class="tb-traits"></div>
    </div>
    <div class="tb-pool panel">
      <div class="tb-filter"><input id="tb-search" class="tb-input" placeholder="Tìm tướng…" autocomplete="off"><select id="tb-trait"><option value="">Mọi tộc hệ</option>${traits.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div>
      <div id="tb-units"></div>
    </div>
  </div>`;
}
function builderInit(q) {
  const pool = D.units.filter(u => u.cost && u.cost <= 7).sort((a, b) => (a.cost - b.cost) || a.name.localeCompare(b.name, 'vi'));
  let cells = {}, sel = null, term = '', trait = '';
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const firstEmpty = rows => { for (const r of rows) for (const c of ORDER) { const i = r * COLS + c; if (!cells[i]) return i; } return null; };
  const unique = () => [...new Set(Object.keys(cells).map(Number).sort((a, b) => a - b).map(i => cells[i].id))];
  const isRanged = id => (by.unit[id]?.stats?.range || 1) >= 3;
  const place = (id, at = null) => {
    const i = at ?? firstEmpty(isRanged(id) ? [3, 2, 1, 0] : [0, 1, 2, 3]);
    if (i == null) { toast('Bàn cờ đã đầy.'); return; }
    cells[i] = { id, star: 1 };
  };
  const fromComp = id => {
    const c = by.comp[id]; if (!c) return;
    cells = {};
    const b = boardCells(c);
    if (b) cells = b.cells;
    else for (const u of [...c.units].sort((x, y) => (y.carry - x.carry) || (y.cost - x.cost))) { place(u.id); const k = Object.keys(cells).find(i => cells[i].id === u.id); if (k != null) cells[k].star = u.star; }
  };
  const fromHash = () => {
    const m = location.hash.match(/b=([^&]+)/); if (!m) return false;
    cells = {};
    for (const part of decodeURIComponent(m[1]).split(',')) { const [i, id, star] = part.split(':'); if (by.unit[id] && +i >= 0 && +i < ROWS * COLS) cells[+i] = { id, star: Math.min(3, Math.max(1, +star || 1)) }; }
    return true;
  };
  const hash = () => Object.keys(cells).map(Number).sort((a, b) => a - b).map(i => `${i}:${cells[i].id}:${cells[i].star}`).join(',');
  const traitRows = () => {
    const counts = {};
    for (const id of unique()) for (const t of by.unit[id]?.traits || []) counts[t.id] = (counts[t.id] || 0) + 1;
    return Object.entries(counts).map(([id, n]) => {
      const t = by.trait[id] || (by.unit[unique().find(u => (by.unit[u]?.traits || []).some(x => x.id === id))]?.traits || []).find(x => x.id === id) || { id, name: id };
      const bps = (t.breakpoints || []).filter(b => b.min);
      const reached = bps.filter(b => n >= b.min);
      return { id, name: t.name, icon: t.icon, slug: t.slug, n, style: reached.length ? reached[reached.length - 1].style || 1 : 0, bps: bps.map(b => b.min) };
    }).sort((a, b) => (b.style - a.style) || (b.n - a.n) || a.name.localeCompare(b.name, 'vi'));
  };
  const draw = () => {
    $('#tb-board').innerHTML = hexBoard(cells, { edit: true, sel });
    const ids = unique(), on = new Set(ids);
    $('#tb-count').textContent = `${ids.length}/10 tướng`;
    $('#tb-count').classList.toggle('over', ids.length > 10);
    const t = slug(term);
    const list = pool.filter(u => (!t || slug(u.name).includes(t)) && (!trait || (u.traits || []).some(x => x.id === trait)));
    $('#tb-units').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(cost => { const g = list.filter(u => u.cost === cost); return g.length ? `<div class="tb-cost"><h4><span class="coin c${cost}"></span>${cost} vàng</h4><div class="tb-grid">${g.map(u => `<button class="tb-unit cost-${u.cost}${on.has(u.id) ? ' on' : ''}" data-id="${esc(u.id)}" draggable="true" data-tip="unit:${esc(u.id)}" data-tipmode="hover" aria-label="${esc(u.name)} · ${esc((u.traits || []).map(x => x.name).join(', '))}"><span class="img">${img(u.icon, u.name)}${lockMark(u)}</span><span>${esc(u.name)}</span></button>`).join('')}</div></div>` : ''; }).join('') || '<p>Không có tướng phù hợp.</p>';
    const tr = traitRows();
    $('#tb-traits').innerHTML = tr.length ? tr.map(x => `<span class="tb-trait s${x.style}">${img(x.icon, x.name, 'item-ic')}<b>${esc(x.name)}</b><span class="bp">${x.bps.length ? x.bps.map(b => `<i class="${x.n >= b ? 'on' : ''}">${b}</i>`).join('') : `<i class="on">${x.n}</i>`}</span><small>${x.n}</small></span>`).join('') : '<p class="data-note">Chưa có tướng nào trên bàn.</p>';
    const sb = $('#tb-selbar');
    if (sel != null && cells[sel]) {
      const x = cells[sel], u = by.unit[x.id];
      sb.hidden = false;
      sb.innerHTML = `<b>${esc(u?.name || x.id)}</b>${[1, 2, 3].map(s => `<button class="btn ghost sm${x.star === s ? ' on' : ''}" data-star="${s}">${'★'.repeat(s)}</button>`).join('')}<button class="btn ghost sm" data-del>Bỏ khỏi bàn</button><a class="btn ghost sm" href="${unitHref(u || { id: x.id })}">Xem tướng</a>`;
    } else sb.hidden = true;
    history.replaceState(null, '', location.pathname + (Object.keys(cells).length ? `#b=${hash()}` : ''));
  };
  const board = $('#tb-board');
  board.addEventListener('click', e => {
    const h = e.target.closest('.hex'); if (!h) return;
    const i = +h.dataset.i;
    if (cells[i]) {
      if (sel === i) sel = null;
      else if (sel != null && cells[sel]) { [cells[i], cells[sel]] = [cells[sel], cells[i]]; sel = null; }
      else sel = i;
    } else if (sel != null && cells[sel]) { cells[i] = cells[sel]; delete cells[sel]; sel = null; }
    else sel = sel === i ? null : i;
    draw();
  });
  board.addEventListener('contextmenu', e => { const h = e.target.closest('.hex'); if (!h || !cells[+h.dataset.i]) return; e.preventDefault(); delete cells[+h.dataset.i]; sel = null; draw(); });
  board.addEventListener('dragstart', e => { const h = e.target.closest('.hex'); if (h) e.dataTransfer.setData('text/plain', 'c:' + h.dataset.i); });
  board.addEventListener('dragover', e => { if (e.target.closest('.hex')) e.preventDefault(); });
  board.addEventListener('drop', e => {
    const h = e.target.closest('.hex'); if (!h) return;
    e.preventDefault();
    const i = +h.dataset.i, d = e.dataTransfer.getData('text/plain');
    if (d.startsWith('u:')) { const id = d.slice(2); if (by.unit[id]) cells[i] = { id, star: cells[i]?.id === id ? cells[i].star : 1 }; }
    else if (d.startsWith('c:')) { const j = +d.slice(2); if (j !== i && cells[j]) [cells[i], cells[j]] = [cells[j], cells[i]]; if (!cells[j]) delete cells[j]; }
    sel = null; draw();
  });
  // kéo tướng ra khỏi bàn cờ thì bỏ tướng đó
  document.querySelector('.tb-pool').addEventListener('dragover', e => e.preventDefault());
  document.querySelector('.tb-pool').addEventListener('drop', e => { const d = e.dataTransfer.getData('text/plain'); if (d.startsWith('c:')) { e.preventDefault(); delete cells[+d.slice(2)]; sel = null; draw(); } });
  $('#tb-units').addEventListener('dragstart', e => { const b = e.target.closest('.tb-unit'); if (b) e.dataTransfer.setData('text/plain', 'u:' + b.dataset.id); });
  $('#tb-units').addEventListener('click', e => {
    const b = e.target.closest('.tb-unit'); if (!b) return;
    place(b.dataset.id, sel != null && !cells[sel] ? sel : null); sel = null; draw();
  });
  $('#tb-selbar').addEventListener('click', e => {
    if (sel == null || !cells[sel]) return;
    const s = e.target.closest('[data-star]'), del = e.target.closest('[data-del]');
    if (s) cells[sel].star = +s.dataset.star;
    if (del) { delete cells[sel]; sel = null; }
    if (s || del) draw();
  });
  $('#tb-search').oninput = e => { term = e.target.value; draw(); };
  $('#tb-trait').onchange = e => { trait = e.target.value; draw(); };
  $('#tb-comp').onchange = e => { if (e.target.value) { fromComp(e.target.value); sel = null; draw(); } };
  $('#tb-clear').onclick = () => { cells = {}; sel = null; $('#tb-comp').value = ''; draw(); };
  $('#tb-code').onclick = () => { const ids = unique(); if (!ids.length) { toast('Chưa có tướng nào trên bàn.'); return; } if (ids.length > 10) toast('Mã đội hình trong game nhận tối đa 10 tướng, chỉ lấy 10 tướng đầu.'); copyTeam(ids); };
  $('#tb-link').onclick = async () => { const ok = await copyText(location.href); toast(ok ? 'Đã copy link đội hình này.' : 'Không copy được link.'); };
  if (!fromHash() && q.get('comp')) { fromComp(q.get('comp')); $('#tb-comp').value = q.get('comp'); }
  draw();
}

// ---------- BÀI VIẾT: ảnh bìa, tác giả, thời gian đọc
const hashN = s => [...String(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const authorOf = p => p.author || D.meta.author || D.meta.siteName || '';
const readMin = p => p.minutes || Math.max(1, Math.round(String(p.html || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length / 200));
// ---------- MỞ KHOÁ TƯỚNG (tướng không có sẵn trong cửa hàng, phải làm điều kiện trong trận)
function condHtml(c) {
  return (c.parts || [{ text: c.text }]).map(p => p.unit ? `<a class="ul-ref" href="/units/${esc(p.unit.slug)}/">${img(p.unit.icon, p.unit.name, `cost-${p.unit.cost}`)}${esc(p.unit.name)}</a>`
    : p.trait ? `<a class="ul-ref" href="/traits/${esc(p.trait.slug)}/">${img(p.trait.icon, p.trait.name, 'tr')}${esc(p.trait.name)}</a>`
    : p.item ? `<a class="ul-ref" href="/items/${esc(p.item.slug)}/">${img(p.item.icon, p.item.name)}${esc(p.item.name)}</a>`
    : p.em ? `<b>${esc(p.text)}</b>` : esc(p.text)).join('');
}
const ulLevel = c => (c.level ? `<span class="ul-lv">Cấp ${c.level}+</span>` : '');
// Hộp "Cách Mở Khoá" trên trang từng tướng
function unlockPanel(u) {
  const c = unlockOf(u); if (!c) return '';
  return `<div class="panel ul-panel"><h3><span class="ul-ic">${LOCK_SVG}</span>Cách Mở Khoá ${esc(u.name)}${ulLevel(c)}</h3>
    <p class="ul-cond">${condHtml(c)}</p>${c.note ? `<p class="ul-note">${esc(c.note)}</p>` : ''}
    <p class="ul-more">Tướng này không có sẵn trong cửa hàng, phải đạt điều kiện trên trong trận mới mua được. <a href="/mo-khoa-tuong/">Xem cách mở khoá mọi tướng ›</a></p></div>`;
}
function unlockCard(c) {
  const u = c.unit;
  const name = u ? `<a href="/units/${esc(u.slug)}/">${esc(c.name)}</a>` : esc(c.name);
  const stat = u && u.games ? `<div class="ul-stat"><span>Có ở <b>${pctf(u.pick)}</b> bàn</span><span>TB <b class="${avgClass(u.avg)}">${fmt(u.avg)}</b></span><span>Top 4 <b>${pctf(u.top4)}</b></span></div>` : '';
  return `<article class="ul-card" data-cost="${c.cost}" data-s="${esc(slug(`${c.name} ${c.en || ''} ${c.text}`))}">
    <span class="ul-img img cost-${c.cost}">${img(u?.icon, c.name)}</span>
    <div class="ul-body"><div class="ul-top"><b class="ul-name">${name}</b><span class="ul-cost costc-${c.cost}">${c.cost} vàng</span>${ulLevel(c)}${u?.tier ? tierBox(u.tier, 1) : ''}</div>
      <p class="ul-cond">${condHtml(c)}</p>${c.note ? `<p class="ul-note">${esc(c.note)}</p>` : ''}${stat}</div></article>`;
}
function pageUnlocks(q) {
  const U = D.unlocks;
  setSeo(SEO().unlocks(U));
  if (!U) return `${crumb([['Mở khoá tướng']])}<h1>Cách Mở Khoá Tướng DTCL</h1><div class="panel empty-note"><b>Chưa có dữ liệu mở khoá tướng.</b><p>Thêm file content/unlocks.json rồi chạy lại cập nhật.</p></div>`;
  const list = U.champions;
  const costs = [...new Set(list.map(c => c.cost))].sort((a, b) => a - b);
  const played = list.filter(c => c.unit?.games).sort((a, b) => b.unit.pick - a.unit.pick).slice(0, 5);
  setTimeout(() => {
    const st = { q: '', cost: q.get('cost') ? +q.get('cost') : 0 };
    const draw = () => {
      const qq = slug(st.q);
      let shown = 0;
      $$('.ul-card').forEach(el => { const ok = (!st.cost || +el.dataset.cost === st.cost) && (!qq || el.dataset.s.includes(qq)); el.hidden = !ok; if (ok) shown++; });
      $$('.ul-group').forEach(g => { g.hidden = !$$('.ul-card', g).some(el => !el.hidden); });
      $('#ul-empty').hidden = !!shown;
      $$('#ul-cost button').forEach(b => b.classList.toggle('on', +b.dataset.c === st.cost));
    };
    $$('#ul-cost button').forEach(b => { b.onclick = () => { st.cost = +b.dataset.c; draw(); }; });
    $('#ul-q').oninput = e => { st.q = e.target.value; draw(); };
    draw();
  });
  const updated = U.updated ? new Date(U.updated).toLocaleDateString('vi-VN') : '';
  return `${crumb([['Tướng DTCL', '/units/'], ['Mở khoá tướng']])}
  <h1>${esc(SEO().unlocks(U).h1)}</h1>
  <p class="intro">Mùa ${esc(U.set)}${U.setName ? ` (${esc(U.setName)})` : ''} có <b>${list.length}${U.total ? ` trên ${U.total}` : ''} tướng</b> không có sẵn trong cửa hàng. Muốn mua được, bạn phải làm đúng điều kiện của tướng đó ngay trong trận. Dưới đây là điều kiện của từng tướng, xếp theo giá.</p>
  ${U.setMatch ? '' : `<div class="demo-flag">Điều kiện dưới đây là của <b>Mùa ${esc(U.set)}</b>, còn số liệu trên web đang là Mùa ${esc(U.siteSet)}. Ảnh tướng và số liệu trận sẽ hiện khi web lấy được số liệu Mùa ${esc(U.set)}.</div>`}
  <div class="with-sidebar"><div>
    <div class="ul-tools"><div class="tabs" id="ul-cost"><button data-c="0">Tất cả</button>${costs.map(c => `<button data-c="${c}">${c} vàng</button>`).join('')}</div>
      <input id="ul-q" class="tb-input" type="search" placeholder="Tìm tướng, tộc hệ…" autocomplete="off"></div>
    ${costs.map(cost => `<section class="ul-group"><h2>Tướng ${cost} vàng</h2><div class="ul-grid">${list.filter(c => c.cost === cost).map(unlockCard).join('')}</div></section>`).join('')}
    <div class="panel" id="ul-empty" hidden>Không có tướng nào khớp.</div>
  </div><aside>
    <div class="panel ul-rules"><h3>Luật mở khoá</h3><ol>${(U.rules || []).map(r => `<li>${esc(r)}</li>`).join('')}</ol></div>
    ${played.length ? `<div class="panel"><h3>Tướng mở khoá hay được chơi</h3><ol class="ul-top5">${played.map(c => `<li><a class="uname" href="/units/${esc(c.unit.slug)}/"><span class="img cost-${c.cost}">${img(c.unit.icon, c.name)}</span>${esc(c.name)}</a><span class="num">${pctf(c.unit.pick)}</span></li>`).join('')}</ol><p class="ul-note">Tỉ lệ bàn cuối trận có tướng này, tính từ ${sample()} xếp hạng.</p></div>` : ''}
    <div class="panel ul-src"><h3>Nguồn</h3><p>Điều kiện lấy từ ghi chú bản cập nhật ${esc(U.patch || '')} của Riot và wiki, cập nhật ${esc(updated)}. Riot có thể đổi điều kiện ở bản sau, trong game xem ở sách bộ sưu tập.</p><ul>${(U.sources || []).map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">${esc(x.name)}</a></li>`).join('')}</ul></div>
  </aside></div>`;
}

// Ảnh bìa: ảnh bài viết tự chọn; không có thì lấy ảnh Linh Thú hoặc ảnh tướng chính thức của Riot (cố định theo bài)
function postArt(p) {
  if (p.cover) return { src: p.cover, alt: p.title, kind: 'cover' };
  const h = hashN(p.slug), art = D.meta.art || [];
  if (art.length) { const a = art[h % art.length]; return { src: a.img, alt: a.name, kind: 'legend' }; }
  const pool = D.units.filter(u => u.tile && u.cost >= 3);
  if (pool.length) { const u = pool[h % pool.length]; return { src: u.tile, alt: u.name, kind: 'unit' }; }
  return { src: null, alt: p.title, kind: 'none' };
}
const artImg = (a, cls = '') => `<span class="art ${cls} k-${a.kind}">${a.src ? `<img src="${esc(a.src)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`;
const avatar = name => `<span class="avatar">${initials(name)}</span>`;
const byline = p => `<span class="byline">${avatar(authorOf(p))}<b>${esc(authorOf(p))}</b>${p.date ? `<span>${dateVN(p.date)}</span>` : ''}<span>${readMin(p)} phút đọc</span></span>`;
function postCard(p, big) {
  const a = postArt(p);
  return `<a class="post-card${big ? ' big' : ''}" href="/${p.slug}/">
    ${artImg(a, 'pc-art')}
    <span class="pc-body">${p.category ? `<span class="cat-chip">${esc(p.category)}</span>` : ''}<b class="pc-title">${esc(p.title)}</b>
      ${p.excerpt ? `<span class="pc-ex">${esc(p.excerpt)}</span>` : ''}${byline(p)}</span>
  </a>`;
}

function route() {
  hideTip();
  const url = new URL(location.href);
  const parts = url.pathname.split('/').filter(Boolean);
  const q = url.searchParams;
  let html;
  const [a, b] = parts;
  if (!a) html = pageHome();
  else if (a === 'comps') html = b ? pageComp(b) : pageComps(q);
  else if (a === 'units') html = b ? pageUnit(b) : pageUnits();
  else if (a === 'items') html = b ? pageItem(b) : pageItems(q);
  else if (a === 'traits') html = b ? pageTrait(b) : pageTraits();
  else if (a === 'table') html = pageTable();
  else if (a === 'augments') html = b ? pageAugment(b) : pageAugments(q);
  else if (a === 'team-builder') html = pageBuilder(q);
  else if (a === 'ai-len-ai-xuong') html = pageMovers();
  else if (a === 'so-sanh-server') html = pageRegions(q);
  else if (a === 'luyen-tap') html = pagePractice(q);
  else if (a === 'may-tinh-roll') html = pageRollTools(q);
  else if (a === 'tao-tier-list') html = pageTierMaker(q);
  else if (a === 'mo-khoa-tuong') html = pageUnlocks(q);
  else if (a === 'bang-xep-hang' && D.meta.hasLeaderboard) html = pageLeaderboard(q);
  else if (a === 'gop-y') html = pageFeedback(q);
  else if (a === 'category' && b) html = pageCategory(b);
  else { const p = D.posts.find(x => x.slug === a) || D.pages.find(x => x.slug === a); html = p ? pagePost(p) : page404(); }
  $('#main').innerHTML = html;
  noticesFor(a);
  $$('#nav-items a').forEach(l => l.classList.toggle('active', l.dataset.sec === a || (!a && l.dataset.sec === '')));
  $('#main-nav').classList.remove('open');
  if (!url.hash) window.scrollTo(0, 0);
  track();
}

document.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || a.target || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const href = a.getAttribute('href');
  if (!href || !href.startsWith('/') || href.startsWith('//') || /\.(json|png|jpg|svg|webp)$/.test(href)) return;
  e.preventDefault();
  $('#search-results').hidden = true;
  if (href !== location.pathname + location.search) { history.pushState(null, '', href); route(); }
});
// Nút mở rộng đội hình (danh sách đội hình, đội hình liên quan, trang tướng/tộc hệ…)
document.addEventListener('click', e => { const t = e.target.closest('.comp .toggle'); if (t) t.closest('.comp').classList.toggle('open'); });
window.addEventListener('popstate', route);


// ---------- THÔNG BÁO: thanh ghim đầu trang, hộp nổi, chuông (soạn ở admin → Thông báo)
const NT_TONE = { gold: '#f0b23e', blue: '#6cc7ff', green: '#5ee39a', red: '#C1272C', discord: '#5865F2' };
const ntStore = { get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } } };
const ntPage = a => !a ? 'home' : ({ comps: 'comps', units: 'units', items: 'items', augments: 'augments', traits: 'traits', category: 'posts', 'team-builder': 'tools', 'may-tinh-roll': 'tools', 'tao-tier-list': 'tools', 'luyen-tap': 'tools', 'ai-len-ai-xuong': 'tools', 'so-sanh-server': 'tools', 'mo-khoa-tuong': 'tools', table: 'tools' })[a] || (D.posts.some(p => p.slug === a) ? 'posts' : 'other');
const ntLink = n => n.btn && n.href ? `<a class="nt-btn" href="${esc(n.href)}"${/^https:/.test(n.href) ? ' target="_blank" rel="noopener"' : ''}>${esc(n.btn)} →</a>` : '';
function noticesFor(a) {
  const page = ntPage(a), closed = new Set(ntStore.get('nt-closed') || []);
  const fits = n => (!n.pages?.length || n.pages.includes(page)) && !closed.has(n.id);
  const bars = (D.notices || []).filter(n => n.kind === 'bar' && fits(n));
  const legacy = D.site?.announcement != null ? D.site.announcement : D.meta.announcement;
  const box = $('#notice');
  box.className = 'nt-bars'; box.hidden = !bars.length && !legacy;
  box.innerHTML = (legacy ? `<div class="nt-bar" style="--c:${NT_TONE.gold}"><i aria-hidden="true">!</i><span>${esc(legacy)}</span></div>` : '')
    + bars.map(n => `<div class="nt-bar" style="--c:${NT_TONE[n.tone] || NT_TONE.gold}" data-nt="${esc(n.id)}"><i aria-hidden="true">!</i><span>${esc(n.text)}</span>${ntLink(n)}${n.closable ? '<button class="nt-x" aria-label="Ẩn thông báo">✕</button>' : ''}</div>`).join('');
  $$('.nt-x', box).forEach(b => b.onclick = () => { const id = b.closest('[data-nt]').dataset.nt; ntStore.set('nt-closed', [...closed, id].slice(-80)); b.closest('.nt-bar').remove(); if (!$('.nt-bar', box)) box.hidden = true; });
  if (!$('.nt-pop')) { const pop = (D.notices || []).find(n => n.kind === 'popup' && fits(n) && ntPopDue(n)); if (pop) ntPopShow(pop); }
}
// Cửa sổ thông báo lớn: hiện giữa màn hình khi mở web.
// freq: once = mỗi máy một lần · day = mỗi ngày một lần · visit = mỗi lần mở web (tới khi tick "Không hiện lại")
// Logo Zalo, Facebook, TikTok, YouTube: hình từ Simple Icons (CC0), đúng màu thương hiệu. Biểu tượng còn lại: Lucide (ISC).
const NT_ICON = {
  zalo: '<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#0068FF"/><path d="M24 9c-10 0-17.5 6.3-17.5 14.2 0 4.3 2.2 8.1 5.8 10.7l-1.6 5.4 6-3.1c2.3.8 4.7 1.2 7.3 1.2 10 0 17.5-6.3 17.5-14.2S34 9 24 9z" fill="#fff"/><path transform="translate(11.4 10.4) scale(1.05)" fill="#0068FF" d="M12.49 10.2722v-.4496h1.3467v6.3218h-.7704a.576.576 0 01-.5763-.5729l-.0006.0005a3.273 3.273 0 01-1.9372.6321c-1.8138 0-3.2844-1.4697-3.2844-3.2823 0-1.8125 1.4706-3.2822 3.2844-3.2822a3.273 3.273 0 011.9372.6321l.0006.0005zM6.9188 7.7896v.205c0 .3823-.051.6944-.2995 1.0605l-.03.0343c-.0542.0615-.1815.206-.2421.2843L2.024 14.8h4.8948v.7682a.5764.5764 0 01-.5767.5761H0v-.3622c0-.4436.1102-.6414.2495-.8476L4.8582 9.23H.1922V7.7896h6.7266zm8.5513 8.3548a.4805.4805 0 01-.4803-.4798v-7.875h1.4416v8.3548H15.47zM20.6934 9.6C22.52 9.6 24 11.0807 24 12.9044c0 1.8252-1.4801 3.306-3.3066 3.306-1.8264 0-3.3066-1.4808-3.3066-3.306 0-1.8237 1.4802-3.3044 3.3066-3.3044zm-10.1412 5.253c1.0675 0 1.9324-.8645 1.9324-1.9312 0-1.065-.865-1.9295-1.9324-1.9295s-1.9324.8644-1.9324 1.9295c0 1.0667.865 1.9312 1.9324 1.9312zm10.1412-.0033c1.0737 0 1.945-.8707 1.945-1.9453 0-1.073-.8713-1.9436-1.945-1.9436-1.0753 0-1.945.8706-1.945 1.9436 0 1.0746.8697 1.9453 1.945 1.9453z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11.4" fill="#fff"/><path fill="#0866FF" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>',
  tiktok: '<svg viewBox="-6 -6 36 36"><rect x="-6" y="-6" width="36" height="36" rx="8" fill="#000"/><path transform="translate(-.7 -.7)" fill="#25F4EE" d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/><path transform="translate(.7 .7)" fill="#FE2C55" d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/><path fill="#fff" d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24"><rect x="7" y="6.5" width="10" height="11" fill="#fff"/><path fill="#FF0000" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>',
  news: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18h-5"/> <path d="M18 14h-8"/> <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"/> <rect width="8" height="4" x="10" y="6" rx="1"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14"/> <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/> <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5"/> <rect x="3" y="7" width="18" height="4" rx="1"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/> <path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/> <path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/> <path d="M4 22h16"/> <path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/> <path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/></svg>',
  tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"/></svg>',
};
NT_ICON.discord = '<svg viewBox="-5 -5 34 34"><rect x="-5" y="-5" width="34" height="34" rx="8" fill="#5865F2"/><path fill="#fff" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>';
const DC_GLYPH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>';
const NT_BRAND = new Set(["zalo", "facebook", "tiktok", "youtube", "discord"]);
// Nội dung cửa sổ lớn: dòng bắt đầu bằng "- " thành danh sách có dấu tích; /lenh và #kenh thành nhãn nhỏ (dễ thấy lệnh bot, kênh Discord)
function ntBody(text) {
  const chip = h => h.replace(/(^|[\s(])(\/[a-z]{3,15})(?=[\s,.;:)]|$)/g, '$1<code class="nt-cmd">$2</code>').replace(/(^|[\s(])(#[a-z][a-z0-9-]{2,40})(?=[\s,.;:)]|$)/g, '$1<code class="nt-ch">$2</code>');
  const out = []; let list = [];
  const flush = () => { if (list.length) out.push(`<ul class="nt-pop-list">${list.map(x => `<li>${chip(x)}</li>`).join('')}</ul>`); list = []; };
  for (const line of esc(text || '').split('\n')) {
    const m = line.match(/^\s*[-•]\s+(.+)/);
    if (m) list.push(m[1]); else { flush(); if (line.trim()) out.push(`<p>${chip(line)}</p>`); }
  }
  flush(); return out.join('');
}
// Link mời vào server Discord: đặt ở admin › Chân trang & mùa (ô Discord). Chỉ nhận link mời thật.
const discordLink = () => { const d = D.site?.social?.discord || ''; return /^https:\/\/(www\.)?(discord\.gg\/[\w-]{2,40}|discord\.com\/invite\/[\w-]{2,40})\/?$/.test(d) ? d : ''; };
let ntPopDone = false;
function ntPopDue(n) {
  if (ntPopDone) return false; // chỉ một cửa sổ mỗi lần mở web
  const never = new Set(ntStore.get('nt-pop') || []), day = ntStore.get('nt-pop-day') || {};
  if (never.has(n.id)) return false;
  if (n.freq === 'day') return day[n.id] !== new Date().toDateString();
  return true;
}
// ghi lại người xem bấm gì (cùng cách đếm với Thống kê: mã ngẫu nhiên trên máy, không đếm máy admin / Do Not Track)
function ntEv(n, e) {
  if (typeof trkOff === 'function' && trkOff()) return;
  const body = JSON.stringify({ n: n.id, e, v: trkVid() });
  try { if (!navigator.sendBeacon('/api/hit/nt', new Blob([body], { type: 'text/plain' }))) throw 0; }
  catch { fetch('/api/hit/nt', { method: 'POST', body, keepalive: true }).catch(() => {}); }
}
// Cam kết ủng hộ từ thiện theo lượt: hiện tiến độ thật (lượt bấm nút hoặc số chủ web nhập tay)
const vnd = x => `${Math.round(x || 0).toLocaleString('vi-VN')}đ`;
const ymdVN = s => String(s || '').split('-').reverse().join('/');
const NT_HEART = '<svg viewBox="0 0 24 24" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/></svg>';
const NT_RECEIPT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/></svg>';
// Khung xem ảnh chứng từ: bấm / vuốt qua lại, Esc để đóng (không đóng cửa sổ thông báo phía sau)
function ntGallery(imgs, at = 0) {
  const g = document.createElement('div'), last = document.activeElement;
  g.className = 'nt-gal'; g.setAttribute('role', 'dialog'); g.setAttribute('aria-modal', 'true'); g.setAttribute('aria-label', 'Ảnh chứng từ chuyển khoản');
  const many = imgs.length > 1;
  g.innerHTML = `<div class="nt-gal-top"><span class="nt-gal-n"></span><button type="button" class="nt-gal-x" aria-label="Đóng ảnh">✕</button></div>
    <div class="nt-gal-stage"><img alt="Ảnh chứng từ chuyển khoản"></div>
    ${many ? '<button type="button" class="nt-gal-nav prev" aria-label="Ảnh trước">‹</button><button type="button" class="nt-gal-nav next" aria-label="Ảnh sau">›</button>' : ''}
    ${many ? `<div class="nt-gal-dots">${imgs.map((_, i) => `<i data-i="${i}"></i>`).join('')}</div>` : ''}`;
  const img = $('img', g);
  const show = i => { at = (i + imgs.length) % imgs.length; img.src = imgs[at]; $('.nt-gal-n', g).textContent = `Chứng từ ${at + 1}/${imgs.length}`; g.querySelectorAll('.nt-gal-dots i').forEach((d, k) => d.classList.toggle('on', k === at)); };
  const close = () => { g.remove(); window.removeEventListener('keydown', key, true); last?.focus?.(); };
  const key = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } else if (many && e.key === 'ArrowRight') show(at + 1); else if (many && e.key === 'ArrowLeft') show(at - 1); };
  window.addEventListener('keydown', key, true);
  g.onclick = e => { e.stopPropagation(); const t = e.target; if (t.closest('.nt-gal-x') || t.classList.contains('nt-gal-stage')) close(); else if (t.closest('.prev')) show(at - 1); else if (t.closest('.next')) show(at + 1); else if (t.dataset.i) show(+t.dataset.i); };
  let x0 = null; g.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  g.addEventListener('touchend', e => { if (x0 == null || !many) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 45) show(at + (dx < 0 ? 1 : -1)); });
  document.body.append(g); show(at); $('.nt-gal-x', g).focus({ preventScroll: true });
}
function ntPledgeNums(n) {
  const p = n.pledge, auto = p.source !== 'manual', c = p.count == null ? null : Math.max(0, p.count);
  return { p, auto, c, unit: auto ? 'lượt bấm' : p.unit, done: Math.min(c || 0, p.goal), pct: Math.min(100, (c || 0) * 100 / p.goal) };
}
function ntPledgeBox(n) {
  if (!n.pledge) return '';
  const { p, auto, c, unit, done, pct } = ntPledgeNums(n), num = x => x.toLocaleString('vi-VN');
  const proof = p.imgs?.length ? `<button type="button" class="nt-pl-gal">Xem chứng từ (${p.imgs.length} ảnh)</button>` : p.proof ? `<a href="${esc(p.proof)}" target="_blank" rel="noopener">Xem chứng từ ↗</a>` : '';
  return `<div class="nt-pl">
    <div class="nt-pl-h">${NT_HEART}<span>${auto ? 'Mỗi lượt bấm' : `Mỗi ${esc(p.unit)}`} = <b>${vnd(p.per)}</b> MetaCoVN ủng hộ ${esc(p.cause)}</span></div>
    <div class="nt-pl-bar" role="progressbar" aria-label="Tiến độ ủng hộ" aria-valuemin="0" aria-valuemax="${p.goal}" aria-valuenow="${done}"><i style="width:${pct}%"></i></div>
    <div class="nt-pl-n"><span><b>${c == null ? '…' : num(c)}</b>/${num(p.goal)} ${esc(unit)}</span><b>${vnd(done * p.per)}</b></div>
    <div class="nt-pl-f"><span>${c != null && c >= p.goal ? 'Đã đạt mục tiêu · ' : ''}Chuyển ngày ${ymdVN(p.pay)}${auto ? ' · mỗi người 1 lần' : p.at ? ` · số ngày ${new Date(p.at).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}` : ''}</span>${proof}</div>
  </div>`;
}
function ntPledgeLine(n) {
  if (!n.pledge) return '';
  const { p, c, unit, done, pct } = ntPledgeNums(n);
  return `<span class="nt-item-pl"><span class="nt-pl-bar"><i style="width:${pct}%"></i></span>${c == null ? '…' : c.toLocaleString('vi-VN')}/${p.goal.toLocaleString('vi-VN')} ${esc(unit)} · ${vnd(done * p.per)} ủng hộ ${esc(p.cause)}</span>`;
}
function ntPopShow(n) {
  ntPopDone = true; ntEv(n, 'show');
  const never = ntStore.get('nt-pop') || [], remember = () => ntStore.set('nt-pop', [...new Set([...never, n.id])].slice(-80));
  if (n.freq === 'day') { const d = ntStore.get('nt-pop-day') || {}; d[n.id] = new Date().toDateString(); ntStore.set('nt-pop-day', Object.fromEntries(Object.entries(d).slice(-40))); }
  if (!n.freq || n.freq === 'once') remember();
  const el = document.createElement('div'), last = document.activeElement;
  el.className = 'nt-pop';
  el.style.setProperty('--c', NT_TONE[n.tone] || NT_TONE.gold);
  const dc = n.icon === 'discord' && !n.pledge;
  const btn = n.btn && n.href ? `<a class="nt-pop-go" href="${esc(n.href)}"${/^https:/.test(n.href) ? ' target="_blank" rel="noopener"' : ''}>${dc ? DC_GLYPH : ''}${esc(n.btn)}</a>` : '';
  // Discord: logo Discord + logo MetaCoVN, nền tím Discord pha vàng MetaCoVN
  const hero = n.img ? `<img class="nt-pop-img" src="${esc(n.img)}" alt="">`
    : dc ? `<div class="nt-pop-hero dc" aria-hidden="true"><i class="dc-spark s1"></i><i class="dc-spark s2"></i><i class="dc-spark s3"></i><span class="dc-l">${DC_GLYPH}</span><b class="dc-x">+</b><span class="dc-r"><img src="/assets/brand/icon-192.png" alt=""></span></div>`
    : NT_ICON[n.icon] ? `<div class="nt-pop-hero${NT_BRAND.has(n.icon) ? ' brand' : ''}" aria-hidden="true"><span>${NT_ICON[n.icon]}</span></div>` : '';
  el.innerHTML = `<div tabindex="-1" class="nt-pop-card${n.img ? ' has-img' : hero ? ' has-hero' : ''}${n.pledge ? ' has-pl' : ''}${dc ? ' is-dc' : ''}" role="dialog" aria-modal="true" aria-labelledby="nt-pop-t">
    <button class="nt-pop-x" aria-label="Đóng thông báo">✕</button>
    ${hero}
    <div class="nt-pop-b"><span class="nt-pop-tag">${dc ? 'Cộng đồng Discord' : 'Thông báo'}</span>
      <h2 id="nt-pop-t">${esc(n.title || 'Thông báo từ MetaCoVN')}</h2>
      <div class="nt-pop-txt">${ntBody(n.text)}</div>
      ${ntPledgeBox(n)}
      <div class="nt-pop-acts">${btn}<button class="nt-pop-close">${btn ? 'Để sau' : 'Đã hiểu'}</button></div>
      ${n.freq === 'once' ? '' : '<label class="nt-pop-never"><input type="checkbox"> Không hiện lại thông báo này</label>'}
    </div></div>`;
  document.body.append(el); document.documentElement.classList.add('nt-lock');
  const close = how => { ntEv(n, how); if ($('.nt-pop-never input', el)?.checked) { remember(); ntEv(n, 'never'); } el.remove(); document.documentElement.classList.remove('nt-lock'); document.removeEventListener('keydown', key); last?.focus?.(); };
  const key = e => { if (e.key === 'Escape') close('out'); };
  document.addEventListener('keydown', key);
  el.onclick = e => { const t = e.target; if (t.closest('.nt-pl a')) return; if (t.closest('.nt-pl-gal')) { ntGallery(n.pledge.imgs); return; } if (t === el) close('out'); else if (t.closest('.nt-pop-x')) close('x'); else if (t.closest('.nt-pop-close')) close('later'); else if (t.closest('.nt-pop-go')) close('go'); };
  $('.nt-pop-card', el).focus({ preventScroll: true });
}
function bellItems() {
  const list = (D.notices || []).filter(n => n.kind === 'bell' || n.kind === 'popup').map(n => ({ id: n.id, at: n.at, tone: n.tone, icon: n.pledge ? '♥' : '!', title: n.title || n.text, sub: n.title ? n.text : '', pl: ntPledgeLine(n), href: n.href, btn: n.btn }));
  const A = D.noticeAuto || {};
  if (A.data !== false && D.meta.updatedAt && !D.meta.demo) list.push({ id: `data-${D.meta.updatedAt}`, at: D.meta.updatedAt, tone: 'gold', icon: '↻', title: 'Số liệu vừa cập nhật', sub: `${num(D.meta.matches)} trận · bản ${pv() || '–'}. Tier list đã tính lại.`, href: '/comps/' });
  if (A.posts !== false) for (const p of (typeof newsPosts === 'function' ? newsPosts() : D.posts).slice(0, 3)) {
    const at = Date.parse(p.date); if (Number.isFinite(at)) list.push({ id: `post-${p.slug}`, at, tone: 'green', icon: 'B', title: `Bài mới: ${p.title}`, href: `/${p.slug}/` });
  }
  list.push(...followChanges());
  return list.filter(x => Date.now() - x.at < 30 * 864e5).sort((a, b) => b.at - a.at).slice(0, 12);
}
const agoVN = ts => { const m = Math.max(1, Math.round((Date.now() - ts) / 60000)); return m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : m < 2880 ? 'Hôm qua' : `${Math.round(m / 1440)} ngày trước`; };
function bellInit() {
  const top = $('.header-top');
  if (!top || $('#nt-bell')) return;
  const items = bellItems();
  const seen = ntStore.get('nt-seen') || 0;
  const unread = items.filter(x => x.at > seen).length;
  const wrap = document.createElement('div');
  wrap.className = 'nt-bell-wrap';
  wrap.innerHTML = `<button id="nt-bell" class="nt-bell" aria-haspopup="true" aria-expanded="false" aria-label="Thông báo${unread ? `, ${unread} mục mới` : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>${unread ? `<b>${unread > 9 ? '9+' : unread}</b>` : ''}</button>
    <div class="nt-menu" hidden><div class="nt-menu-h"><b>Thông báo</b></div>${items.length ? items.map(x => `<a class="nt-item${x.at > seen ? ' new' : ''}" href="${esc(x.href || '#')}"${/^https:/.test(x.href || '') ? ' target="_blank" rel="noopener"' : ''} style="--c:${NT_TONE[x.tone] || NT_TONE.gold}"><i aria-hidden="true">${x.icon}</i><span><b>${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${x.pl || ''}<em>${agoVN(x.at)}</em></span></a>`).join('') : '<p class="nt-empty">Chưa có thông báo nào.</p>'}</div>`;
  top.append(wrap);
  const btn = $('#nt-bell', wrap), menu = $('.nt-menu', wrap);
  const setOpen = open => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open && items.length) { ntStore.set('nt-seen', Math.max(...items.map(x => x.at))); $('b', btn)?.remove(); } };
  btn.onclick = e => { e.stopPropagation(); setOpen(menu.hidden); };
  document.addEventListener('click', e => { if (!menu.hidden && !wrap.contains(e.target)) setOpen(false); if (e.target.closest('.nt-item')) setOpen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); } });
}

// ---------- KHUNG: nav, footer, tìm kiếm
const ICONS = {
  trophy: 'M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3zm-1 4v1a2 2 0 0 0 1 1.7V7zm12 0v2.7A2 2 0 0 0 18 8V7z',
  calc: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 3v4h10V5zm0 7v2h2v-2zm4 0v2h2v-2zm4 0v6h2v-6zm-8 4v2h2v-2zm4 0v2h2v-2z',
  list: 'M3 5h4v3H3zm6 0h12v3H9zM3 10.5h4v3H3zm6 0h12v3H9zM3 16h4v3H3zm6 0h12v3H9z',
  fire: 'M12 2s5 5 5 10a5 5 0 0 1-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4 1-6 1-8z',
  user: 'M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 12c5 0 9 2.5 9 6v2H3v-2c0-3.5 4-6 9-6z',
  box: 'M12 2l9 5v10l-9 5-9-5V7zm0 2.3L5.5 8 12 11.6 18.5 8z',
  table: 'M3 4h18v16H3zm2 2v3h6V6zm8 0v3h6V6zM5 11v3h6v-3zm8 0v3h6v-3zM5 16v2h6v-2zm8 0v2h6v-2z',
  sync: 'M12 4V1L8 5l4 4V6a6 6 0 0 1 6 6h2a8 8 0 0 0-8-8zm-6 8H4a8 8 0 0 0 8 8v3l4-4-4-4v3a6 6 0 0 1-6-6z',
  trend: 'M3 17l6-6 4 4 7-7v4h2V4h-8v2h4l-5 5-4-4-8 8z',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15 15 0 0 0-1.3-4 8 8 0 0 1 4.3 4zM12 4c.8 1.1 1.6 2.6 2 4h-4c.4-1.4 1.2-2.9 2-4zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4zm.8 2h3a15 15 0 0 0 1.3 4 8 8 0 0 1-4.3-4zm3-8h-3a8 8 0 0 1 4.3-4 15 15 0 0 0-1.3 4zM12 20c-.8-1.1-1.6-2.6-2-4h4c-.4 1.4-1.2 2.9-2 4zm2.3-6H9.7a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4zm.3 5.9a15 15 0 0 0 1.3-3.9h3a8 8 0 0 1-4.3 4zM16.3 14a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4z',
  hex: 'M12 2l8.66 5v10L12 22l-8.66-5V7zm0 4.3L7.4 9v6l4.6 2.7 4.6-2.7V9z',
  grid: 'M12 2l4 2.3v4.6L12 11 8 8.9V4.3zM6 11l4 2.3v4.6L6 20l-4-2.1v-4.6zm12 0l4 2.3v4.6L18 20l-4-2.1v-4.6z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm2 0h6V7a3 3 0 0 0-6 0z',
  target: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
};
function frame() {
  const m = D.meta;
  $('#site-name').textContent = m.siteName || 'MetaCoVN';
  $('#site-tagline').textContent = m.tagline || '';
  const patchPost = D.posts.find(p => /cập nhật/i.test(p.category || ''));
  const nav = [['fire', `Đội Hình Mùa ${set()}`, '/comps/', 'comps'], ['user', 'Tướng', '/units/', 'units'], ['box', 'Trang Bị', '/items/', 'items'], ['hex', 'Lõi', '/augments/', 'augments'], ['grid', 'Team Builder', '/team-builder/', 'team-builder'],
    ...(D.unlocks ? [['lock', 'Mở Khoá Tướng', '/mo-khoa-tuong/', 'mo-khoa-tuong']] : []),
    ['trend', 'Ai Lên Ai Xuống', '/ai-len-ai-xuong/', 'ai-len-ai-xuong'], ['globe', `VN vs ${D.meta.comparePlatform ? serverName(D.meta.comparePlatform).replace('Hàn Quốc', 'Hàn') : 'Hàn'}`, '/so-sanh-server/', 'so-sanh-server'],
    ...(D.meta.hasLeaderboard ? [['trophy', 'Bảng Xếp Hạng', '/bang-xep-hang/', 'bang-xep-hang']] : []), ['calc', 'Máy Tính Roll', '/may-tinh-roll/', 'may-tinh-roll'], ['list', 'Tạo Tier List', '/tao-tier-list/', 'tao-tier-list'], ['target', 'Luyện Tập', '/luyen-tap/', 'luyen-tap'], ['table', 'Bảng Tỷ Lệ', '/table/', 'table'], ['sync', `Cập Nhật TFT ${pv()}`, patchPost ? `/${patchPost.slug}/` : '/category/cap-nhat/', patchPost?.slug || 'category']];
  $('#nav-items').innerHTML = nav.map(([i, t, h, s]) => `<a href="${h}" data-sec="${s}"><svg viewBox="0 0 24 24"><path d="${ICONS[i]}"/></svg>${esc(t)}</a>`).join('');
  bellInit(); dcHeadBtn();
  const cats = [...new Set(D.posts.map(p => p.category).filter(Boolean))];
  const so = D.site?.social || {};
  const SOC = {
    facebook: 'M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07',
    tiktok: 'M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
    youtube: 'M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6z',
    discord: 'M20.32 4.37A19.8 19.8 0 0 0 15.4 2.85l-.69 1.29a18.3 18.3 0 0 0-5.49 0l-.7-1.29a19.7 19.7 0 0 0-4.92 1.52C.53 9.05-.32 13.58.1 18.06a19.9 19.9 0 0 0 6.1 3.09l1.3-2.03a13 13 0 0 1-1.9-.9l.46-.36c3.93 1.79 8.18 1.79 12.06 0l.46.36c-.6.35-1.24.65-1.9.9l1.3 2.03a19.8 19.8 0 0 0 6.1-3.09c.5-5.18-.84-9.67-3.76-13.69zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42s.96-2.42 2.16-2.42 2.18 1.1 2.16 2.42c0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42s.95-2.42 2.15-2.42 2.18 1.1 2.16 2.42c0 1.34-.95 2.42-2.16 2.42z',
    zalo: 'M12 2.5C6.2 2.5 1.5 6.4 1.5 11.2c0 2.7 1.5 5.1 3.9 6.7l-.8 3.6 4.1-2.2c1 .3 2.1.4 3.3.4 5.8 0 10.5-3.9 10.5-8.6S17.8 2.5 12 2.5zM7 13.6H4.4v-.8l1.8-2.4H4.5v-.9H7v.8l-1.8 2.4H7zm3.6 0h-.8v-.3c-.2.2-.5.4-.9.4-.8 0-1.4-.7-1.4-1.6s.6-1.6 1.4-1.6c.4 0 .7.1.9.4v-.3h.8zm1.7 0h-.9V9h.9zm2.5.1c-.9 0-1.6-.7-1.6-1.7s.7-1.7 1.6-1.7 1.6.7 1.6 1.7-.7 1.7-1.6 1.7z',
    email: 'M2 5.5A1.5 1.5 0 0 1 3.5 4h17A1.5 1.5 0 0 1 22 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18.5zm2 .9v.3l8 5.6 8-5.6v-.3zM20 9l-8 5.5L4 9v9h16z',
  };
  const socials = [...['facebook', 'tiktok', 'youtube', 'discord', 'zalo'].filter(k => so[k]).map(k => [k, so[k]]), ...(m.contactEmail ? [['email', `mailto:${m.contactEmail}`]] : [])];
  const NAMES = { facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', discord: 'Discord', zalo: 'Zalo', email: 'Email' };
  const lbl = setLabel();
  $('#footer').innerHTML = `<div class="foot-glow" aria-hidden="true"></div><div class="container"><div class="cols">
    <div class="foot-brand"><a class="logo" href="/"><img class="logo-img" src="/assets/brand/logo-ngang.png" width="160" height="40" alt="${esc(m.siteName || '')}"><span><small>${esc(m.tagline || '')}</small></span></a>
      <p><b>${esc(m.siteName || '')}</b> thống kê meta Đấu Trường Chân Lý (TFT) cho người chơi Việt Nam: tier list đội hình, tướng, trang bị, tộc hệ và hướng dẫn từng bài, tính từ trận xếp hạng cao.</p>
      <p class="foot-stat"><span>Bản ${esc(pv())}</span><span>${sample()}</span><span>Cập nhật ${timeAgo(m.updatedAt)}</span></p>
      <button type="button" class="btn ghost sm install-app" hidden><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M11 3h2v9.6l3.3-3.3 1.4 1.4L12 16.4l-5.7-5.7 1.4-1.4 3.3 3.3zM5 19h14v2H5z"/></svg>Cài MetaCoVN lên máy</button>
      ${socials.length ? `<div class="socials">${socials.map(([k, u]) => `<a class="soc soc-${k}" href="${esc(u)}" ${k === 'email' ? '' : 'target="_blank" rel="noopener"'} title="${NAMES[k]}" aria-label="${NAMES[k]}"><svg viewBox="0 0 24 24"><path d="${SOC[k]}"/></svg></a>`).join('')}</div>` : ''}</div>
    <div><h4>Tra cứu</h4><ul><li><a href="/comps/">Đội hình</a></li><li><a href="/units/">Tướng</a></li><li><a href="/items/">Trang bị</a></li><li><a href="/traits/">Tộc hệ</a></li><li><a href="/augments/">Lõi nâng cấp</a></li><li><a href="/team-builder/">Team Builder</a></li>${D.unlocks ? '<li><a href="/mo-khoa-tuong/">Mở khoá tướng</a></li>' : ''}</ul></div>
    <div><h4>Mùa ${esc(set())}${lbl ? ` · ${esc(lbl)}` : ''}</h4><ul><li><a href="/may-tinh-roll/">Máy tính roll</a></li><li><a href="/tao-tier-list/">Tự tạo tier list</a></li>${D.meta.hasLeaderboard ? '<li><a href="/bang-xep-hang/">Bảng xếp hạng</a></li>' : ''}<li><a href="/table/">Bảng tỷ lệ</a></li><li><a href="/ai-len-ai-xuong/">Ai lên, ai xuống</a></li><li><a href="/so-sanh-server/">Việt Nam vs Hàn Quốc</a></li><li><a href="/luyen-tap/">Góc luyện tập</a></li>${cats.map(c => `<li><a href="/category/${slug(c)}/">${esc(c)}</a></li>`).join('')}</ul></div>
    <div><h4>Thông tin</h4><ul>${D.pages.filter(p => p.group === 'Thông Tin').map(p => `<li><a href="/${p.slug}/">${esc(p.title)}</a></li>`).join('')}${D.pages.some(p => p.slug === 'lien-he') ? '' : '<li><a href="/lien-he/">Liên hệ</a></li>'}<li><a href="/gop-y/">Góp ý / Báo lỗi</a></li></ul></div>
  </div><div class="legal"><span>© ${new Date().getFullYear()} ${esc(m.siteName || '')}${m.contactEmail ? ` · <a href="mailto:${esc(m.contactEmail)}">${esc(m.contactEmail)}</a>` : ''}</span>
  <span>${esc(m.siteName || '')} isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</span>
  <span>${esc(m.siteName || '')} không được Riot Games xác nhận và không phản ánh quan điểm của Riot Games hay bất kỳ ai chính thức tham gia sản xuất hoặc quản lý các sản phẩm của Riot Games. Riot Games và mọi sản phẩm liên quan là thương hiệu hoặc thương hiệu đã đăng ký của Riot Games, Inc.</span></div></div>`;

  if (typeof showInstall === 'function') setTimeout(showInstall);
  // tìm kiếm
  const index = [
    ...D.comps.map(c => ({ t: c.name, h: `/comps/${c.id}/`, k: 'Đội hình', icon: by.unit[c.carry]?.icon })),
    ...D.units.map(u => ({ t: u.name, h: `/units/${u.slug}/`, k: 'Tướng', icon: u.icon })),
    ...D.items.filter(i => i.type !== 'component').map(i => ({ t: i.name, h: `/items/${i.slug}/`, k: 'Trang bị', icon: i.icon })),
    ...D.traits.map(t => ({ t: t.name, h: `/traits/${t.slug}/`, k: 'Tộc hệ', icon: t.icon })),
    ...D.augments.map(a => ({ t: a.name, h: `/augments/${a.slug}/`, k: 'Lõi', icon: a.icon })),
    ...D.posts.map(p => ({ t: p.title, h: `/${p.slug}/`, k: 'Bài viết' })),
    ...(D.unlocks ? [{ t: `Cách mở khoá tướng Mùa ${D.unlocks.set}`, h: '/mo-khoa-tuong/', k: 'Hướng dẫn' }, ...D.unlocks.champions.filter(c => !c.unit).map(c => ({ t: `${c.name} (mở khoá)`, h: '/mo-khoa-tuong/', k: 'Mở khoá' }))] : []),
  ].map(x => ({ ...x, s: slug(x.t) }));
  const box = $('#search-results'), input = $('#search');
  input.oninput = () => {
    const q = slug(input.value);
    if (!q) { box.hidden = true; return; }
    const res = index.filter(x => x.s.includes(q)).sort((a, b) => a.s.indexOf(q) - b.s.indexOf(q)).slice(0, 12);
    box.innerHTML = res.map((x, i) => `<a href="${x.h}" class="${i ? '' : 'active'}">${img(x.icon, x.t, 'item-ic')}<span>${esc(x.t)}</span><small>${x.k}</small></a>`).join('') || '<div style="padding:10px">Không tìm thấy</div>';
    box.hidden = false;
  };
  input.onkeydown = e => { if (e.key === 'Enter') { const f = $('a', box); if (f) f.click(); input.blur(); } if (e.key === 'Escape') box.hidden = true; };
  document.addEventListener('click', e => { if (!e.target.closest('.search')) box.hidden = true; });
}

// ---------- ĐẾM LƯỢT XEM (của chính web, không cookie, không bên thứ ba; tôn trọng "Do Not Track")
// Chỉ gửi: đường dẫn trang, trang giới thiệu (lần đầu), utm_source, độ rộng màn hình, ngôn ngữ, đã từng ghé chưa. Không gửi gì để nhận ra bạn.
const TRK = { id: null, path: '', t0: 0, vis: 0, first: true };
const trkStore = (k, v) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k); } catch { return null; } };
// mã ngẫu nhiên của máy này (không phải cookie, không chứa thông tin gì về bạn); xoá dữ liệu trình duyệt là mất
function trkVid() {
  let v = trkStore('mcv_vid');
  if (!/^[a-f0-9]{16,32}$/.test(v || '')) { const a = new Uint8Array(12); crypto.getRandomValues(a); v = trkStore('mcv_vid', [...a].map(x => x.toString(16).padStart(2, '0')).join('')); }
  return v || '';
}
const trkOff = () => trkStore('mcv_admin') === '1' || navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true || !/^https?:$/.test(location.protocol) || /^\/admin/.test(location.pathname);
function trkLeave() {
  if (!TRK.id) return;
  const ms = TRK.vis + (document.visibilityState === 'visible' ? performance.now() - TRK.t0 : 0);
  if (ms < 1000) return;
  const body = JSON.stringify({ id: TRK.id, d: Math.round(ms / 1000), v: trkVid() });
  try { navigator.sendBeacon('/api/hit/leave', new Blob([body], { type: 'text/plain' })); } catch { /* bỏ qua */ }
}
function track() {
  if (trkOff() || location.pathname === TRK.path) return;
  trkLeave();
  TRK.id = null; TRK.path = location.pathname; TRK.vis = 0; TRK.t0 = performance.now();
  let ret = false, ent = false;
  try {
    const today = new Date().toISOString().slice(0, 10), seen = localStorage.getItem('mcv_seen');
    ret = !!seen && seen !== today; if (!seen) localStorage.setItem('mcv_seen', today);
    if (!sessionStorage.getItem('mcv_s')) { ent = true; sessionStorage.setItem('mcv_s', '1'); }
  } catch { /* trình duyệt chặn bộ nhớ */ }
  const u = new URL(location.href);
  const data = { v: trkVid(), p: location.pathname, r: TRK.first ? document.referrer : '', u: TRK.first ? u.searchParams.get('utm_source') || '' : '', w: screen.width || innerWidth, l: (navigator.language || '').slice(0, 12), ret, ent };
  TRK.first = false;
  const path = TRK.path;
  fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive: true })
    .then(r => (r.ok || r.status === 202 ? r.json() : null)).then(j => { if (j?.admin) trkStore('mcv_admin', '1'); if (j?.id && TRK.path === path) TRK.id = j.id; }).catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { TRK.vis += performance.now() - TRK.t0; trkLeave(); } else TRK.t0 = performance.now();
});
addEventListener('pagehide', () => { if (document.visibilityState === 'visible') trkLeave(); });

// ---------- GÓP Ý / BÁO LỖI
const FB_KIND = [['gop-y', 'Góp ý'], ['loi-so-lieu', 'Báo lỗi số liệu'], ['loi-trang', 'Báo lỗi trang web'], ['noi-dung', 'Báo cáo nội dung'], ['khac', 'Khác']];
function shrinkImage(file, maxW = 1400) {
  return new Promise((res, rej) => {
    const im = new Image(), url = URL.createObjectURL(file);
    im.onload = () => {
      URL.revokeObjectURL(url);
      let w = im.naturalWidth, h = im.naturalHeight; const k = Math.min(1, maxW / w); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
      let q = 0.82, out = c.toDataURL('image/webp', q);
      if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', q);
      while (out.length > 520_000 && q > 0.35) { q -= 0.12; out = c.toDataURL(out.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg', q); }
      out.length > 540_000 ? rej(new Error('Ảnh quá lớn, hãy chụp nhỏ hơn')) : res(out);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Không đọc được ảnh này')); };
    im.src = url;
  });
}
function pageFeedback(q) {
  setSeo(SEO().feedback());
  const kind = FB_KIND.some(k => k[0] === q.get('loai')) ? q.get('loai') : 'gop-y';
  const page = (q.get('trang') || '').slice(0, 300);
  const mail = D.meta.contactEmail;
  setTimeout(async () => {
    const form = $('#fb-form'); if (!form) return;
    const st = { kind, img: null, t0: Date.now(), ts: '', qt: '', wid: null };
    const err = $('#fb-err'), btn = $('#fb-send');
    const showErr = m => { err.textContent = m; err.hidden = !m; if (m) err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    $$('#fb-kind button').forEach(b => { b.onclick = () => { st.kind = b.dataset.k; $$('#fb-kind button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); }; });
    const msg = $('#fb-msg'), cnt = $('#fb-cnt');
    msg.oninput = () => { cnt.textContent = `${msg.value.length}/3000`; };
    $('#fb-file').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (!/^image\//.test(f.type)) return showErr('Chỉ đính kèm được ảnh (PNG, JPG, WebP)');
      try { st.img = await shrinkImage(f); $('#fb-prev').innerHTML = `<img src="${st.img}" alt="Ảnh đính kèm"><button type="button" class="btn ghost sm" id="fb-noimg">Bỏ ảnh</button>`; $('#fb-noimg').onclick = () => { st.img = null; $('#fb-prev').innerHTML = ''; }; showErr(''); }
      catch (x) { showErr(x.message); }
    };
    const check = $('#fb-check');
    const loadCheck = async () => {
      let c = {};
      try { c = await (await fetch('/api/feedback/config', { cache: 'no-store' })).json(); } catch { /* bỏ qua */ }
      if (c.off) { form.hidden = true; $('#fb-off').hidden = false; return; }
      if (c.turnstile) {
        check.innerHTML = '<div id="fb-ts"></div>';
        const draw = () => { st.wid = window.turnstile.render('#fb-ts', { sitekey: c.turnstile, theme: 'dark', language: 'vi', callback: t => { st.ts = t; }, 'expired-callback': () => { st.ts = ''; }, 'error-callback': () => { st.ts = ''; } }); };
        if (window.turnstile) draw();
        else { const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async = true; sc.onload = draw; sc.onerror = () => { check.innerHTML = '<p class="fb-note">Không tải được ô kiểm tra người thật. Hãy tắt chặn quảng cáo cho trang này rồi tải lại.</p>'; }; document.head.appendChild(sc); }
      } else if (c.q) setQ(c.q);
    };
    const setQ = qq => { st.qt = qq.token; check.innerHTML = `<label class="fb-q"><span>Kiểm tra bạn không phải người máy: <b>${esc(qq.text)}</b></span><input id="fb-qa" inputmode="numeric" autocomplete="off" maxlength="3" required placeholder="Kết quả"></label>`; };
    await loadCheck();
    form.onsubmit = async e => {
      e.preventDefault(); showErr('');
      const v = id => $(id).value.trim();
      const body = { name: v('#fb-name'), email: v('#fb-email'), kind: st.kind, page: v('#fb-page'), msg: v('#fb-msg'), img: st.img, agree: $('#fb-agree').checked, website: $('#fb-web').value, t: Date.now() - st.t0, ts: st.ts, qt: st.qt, qa: $('#fb-qa')?.value || '' };
      if (body.name.length < 2) return showErr('Vui lòng nhập tên của bạn');
      if (!/^\S+@\S+\.\S+$/.test(body.email)) return showErr('Email chưa đúng. Chúng tôi trả lời qua email này.');
      if (body.msg.length < 10) return showErr('Nội dung hơi ngắn, bạn viết rõ hơn một chút nhé');
      if (!body.agree) return showErr('Vui lòng tích vào ô đồng ý ở cuối');
      if (st.wid !== null && !st.ts) return showErr('Bấm vào ô kiểm tra người thật trước khi gửi');
      btn.disabled = true; btn.textContent = 'Đang gửi…';
      try {
        const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (j.newQ) setQ(j.newQ);
          if (st.wid !== null && window.turnstile) { window.turnstile.reset(st.wid); st.ts = ''; }
          throw new Error(j.error || 'Không gửi được, thử lại sau nhé');
        }
        $('#fb-wrap').innerHTML = `<div class="panel fb-done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.2-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4z"/></svg>
          <h2>Đã nhận được, cảm ơn ${esc(body.name)}!</h2><p>Chúng tôi sẽ xem và trả lời qua <b>${esc(body.email)}</b>. Nếu không thấy thư, bạn xem thử cả mục Thư rác (Spam).</p>
          <p><a class="btn ghost" href="/">Về trang chủ</a> <a class="btn ghost" href="/gop-y/">Gửi thêm góp ý</a></p></div>`;
        window.scrollTo(0, 0);
      } catch (x) { showErr(x.message); btn.disabled = false; btn.textContent = 'Gửi góp ý'; }
    };
  });
  return `${crumb([['Góp ý & Báo lỗi']])}
  <h1>${esc(SEO().feedback().h1)}</h1>
  <p class="intro">Thấy số liệu sai, trang bị lỗi hay muốn web có thêm tính năng gì? Gửi cho chúng tôi ở đây. Mỗi thư đều được đọc, và chúng tôi trả lời qua email bạn để lại.</p>
  <div id="fb-wrap" class="fb-wrap">
  <div class="panel" id="fb-off" hidden><p>Hộp thư góp ý đang tạm nghỉ.${mail ? ` Bạn gửi email tới <a href="mailto:${esc(mail)}">${esc(mail)}</a> nhé.` : ''}</p></div>
  <form id="fb-form" class="panel fb-form" novalidate>
    <div class="fb-field"><span class="fb-lbl">Bạn muốn gửi gì?</span><div class="fb-kind" id="fb-kind" role="radiogroup">${FB_KIND.map(([k, t]) => `<button type="button" class="chip${k === kind ? ' on' : ''}" data-k="${k}" role="radio" aria-checked="${k === kind}">${t}</button>`).join('')}</div></div>
    <div class="fb-row">
      <label class="fb-field"><span class="fb-lbl">Tên của bạn</span><input id="fb-name" maxlength="80" autocomplete="name" required placeholder="Ví dụ: Long"></label>
      <label class="fb-field"><span class="fb-lbl">Email để nhận trả lời</span><input id="fb-email" type="email" maxlength="120" autocomplete="email" inputmode="email" required placeholder="ban@gmail.com"></label>
    </div>
    <label class="fb-field"><span class="fb-lbl">Nội dung</span><textarea id="fb-msg" rows="6" maxlength="3000" required placeholder="Mô tả càng rõ càng tốt: bạn thấy gì, ở đâu, đúng ra phải thế nào…"></textarea><small class="fb-cnt" id="fb-cnt">0/3000</small></label>
    <label class="fb-field"><span class="fb-lbl">Trang liên quan <i>(không bắt buộc)</i></span><input id="fb-page" maxlength="300" inputmode="url" value="${esc(page)}" placeholder="Dán link trang, ví dụ https://metacovn.com/comps/..."></label>
    <div class="fb-field"><span class="fb-lbl">Ảnh chụp màn hình <i>(không bắt buộc)</i></span>
      <label class="btn ghost fb-up"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M5 5h3l2-2h4l2 2h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm7 3.5A4.5 4.5 0 1 0 12 17.5 4.5 4.5 0 0 0 12 8.5zm0 2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z"/></svg>Chọn ảnh<input type="file" id="fb-file" accept="image/*" hidden></label>
      <div class="fb-prev" id="fb-prev"></div></div>
    <label class="fb-hp" aria-hidden="true">Website<input id="fb-web" tabindex="-1" autocomplete="off"></label>
    <div class="fb-check" id="fb-check"><p class="fb-note">Đang tải ô kiểm tra người thật…</p></div>
    <label class="fb-agree"><input type="checkbox" id="fb-agree"><span>Tôi đồng ý để ${esc(D.meta.siteName || 'web')} lưu thư này và dùng email trên để trả lời tôi (xem <a href="/chinh-sach-quyen-rieng-tu/">chính sách quyền riêng tư</a>).</span></label>
    <p class="fb-err" id="fb-err" role="alert" hidden></p>
    <button class="btn primary big" id="fb-send" type="submit">Gửi góp ý</button>
  </form></div>`;
}

load().then(() => { frame(); route(); }).catch(err => { $('#main').innerHTML = `<div class="panel">Không tải được dữ liệu: ${esc(err.message)}</div>`; });


// ---------- Cài như ứng dụng (PWA)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
var installEvt = null;
function showInstall() { document.querySelectorAll('.install-app').forEach(b => { b.hidden = !installEvt; }); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; showInstall(); });
addEventListener('appinstalled', () => { installEvt = null; showInstall(); });
document.addEventListener('click', async e => {
  const b = e.target.closest('.install-app'); if (!b || !installEvt) return;
  installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; showInstall();
});
