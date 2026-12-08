// ===== DTCL Stats — giao diện (không cần framework) =====
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = { meta: {}, comps: [], units: [], items: [], traits: [], posts: [], pages: [] };
const by = {};

// ---------- tải dữ liệu
async function load() {
  const get = async (f, fb) => { try { const r = await fetch(`/data/${f}`, { cache: 'no-cache' }); return r.ok ? r.json() : fb; } catch { return fb; } };
  const [meta, comps, units, items, traits, posts] = await Promise.all([
    get('meta.json', {}), get('comps.json', []), get('units.json', []), get('items.json', []), get('traits.json', []), get('posts.json', { posts: [], pages: [] }),
  ]);
  Object.assign(D, { meta, comps, units, items, traits, posts: posts.posts || [], pages: posts.pages || [] });
  by.unit = Object.fromEntries(units.map(u => [u.id, u]));
  by.unitSlug = Object.fromEntries(units.map(u => [u.slug, u]));
  by.comp = Object.fromEntries(comps.map(c => [c.id, c]));
  by.itemId = Object.fromEntries(items.map(i => [i.id, i]));
  by.itemSlug = Object.fromEntries(items.map(i => [i.slug, i]));
  by.trait = Object.fromEntries(traits.map(t => [t.id, t]));
  by.traitSlug = Object.fromEntries(traits.map(t => [t.slug, t]));
}

// ---------- tiện ích hiển thị
const initials = s => esc(String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?');
window.__ph = (el) => { const d = document.createElement('span'); d.className = 'ph-img ' + (el.className || ''); d.textContent = el.alt ? el.alt.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase() : '?'; el.replaceWith(d); };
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

function timeAgo(ts) {
  if (!ts) return '–';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 60) return `${Math.max(m, 1)} phút trước`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} giờ trước`;
  return `${Math.round(h / 24)} ngày trước`;
}
const dateVN = d => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

function champ(u, { star, items = [], carry, showName = true } = {}) {
  const full = by.unit[u.id] || u;
  return `<a class="champ${carry ? ' carry' : ''}" href="${unitHref(full)}" title="${esc(full.name)}">
    ${star === 3 ? '<span class="stars">✭✭✭</span>' : ''}
    <span class="img cost-${full.cost}">${img(full.icon, full.name)}</span>
    ${items.length ? `<span class="items">${items.map(it => img(it.icon, it.name)).join('')}</span>` : ''}
    ${showName ? `<span class="name">${esc(full.name)}</span>` : ''}
  </a>`;
}
const traitChip = t => `<a class="trait s${t.style || 0}" href="${traitHref(t)}" title="${esc(t.name)}">${img(t.icon, t.name)}${t.num ?? ''}</a>`;
const traitText = ts => ts.map(t => `<a href="${traitHref(t)}">${esc(t.name)}</a>`).join(', ');
const itemIcon = (it, size = 32) => `<a href="${itemHref(it)}" title="${esc(it.name)}">${img(it.icon, it.name, 'item-ic')}</a>`;
const tierBox = (t, sm) => (t ? `<span class="tier ${t}${sm ? ' sm' : ''}">${t}</span>` : '');
const diffBadge = d => `<span class="badge ${d === 'Dễ' ? 'easy' : d === 'Khó' ? 'hard' : 'mid'}">${esc(d)}</span>`;
const crumb = parts => `<div class="breadcrumb">${[[esc(D.meta.siteName || 'Trang chủ'), '/'], ...parts].map(([t, h], i, a) => (i < a.length - 1 && h ? `<a href="${h}">${t}</a>` : t)).join(' / ')}</div>`;
const demoFlag = () => (D.meta.demo ? `<div class="demo-flag">⚠ Đang hiển thị <b>dữ liệu giả lập</b> để xem thử giao diện. Chạy <code>npm run update</code> với Riot API key để lấy số liệu thật.</div>` : '');
const sample = () => `${(D.meta.matches || 0).toLocaleString('vi-VN')} trận`;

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

function sidebar() {
  const cats = [...new Set(D.posts.map(p => p.category).filter(Boolean))].sort();
  return `<aside class="sidebar">
    <h3>Danh mục</h3><ul>${cats.map(c => `<li><a href="/category/${slug(c)}/">${esc(c)}</a></li>`).join('') || '<li>Chưa có bài viết</li>'}</ul>
    <h3>Bài viết gần đây</h3>${D.posts.slice(0, 4).map(p => `<a class="recent" href="/${p.slug}/">${p.cover ? `<img class="ph" src="${esc(p.cover)}" alt="" style="object-fit:cover;width:100%">` : `<div class="ph" style="background:linear-gradient(135deg,#2a1c55,#0f3b4a)"></div>`}${esc(p.title)}</a>`).join('')}
  </aside>`;
}
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function setTitle(t, desc) {
  document.title = t ? `${t} - ${D.meta.siteName || 'DTCL Stats'}` : `${D.meta.siteName || 'DTCL Stats'} – Thống Kê Meta TFT & Đội Hình DTCL Mùa ${set()}`;
  if (desc) $('meta[name=description]').setAttribute('content', desc);
}

// ---------- TRANG CHỦ
function pageHome() {
  setTitle('');
  const top = D.comps.filter(c => c.tier === 'S' || c.tier === 'A').slice(0, 5);
  const traits = D.traits.filter(t => t.comps > 0).slice(0, 28);
  return `
  <section class="hero"><div><h2>DTCL MÙA ${esc(set())}</h2><p>${esc(D.meta.setName || '')} · Bản ${esc(D.meta.patch || '')}</p></div></section>
  <div class="home-title"><h1>Meta TFT Mùa ${esc(set())}</h1></div>
  <p style="text-align:center;max-width:760px;margin:0 auto 14px">Thống kê từ ${sample()} xếp hạng ${esc((D.meta.tiers || []).map(t => t[0] + t.slice(1).toLowerCase()).join(', '))} máy chủ ${esc((D.meta.platform || '').toUpperCase())}, cập nhật ${timeAgo(D.meta.updatedAt)}. Đội hình, tướng và trang bị mạnh nhất bản ${esc(D.meta.patch || '')}.</p>
  <p style="text-align:center"><a class="btn red" href="/comps/">Đội Hình Mùa ${esc(set())}</a> &nbsp; <a class="btn green" href="/units/">Tướng Mùa ${esc(set())}</a></p>
  ${demoFlag()}
  <div class="grid3" style="margin:24px 0">
    <div class="panel feature"><div class="ic">📊</div><h3>Số Liệu Thực Tế</h3><p>Mọi chỉ số lấy từ trận đấu xếp hạng cao thủ qua Riot API, không phải cảm tính.</p></div>
    <div class="panel feature"><div class="ic">🔄</div><h3>Luôn Cập Nhật</h3><p>Dữ liệu được làm mới theo từng bản vá, chỉ tính các trận của bản mới nhất.</p></div>
    <div class="panel feature"><div class="ic">🧭</div><h3>Đọc Meta Nhanh</h3><p>Vị trí TB, tỉ lệ Top 4, tỉ lệ chọn — biết ngay bài nào mạnh, bài nào dễ bị tranh.</p></div>
  </div>
  <div class="grid2">
    <div class="panel"><h3>Top Đội Hình</h3>${top.map(c => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)">${tierBox(c.tier, 1)}<a href="/comps/${c.id}/" style="color:#fff;font-weight:600">${esc(c.name)}</a><span class="num" style="margin-left:auto">TB ${fmt(c.avg)} · Top4 ${pctf(c.top4)}</span></div>`).join('') || 'Chưa có dữ liệu'}
      <p style="margin:10px 0 0"><a href="/comps/">Xem tất cả đội hình ›</a></p></div>
    <div class="panel"><h3>Bài Viết Mới Nhất</h3><div class="posts-list">${D.posts.slice(0, 8).map(p => `<a href="/${p.slug}/"><span>${esc(p.title)}</span><small>${dateVN(p.date)}</small></a>`).join('') || 'Chưa có bài viết'}</div></div>
  </div>
  <div class="panel"><h3>Đội Hình Theo Tộc Hệ</h3><div class="trait-list grid3" style="gap:0 24px">${traits.map(t => `<a href="/comps/?trait=${t.id}">${img(t.icon, t.name, 'item-ic')}${esc(t.name)}</a>`).join('')}</div></div>`;
}

// ---------- ĐỘI HÌNH
function compRow(c) {
  return `<div class="comp ${c.tier}" data-id="${c.id}">
    <div class="tierbox">${tierBox(c.tier)}</div>
    <div class="body">
      <div class="head"><h3><a href="/comps/${c.id}/">${esc(c.name)}</a></h3>
        <div class="traits">${c.traits.map(traitChip).join('')}</div>
        <div class="meta">${c.tags.includes('reroll') ? '<span class="badge tag">Reroll</span>' : ''}${diffBadge(c.difficulty)}<span class="badge lv">Lv ${c.level}</span></div></div>
      <div class="board">${c.units.map(u => champ(u, { star: u.star, items: u.items, carry: u.carry })).join('')}</div>
    </div>
    <div class="side">
      <div>Vị trí TB <b class="${avgClass(c.avg)}">${fmt(c.avg)}</b></div>
      <div>Top 4 <b>${pctf(c.top4)}</b> · Top 1 <b>${pctf(c.win)}</b></div>
      <div>Tỉ lệ chọn <b>${pctf(c.pick)}</b></div>
      <div>${c.games.toLocaleString('vi-VN')} trận</div>
    </div>
    <button class="toggle" aria-label="Mở rộng">⌄</button>
    <div class="detail"><div class="grid2"><div><h4>Phân bố thứ hạng</h4>${distChart(c.placements)}</div>
      <div><h4>Trang bị ưu tiên</h4>${c.units.filter(u => u.items.length).map(u => `<div style="display:flex;align-items:center;gap:8px;margin:6px 0">${champ(u, { showName: false })}<b style="color:#fff;min-width:90px">${esc(u.name)}</b><span class="item-row">${u.items.map(it => itemIcon(it)).join('')}</span></div>`).join('')}
      <p><a href="/comps/${c.id}/">Xem chi tiết đội hình ›</a></p></div></div></div>
  </div>`;
}

function pageComps(q) {
  setTitle(`Top Đội Hình DTCL Mạnh Nhất Mùa ${set()} [Phiên Bản ${D.meta.patch}]`, `Tổng hợp đội hình DTCL mạnh nhất mùa ${set()} bản ${D.meta.patch} theo dữ liệu trận đấu.`);
  const traitsInComps = D.traits.filter(t => t.comps > 0);
  setTimeout(() => {
    let tab = q.get('tab') || 'all', trait = q.get('trait') || '';
    const list = $('#comp-list');
    const draw = () => {
      const rows = D.comps.filter(c => (tab === 'all' || c.tags.includes(tab)) && (!trait || c.traits.some(t => t.id === trait)));
      list.innerHTML = rows.map(compRow).join('') || '<div class="panel">Không có đội hình phù hợp.</div>';
      $$('.comp .toggle', list).forEach(b => b.onclick = () => b.closest('.comp').classList.toggle('open'));
      const u = new URL(location.href); u.searchParams.delete('tab'); u.searchParams.delete('trait');
      if (tab !== 'all') u.searchParams.set('tab', tab); if (trait) u.searchParams.set('trait', trait);
      history.replaceState(null, '', u.pathname + u.search);
    };
    $$('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.onclick = () => { tab = b.dataset.t; $$('.tabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    const sel = $('#trait-sel'); sel.value = trait; sel.onchange = () => { trait = sel.value; draw(); };
    draw();
  });
  return `${crumb([['Đội Hình DTCL']])}
  <h1>Top Đội Hình DTCL Mạnh Nhất Mùa ${esc(set())} [Phiên Bản ${esc(D.meta.patch)}]</h1>
  <p class="intro">Tổng hợp top đội hình DTCL mạnh nhất mùa ${esc(set())} phiên bản ${esc(D.meta.patch)}, tính từ ${sample()} xếp hạng cao thủ. Nhấn vào tên từng đội hình để xem chi tiết cách lên đồ và phân bố thứ hạng.</p>
  ${demoFlag()}
  <div class="toolbar"><span class="pill">Patch ${esc(D.meta.patch)}</span><span class="pill">Cập nhật lần cuối: ${timeAgo(D.meta.updatedAt)}</span>
    <select id="trait-sel"><option value="">Đội Hình Tiêu Biểu</option>${traitsInComps.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
  <div class="tabs"><button data-t="all">Tất Cả</button><button data-t="reroll">Reroll</button><button data-t="fast8">Fast 8</button><button data-t="fast9">Fast 9</button></div>
  <div id="comp-list"></div>`;
}

function pageComp(id) {
  const c = by.comp[id];
  if (!c) return page404();
  setTitle(`${c.name} Mùa ${set()}: Cách Chơi & Build Đội Hình`, `Đội hình ${c.name} DTCL mùa ${set()}: vị trí TB ${fmt(c.avg)}, top 4 ${pctf(c.top4)}, trang bị và biến thể.`);
  const carry = c.units.find(u => u.carry);
  const related = (c.related || []).map(r => by.comp[r]).filter(Boolean);
  return `${crumb([['Đội Hình DTCL', '/comps/'], [esc(c.name)]])}
  <h1>${esc(c.name)}</h1>
  <p class="intro">🕓 Cập nhật lần cuối: ${dateVN(D.meta.updatedAt)} · Bản ${esc(D.meta.patch)}</p>
  ${demoFlag()}
  <h2>Triển Khai Đội Hình</h2>
  <div id="comp-list">${compRow(c)}</div>
  ${statCards(c)}
  <div class="grid2">
    <div class="panel"><h3>Phân Bố Thứ Hạng</h3>${distChart(c.placements)}</div>
    <div class="panel"><h3>Tộc Hệ</h3><div class="traits" style="gap:8px">${c.traits.map(t => `${traitChip(t)} <span style="margin-right:8px">${esc(t.name)}</span>`).join('')}</div>
      <p style="margin-top:14px">Chủ lực: ${carry ? `<a href="${unitHref(carry)}"><b>${esc(carry.name)}</b></a>` : '–'} · Cấp độ phổ biến: <b>Lv ${c.level}</b> · Độ khó: ${diffBadge(c.difficulty)}</p></div>
  </div>
  <div class="panel"><h3>Phân Tích Trang Bị</h3>
    <div class="table-wrap"><table class="data"><thead><tr><th>Tướng</th><th>Trang bị ưu tiên</th><th>Xuất hiện</th></tr></thead><tbody>
    ${c.units.map(u => `<tr><td><a class="uname" href="${unitHref(u)}"><span class="img cost-${u.cost}">${img(u.icon, u.name)}</span>${esc(u.name)}${u.star === 3 ? ' <span style="color:var(--gold)">✭✭✭</span>' : ''}</a></td><td><span class="item-row">${u.items.map(it => itemIcon(it)).join('') || '–'}</span></td><td class="num">${u.rate}%</td></tr>`).join('')}
    </tbody></table></div></div>
  ${related.length ? `<h2>Đội Hình Liên Quan</h2>${related.map(compRow).join('')}` : ''}`;
}

// ---------- TƯỚNG
function pageUnits() {
  setTitle(`Danh Sách Tướng DTCL Mùa ${set()}`, `Tổng hợp tướng DTCL mùa ${set()}: tier, vị trí TB, top 4, trang bị chuẩn.`);
  const costs = [...new Set(D.units.map(u => u.cost))].sort((a, b) => a - b);
  setTimeout(() => {
    const st = { q: '', cost: new Set(), tier: new Set() };
    const el = $('#units-table');
    const cols = [
      { key: 'name', label: 'Tướng', w: '24%', render: u => `<a class="uname" href="/units/${u.slug}/"><span class="img cost-${u.cost}">${img(u.icon, u.name)}</span>${esc(u.name)}</a>` },
      { key: 'tier', label: 'Tier', render: u => tierBox(u.tier, 1), sort: u => (u.tier ? 'SABCD'.indexOf(u.tier) : null) },
      { key: 'cost', label: 'Cost', render: u => `<b class="costc-${u.cost}">${u.cost}</b>` },
      { key: 'traits', label: 'Hệ/Tộc', nosort: true, cls: 'hide-sm', render: u => traitText(u.traits) },
      { key: 'avg', label: 'Vị trí TB', render: u => `<span class="num ${avgClass(u.avg)}">${fmt(u.avg)}</span>` },
      { key: 'top4', label: 'Top 4', defAsc: false, render: u => `<span class="num">${pctf(u.top4)}</span>` },
      { key: 'win', label: 'Top 1', defAsc: false, cls: 'hide-sm', render: u => `<span class="num">${pctf(u.win)}</span>` },
      { key: 'pick', label: 'Tỉ lệ chọn', defAsc: false, render: u => `<span class="num">${pctf(u.pick)}</span>` },
      { key: 'games', label: 'Số trận', defAsc: false, cls: 'hide-sm', render: u => `<span class="num">${(u.games || 0).toLocaleString('vi-VN')}</span>` },
    ];
    const draw = () => {
      const q = slug(st.q);
      const rows = D.units.filter(u => (!q || slug(u.name).includes(q) || u.traits.some(t => slug(t.name).includes(q)))
        && (!st.cost.size || st.cost.has(u.cost)) && (!st.tier.size || st.tier.has(u.tier)));
      sortableTable(el, rows, cols, 'tier');
    };
    $('#f-q').oninput = e => { st.q = e.target.value; draw(); };
    $$('.chip').forEach(ch => ch.onclick = () => {
      const s = st[ch.dataset.f], v = ch.dataset.f === 'cost' ? +ch.dataset.v : ch.dataset.v;
      s.has(v) ? s.delete(v) : s.add(v); ch.classList.toggle('on'); draw();
    });
    $('#f-reset').onclick = () => { st.q = ''; st.cost.clear(); st.tier.clear(); $('#f-q').value = ''; $$('.chip').forEach(c => c.classList.remove('on')); draw(); };
    draw();
  });
  return `${crumb([['Tướng DTCL']])}
  <h1>Danh Sách Tướng DTCL Mùa ${esc(set())}</h1>
  <p class="intro">Tổng hợp các tướng DTCL mùa ${esc(set())} kèm thống kê bản ${esc(D.meta.patch)} (${sample()}). Nhấp vào từng tướng để xem trang bị chuẩn và đội hình tối ưu.</p>
  ${demoFlag()}
  <div class="with-sidebar"><div>
    <table class="filters">
      <tr><th>Tìm Kiếm</th><td><input id="f-q" placeholder="Tìm kiếm tướng hoặc tộc hệ"></td></tr>
      <tr><th>Vàng</th><td>${costs.map(c => `<span class="chip" data-f="cost" data-v="${c}">${c}</span>`).join('')}</td></tr>
      <tr><th>Tier</th><td>${['S', 'A', 'B', 'C', 'D'].map(t => `<span class="chip" data-f="tier" data-v="${t}">${t}</span>`).join('')}</td></tr>
      <tr><th></th><td><button class="reset" id="f-reset">Reset Filter</button></td></tr>
    </table>
    <div id="units-table"></div>
  </div>${sidebar()}</div>`;
}

function pageUnit(s) {
  const u = by.unitSlug[s];
  if (!u) return page404();
  setTitle(`${u.name} DTCL Mùa ${set()} - Build / Đội Hình / Lên Đồ`, `Thông tin ${u.name} DTCL mùa ${set()}: trang bị chuẩn, đội hình mạnh nhất, vị trí TB ${fmt(u.avg)}.`);
  const st = u.stats || {};
  const comps = (u.comps || []).map(id => by.comp[id]).filter(Boolean);
  const topItems = u.items.slice(0, 5);
  const traits = u.traits.map(t => by.trait[t.id] || t);
  const as = v => (v == null ? '–' : Array.isArray(v) ? v.join('/') : (Math.round(v * 100) / 100));
  return `${crumb([['Tướng DTCL', '/units/'], [esc(u.name)]])}
  <h1>${esc(u.name)} DTCL Mùa ${esc(set())} – Build / Đội Hình / Lên Đồ</h1>
  <p class="intro">Thông tin ${esc(u.name)} DTCL mùa ${esc(set())} mới nhất: lên đồ chuẩn và đội hình ${esc(u.name)} mạnh nhất theo dữ liệu bản ${esc(D.meta.patch)}.</p>
  ${demoFlag()}
  <div class="unit-hero">
    <div>
      <div class="unit-card">
        <div class="art cost-${u.cost}" style="border-color:var(--c${u.cost})">${img(u.tile || u.icon, u.name)}
          <div class="cap"><b>${esc(u.name)}</b><div class="traits" style="margin-top:4px">${traits.map(t => `<a class="trait" href="${traitHref(t)}">${img(t.icon, t.name)}${esc(t.name)}</a>`).join('')}</div></div></div>
        <ul class="kv">
          <li>💰 Giá <b class="costc-${u.cost}">${u.cost}</b></li>
          <li>💧 Mana <b>${st.initialMana ?? 0}/${st.mana ?? '–'}</b></li>
          <li>❤️ Máu <b>${st.hp ? [1, 1.8, 3.24].map(m => Math.round(st.hp * m)).join('/') : '–'}</b></li>
          <li>⚔️ Sát thương <b>${st.ad ? [1, 1.5, 2.25].map(m => Math.round(st.ad * m)).join('/') : '–'}</b></li>
          <li>⚡ Tốc độ đánh <b>${as(st.as)}</b></li>
          <li>🎯 Tầm đánh <b>${st.range ?? '–'}</b></li>
          <li>🛡️ Giáp <b>${st.armor ?? '–'}</b></li>
          <li>🔮 Kháng Phép <b>${st.mr ?? '–'}</b></li>
        </ul>
        ${u.ability?.name ? `<div class="ability"><h3>Kỹ Năng: ${esc(u.ability.name)}</h3>${esc(u.ability.desc)}</div>` : ''}
      </div>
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
  <h2 style="margin-top:20px">Đội Hình ${esc(u.name)}</h2>
  ${comps.map(compRow).join('') || '<div class="panel">Chưa có đội hình nổi bật chứa tướng này.</div>'}
  <h2 style="margin-top:20px">Hệ/Tộc ${esc(u.name)}</h2>
  <div class="grid2">${traits.map(traitPanel).join('')}</div>`;
}

function traitPanel(t) {
  return `<div class="panel"><h3><a href="${traitHref(t)}" style="color:#fff">${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</a></h3>
    ${t.desc ? `<p style="white-space:pre-line">${esc(t.desc)}</p>` : ''}
    ${(t.breakpoints || []).length ? `<div class="traits">${t.breakpoints.map(b => `<span class="trait s${b.style}">${b.min} tướng</span>`).join('')}</div>` : ''}
    ${t.games ? `<p style="margin:10px 0 0;font-size:12.5px">Kích hoạt trong ${pctf(t.pick)} đội · Vị trí TB ${fmt(t.avg)} · Top 4 ${pctf(t.top4)}</p>` : ''}</div>`;
}

// ---------- TRANG BỊ
const ITEM_GROUPS = [['completed', 'Trang Bị Thường'], ['emblem', 'Trang Bị Ấn'], ['artifact', 'Trang Bị Tạo Tác'], ['radiant', 'Trang Bị Ánh Sáng'], ['component', 'Trang Bị Thành Phần']];
function pageItems(q) {
  setTitle(`Danh Sách Trang Bị DTCL Mùa ${set()}`, `Tổng hợp trang bị DTCL mùa ${set()}: công thức, tỉ lệ thắng, tướng cầm tốt nhất.`);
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
  ${demoFlag()}
  <div class="tabs"><a href="/items/" class="${view === 'grid' ? 'on' : ''}" style="padding:6px 14px">Danh sách</a><a href="/items/?view=table" class="${view === 'table' ? 'on' : ''}" style="padding:6px 14px">Bảng thống kê</a></div>
  ${view === 'grid'
    ? ITEM_GROUPS.map(([t, label]) => { const list = D.items.filter(i => i.type === t).sort((a, b) => a.name.localeCompare(b.name, 'vi')); return list.length ? `<div class="panel"><h3>${label}</h3><div class="items-grid">${list.map(it => `<a href="/items/${it.slug}/">${img(it.icon, it.name)}${esc(it.name)}</a>`).join('')}</div></div>` : ''; }).join('')
    : `<div class="tabs">${ITEM_GROUPS.filter(([t]) => D.items.some(i => i.type === t)).map(([t, l], i) => `<button data-t="${t}" class="${i ? '' : 'on'}">${l.replace('Trang Bị ', '')}</button>`).join('')}</div><div id="items-table"></div>`}`;
}

function pageItem(s) {
  const it = by.itemSlug[s];
  if (!it) return page404();
  setTitle(`${it.name} DTCL Mùa ${set()}`, `${it.name}: công thức, chỉ số, tướng cầm tốt nhất trong DTCL mùa ${set()}.`);
  return `${crumb([['Trang Bị', '/items/'], [esc(it.name)]])}
  <div class="with-sidebar"><div>
    <h1 style="display:flex;align-items:center;gap:12px">${img(it.icon, it.name, 'item-ic')} ${esc(it.name)} ${tierBox(it.tier)}</h1>
    ${it.from?.length ? `<div class="panel"><h3>Công Thức</h3><div class="item-row" style="align-items:center;gap:10px">${it.from.map(f => itemIcon(f) + `<span>${esc(f.name)}</span>`).join('<b style="color:#fff">+</b>')}</div></div>` : ''}
    ${it.desc ? `<div class="panel"><h3>Hiệu Ứng</h3><p style="white-space:pre-line;margin:0">${esc(it.desc)}</p></div>` : ''}
    ${statCards(it)}
    <div class="panel"><h3>Tướng Cầm Tốt Nhất</h3><div class="table-wrap"><table class="data"><thead><tr><th>Tướng</th><th>Vị trí TB</th><th>Số lần</th></tr></thead><tbody>
      ${it.holders.map(h => `<tr><td><a class="uname" href="${unitHref(h)}"><span class="img cost-${by.unit[h.id]?.cost || 1}">${img(h.icon, h.name)}</span>${esc(h.name)}</a></td><td class="num ${avgClass(h.avg)}">${fmt(h.avg)}</td><td class="num">${h.games}</td></tr>`).join('') || '<tr><td colspan="3">Chưa đủ dữ liệu</td></tr>'}
    </tbody></table></div></div>
  </div>${sidebar()}</div>`;
}

// ---------- TỘC HỆ
function pageTraits() {
  setTitle(`Bảng Tộc Hệ DTCL Mùa ${set()}`);
  setTimeout(() => sortableTable($('#traits-table'), D.traits, [
    { key: 'name', label: 'Tộc/Hệ', render: t => `<a class="uname" href="/traits/${t.slug}/">${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</a>` },
    { key: 'avg', label: 'Vị trí TB', render: t => `<span class="num ${avgClass(t.avg)}">${fmt(t.avg)}</span>` },
    { key: 'top4', label: 'Top 4', defAsc: false, render: t => `<span class="num">${pctf(t.top4)}</span>` },
    { key: 'pick', label: 'Tỉ lệ kích hoạt', defAsc: false, render: t => `<span class="num">${pctf(t.pick)}</span>` },
    { key: 'levels', label: 'Theo mốc', nosort: true, cls: 'hide-sm', render: t => t.levels.map(l => `<span class="trait s${l.style}" title="TB ${fmt(l.avg)}">${l.num}: ${fmt(l.avg)}</span>`).join(' ') },
  ], 'pick', false));
  return `${crumb([['Bảng Tỷ Lệ', '/table/'], ['Tộc Hệ']])}<h1>Bảng Tộc Hệ DTCL Mùa ${esc(set())}</h1>
  <p class="intro">Vị trí trung bình và tỉ lệ top 4 của từng tộc hệ theo mốc kích hoạt, bản ${esc(D.meta.patch)}.</p>${demoFlag()}<div id="traits-table"></div>`;
}
function pageTrait(s) {
  const t = by.traitSlug[s];
  if (!t) return page404();
  setTitle(`${t.name} DTCL Mùa ${set()}`);
  const units = D.units.filter(u => u.traits.some(x => x.id === t.id)).sort((a, b) => a.cost - b.cost);
  const comps = D.comps.filter(c => c.traits.some(x => x.id === t.id));
  return `${crumb([['Tộc Hệ', '/traits/'], [esc(t.name)]])}<h1>${img(t.icon, t.name, 'item-ic')} ${esc(t.name)}</h1>
  ${traitPanel(t)}
  <div class="panel"><h3>Tướng</h3><div class="board" style="display:flex;flex-wrap:wrap;gap:8px">${units.map(u => champ(u)).join('')}</div></div>
  <div class="panel"><h3>Hiệu Quả Theo Mốc</h3><div class="table-wrap"><table class="data"><thead><tr><th>Mốc</th><th>Vị trí TB</th><th>Top 4</th><th>Tỉ lệ</th></tr></thead><tbody>
  ${t.levels.map(l => `<tr><td><span class="trait s${l.style}">${l.num}</span></td><td class="num ${avgClass(l.avg)}">${fmt(l.avg)}</td><td class="num">${pctf(l.top4)}</td><td class="num">${pctf(l.pick)}</td></tr>`).join('')}</tbody></table></div></div>
  ${comps.length ? `<h2>Đội Hình ${esc(t.name)}</h2>${comps.map(compRow).join('')}` : ''}`;
}

// ---------- BẢNG TỶ LỆ
function pageTable() {
  setTitle(`Bảng Tỷ Lệ & Cơ Chế TFT Mùa ${set()}`);
  const groups = {};
  for (const p of D.pages.filter(x => x.group !== 'Thông Tin')) (groups[p.group || 'Hệ Thống'] ||= []).push(p);
  return `<h1 class="title-center">Bảng Tỷ Lệ & Cơ Chế TFT Mùa ${esc(set())}</h1>
  <p class="intro">Tổng hợp bảng thống kê, tỷ lệ và cơ chế trong Đấu Trường Chân Lý. Số liệu thống kê được tính lại mỗi lần cập nhật dữ liệu.</p>
  <h2 class="section-h">Thống Kê</h2>
  <div class="link-grid">
    <a class="link-card" href="/traits/">📈 Bảng Tộc Hệ</a>
    <a class="link-card" href="/items/?view=table">🗡️ Bảng Trang Bị</a>
    <a class="link-card" href="/units/">👤 Bảng Tướng</a>
  </div>
  ${Object.entries(groups).map(([g, list]) => `<h2 class="section-h">${esc(g)}</h2><div class="link-grid">${list.map(p => `<a class="link-card" href="/${p.slug}/">${p.icon ? esc(p.icon) + ' ' : ''}${esc(p.title)}</a>`).join('')}</div>`).join('')}`;
}

// ---------- BÀI VIẾT
function pagePost(p) {
  setTitle(p.title, p.excerpt);
  return `<div class="with-sidebar"><article class="post">
    ${crumb([...(p.category ? [[esc(p.category), `/category/${slug(p.category)}/`]] : p.group ? [['Bảng Tỷ Lệ', '/table/']] : []), [esc(p.title)]])}
    <h1>${esc(p.title)}</h1>${p.date ? `<p>🕓 ${dateVN(p.date)}</p>` : ''}
    ${p.cover ? `<img class="cover" src="${esc(p.cover)}" alt="">` : ''}
    ${p.toc?.length > 2 ? `<details class="toc" open><summary>☰ Mục Lục</summary><ol>${p.toc.filter(t => t.level === 2).map(t => `<li><a href="#${t.id}" data-anchor>${esc(t.text)}</a></li>`).join('')}</ol></details>` : ''}
    <div class="content">${p.html}</div></article>${sidebar()}</div>`;
}
function pageCategory(s) {
  const posts = D.posts.filter(p => slug(p.category) === s);
  const name = posts[0]?.category || s;
  setTitle(name);
  return `<div class="with-sidebar"><div>${crumb([[esc(name)]])}<h1>${esc(name)}</h1>
    <div class="posts-list panel">${posts.map(p => `<a href="/${p.slug}/"><span>${esc(p.title)}</span><small>${dateVN(p.date)}</small></a>`).join('') || 'Chưa có bài viết'}</div></div>${sidebar()}</div>`;
}
function page404() { setTitle('Không tìm thấy'); return `<div class="panel" style="text-align:center;padding:60px"><h1>404</h1><p>Không tìm thấy trang này.</p><a class="btn red" href="/">Về trang chủ</a></div>`; }

// ---------- ĐỊNH TUYẾN
function route() {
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
  else if (a === 'category' && b) html = pageCategory(b);
  else { const p = D.posts.find(x => x.slug === a) || D.pages.find(x => x.slug === a); html = p ? pagePost(p) : page404(); }
  $('#main').innerHTML = html;
  $$('#nav-items a').forEach(l => l.classList.toggle('active', l.dataset.sec === a || (!a && l.dataset.sec === '')));
  $('#main-nav').classList.remove('open');
  if (!url.hash) window.scrollTo(0, 0);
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
window.addEventListener('popstate', route);

// ---------- KHUNG: nav, footer, tìm kiếm
const ICONS = {
  fire: 'M12 2s5 5 5 10a5 5 0 0 1-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4 1-6 1-8z',
  user: 'M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 12c5 0 9 2.5 9 6v2H3v-2c0-3.5 4-6 9-6z',
  box: 'M12 2l9 5v10l-9 5-9-5V7zm0 2.3L5.5 8 12 11.6 18.5 8z',
  table: 'M3 4h18v16H3zm2 2v3h6V6zm8 0v3h6V6zM5 11v3h6v-3zm8 0v3h6v-3zM5 16v2h6v-2zm8 0v2h6v-2z',
  sync: 'M12 4V1L8 5l4 4V6a6 6 0 0 1 6 6h2a8 8 0 0 0-8-8zm-6 8H4a8 8 0 0 0 8 8v3l4-4-4-4v3a6 6 0 0 1-6-6z',
};
function frame() {
  const m = D.meta;
  $('#site-name').textContent = (m.siteName || 'DTCL Stats').toUpperCase();
  $('#site-tagline').textContent = m.tagline || 'Guides & Stats';
  const patchPost = D.posts.find(p => /cập nhật/i.test(p.category || ''));
  const nav = [['fire', `Đội Hình Mùa ${set()}`, '/comps/', 'comps'], ['user', 'Tướng', '/units/', 'units'], ['box', 'Trang Bị', '/items/', 'items'],
    ['table', 'Bảng Tỷ Lệ', '/table/', 'table'], ['sync', `Cập Nhật TFT ${m.patch || ''}`, patchPost ? `/${patchPost.slug}/` : '/category/cap-nhat/', patchPost?.slug || 'category']];
  $('#nav-items').innerHTML = nav.map(([i, t, h, s]) => `<a href="${h}" data-sec="${s}"><svg viewBox="0 0 24 24"><path d="${ICONS[i]}"/></svg>${esc(t)}</a>`).join('');
  if (m.announcement) { $('#notice').hidden = false; $('#notice').textContent = '📢 ' + m.announcement; }
  const cats = [...new Set(D.posts.map(p => p.category).filter(Boolean))];
  $('#footer').innerHTML = `<div class="container"><div class="cols">
    <div><a class="logo" href="/"><img src="/assets/logo.svg" width="34" alt=""><span><b>${esc((m.siteName || '').toUpperCase())}</b><small>${esc(m.tagline || '')}</small></span></a>
      <p>Thống kê meta Đấu Trường Chân Lý từ dữ liệu trận đấu xếp hạng cao. Bản ${esc(m.patch || '')} · ${sample()} · cập nhật ${timeAgo(m.updatedAt)}.</p></div>
    <div><h4>Danh mục</h4><ul>${cats.map(c => `<li><a href="/category/${slug(c)}/">${esc(c)}</a></li>`).join('')}</ul></div>
    <div><h4>Liên kết nhanh</h4><ul><li><a href="/comps/">Đội hình</a></li><li><a href="/units/">Tướng</a></li><li><a href="/items/">Trang bị</a></li><li><a href="/traits/">Tộc hệ</a></li><li><a href="/table/">Bảng tỷ lệ</a></li></ul></div>
    <div><h4>Thông tin</h4><ul>${D.pages.filter(p => p.group === 'Thông Tin').map(p => `<li><a href="/${p.slug}/">${esc(p.title)}</a></li>`).join('')}</ul></div>
  </div><div class="legal"><span>© ${new Date().getFullYear()} ${esc(m.siteName || '')}</span>
  <span>${esc(m.siteName || '')} không được Riot Games xác nhận và không phản ánh quan điểm của Riot Games hay bất kỳ ai tham gia sản xuất hoặc quản lý Teamfight Tactics. Teamfight Tactics và Riot Games là thương hiệu hoặc thương hiệu đã đăng ký của Riot Games, Inc.</span></div></div>`;
  $('#menu-btn').onclick = () => $('#main-nav').classList.toggle('open');

  // tìm kiếm
  const index = [
    ...D.comps.map(c => ({ t: c.name, h: `/comps/${c.id}/`, k: 'Đội hình', icon: by.unit[c.carry]?.icon })),
    ...D.units.map(u => ({ t: u.name, h: `/units/${u.slug}/`, k: 'Tướng', icon: u.icon })),
    ...D.items.filter(i => i.type !== 'component').map(i => ({ t: i.name, h: `/items/${i.slug}/`, k: 'Trang bị', icon: i.icon })),
    ...D.traits.map(t => ({ t: t.name, h: `/traits/${t.slug}/`, k: 'Tộc hệ', icon: t.icon })),
    ...D.posts.map(p => ({ t: p.title, h: `/${p.slug}/`, k: 'Bài viết' })),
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

load().then(() => { frame(); route(); }).catch(err => { $('#main').innerHTML = `<div class="panel">Không tải được dữ liệu: ${esc(err.message)}</div>`; });
