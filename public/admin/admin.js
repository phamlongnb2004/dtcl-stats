// Trang quản trị MetaCoVN. File này công khai nhưng KHÔNG chứa mật khẩu hay khoá nào:
// đăng nhập được kiểm tra ở máy chủ (Cloudflare Worker), phiên đăng nhập là cookie HttpOnly mà JS không đọc được.
import { markdown, slugify } from '/assets/md.js';
import { htmlToMd, htmlStringToMd, cleanUrl } from '/admin/rte.js';
import { buildCustom, applyStyle, activeTraits, STYLE_PICKS, ROLL_LEVELS, TIERS } from '/assets/comp-edit.js';
import { augComps, augTargets } from '/assets/aug-match.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => (+n || 0).toLocaleString('vi-VN');
const app = $('#app');
// Ảnh lỗi thì bỏ đi (không dùng onerror="" trong HTML vì trang admin chặn mọi script viết thẳng trong trang)
document.addEventListener('error', e => { if (e.target?.tagName === 'IMG' && app.contains(e.target)) e.target.remove(); }, true);
const S = { me: null, permNames: {}, site: null, posts: [], comps: [], dataComps: [], units: [], traits: [], items: [], boards: {}, guides: {}, custom: {}, styles: {}, augpicks: {}, asel: null, adraft: null, csel: null, cdraft: null, cjust: null, gsel: null, bsel: null, meta: {}, tab: 'tong-quan', edit: null, extras: {}, range: '7d', fbStatus: 'moi', fbOpen: null };
const NAME = () => S.meta.siteName || 'MetaCoVN';

async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(`/api/admin/${path}`, {
    method, credentials: 'same-origin',
    headers: { 'X-Admin': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = {};
  try { j = await r.json(); } catch { j = { error: `Máy chủ trả lỗi ${r.status}` }; }
  if (!r.ok) { const e = new Error(j.error || `Lỗi ${r.status}`); e.status = r.status; e.data = j; throw e; }
  return j;
}
const getJson = async (u, fb) => { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : fb; } catch { return fb; } };
function toast(msg, bad = false) {
  $$('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = `toast${bad ? ' bad' : ''}`; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 3500);
}
const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } };

// Biểu tượng nét mảnh, 16px
const I = {
  home: '<path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r=".8"/><circle cx="15" cy="15" r=".8"/><circle cx="15" cy="9" r=".8"/><circle cx="9" cy="15" r=".8"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  hex: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8.5l3 1.7v3.6l-3 1.7-3-1.7v-3.6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 3-5.8 6.5-5.8s6.5 2.2 6.5 5.8"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.6c2.2.6 3.5 2.6 3.5 5.4"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".9"/><circle cx="4" cy="12" r=".9"/><circle cx="4" cy="18" r=".9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  inbox: '<path d="M4 13l2.2-7.3A1 1 0 0 1 7.2 5h9.6a1 1 0 0 1 1 .7L20 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 13h4.5l1.5 2.5h4L15.5 13H20"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  aug: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8v8M8.5 10l7 4M15.5 10l-7 4"/>',
  plus: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6.5 12 13l8.5-6.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

// ---------- đăng nhập
function loginView(msg = '') {
  app.className = 'adm-app';
  let step2 = false;
  app.innerHTML = `<div class="adm-auth"><div class="login">
    <div class="brand">${(NAME() === 'MetaCoVN' ? `<img class="logo-img" src="/assets/brand/logo-ngang.png" alt="MetaCoVN">` : `<img src="/assets/brand/icon-192.png" alt="">${esc(NAME())}`)}</div>
    <form class="card" id="login" autocomplete="on"><div class="card-b">
      <div><h1>Đăng nhập quản trị</h1><p>Dành cho chủ web và biên tập viên được cấp tài khoản.</p></div>
      <label class="field"><span>Tên đăng nhập</span><input class="input" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required autofocus></label>
      <label class="field"><span>Mật khẩu</span><input class="input" type="password" name="pw" autocomplete="current-password" maxlength="200" required></label>
      <label class="field" id="code-f" hidden><span>Mã xác thực 2 lớp (6 số trong ứng dụng Authenticator)</span><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7"></label>
      <button class="btn primary">Đăng nhập</button>
      <p class="err" role="alert">${esc(msg)}</p>
    </div></form>
    <p class="login-foot">Đăng nhập sai nhiều lần sẽ bị khoá tạm thời. <a href="/">Về trang chủ</a></p>
  </div></div>`;
  $('#login').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = $('#login button');
    await busy(btn, async () => {
      try {
        const r = await api('login', { method: 'POST', body: { username: f.u.value.trim(), password: f.pw.value, ...(step2 ? { code: f.code.value } : {}) } });
        if (r.need2fa) { step2 = true; $('#code-f').hidden = false; f.code.required = true; f.code.focus(); $('.err').textContent = ''; return; }
        await start();
      } catch (err) { $('.err').textContent = err.message; if (step2) f.code.value = ''; }
    });
  };
}
function setupView(msg) {
  app.innerHTML = `<div class="adm-auth"><div class="login" style="max-width:480px">
    <div class="brand">${(NAME() === 'MetaCoVN' ? `<img class="logo-img" src="/assets/brand/logo-ngang.png" alt="MetaCoVN">` : `<img src="/assets/brand/icon-192.png" alt="">${esc(NAME())}`)}</div>
    <div class="card"><div class="card-b"><h1>Trang quản trị chưa được cài</h1><p>${esc(msg)}</p>
    <p>Xem mục "Trang admin" trong README.md.</p></div></div></div></div>`;
}

async function start() {
  try {
    const [st, comps, meta, units, augments, traits, items] = await Promise.all([api('state'), getJson('/data/comps.json', []), getJson('/data/meta.json', {}), getJson('/data/units.json', []), getJson('/data/augments.json', []), getJson('/data/traits.json', []), getJson('/data/items.json', [])]);
    try { localStorage.setItem('mcv_admin', '1'); } catch { /* bỏ qua */ } // máy của admin: không đếm vào thống kê
    Object.assign(S, { me: st.me, permNames: st.permNames || {}, site: st.site, posts: st.posts, boards: st.boards || {}, guides: st.guides || {}, custom: st.custom || {}, styles: st.styles || {}, augpicks: st.augpicks || {}, extras: st.extras || {}, dataComps: comps, meta, units, augments, traits, items });
    rebuildComps();
    render();
  } catch (e) {
    if (e.status === 401) loginView();
    else if (e.status === 503) setupView(e.message);
    else app.innerHTML = `<div class="adm-auth"><div class="alert bad">Lỗi: ${esc(e.message)}</div></div>`;
  }
}

// ---------- khung
const NAV = [
  ['Chung', [['tong-quan', 'Tổng quan', 'home']]],
  ['Người xem', [['thong-ke', 'Thống kê truy cập', 'chart'], ['gop-y', 'Góp ý & báo cáo', 'inbox']]],
  ['Biên tập đội hình', [['tu-soan', 'Đội hình tự soạn', 'plus'], ['huong-dan', 'Hướng dẫn & lối chơi', 'doc'], ['vi-tri', 'Xếp vị trí', 'hex'], ['goi-y-loi', 'Gợi ý đội hình cho lõi', 'aug']]],
  ['Nội dung', [['thong-bao', 'Thông báo', 'bell'], ['chan-trang', 'Chân trang & mùa', 'globe'], ['bai-viet', 'Bài viết & trang', 'doc'], ['discord', 'Discord', 'chat']]],
  ['Số liệu', [['tu-dong', 'Tự động cập nhật', 'chart'], ['doi-hinh', 'Ghim / ẩn đội hình', 'grid'], ['ti-le', 'Tỉ lệ cửa hàng', 'dice']]],
  ['Tài khoản', [['tai-khoan', 'Tài khoản của tôi', 'user'], ['bien-tap-vien', 'Biên tập viên', 'users'], ['nhat-ky', 'Nhật ký thao tác', 'list']]],
];
// mục nào cần quyền gì (chủ web có tất cả)
// Thanh mục chính dưới đáy màn hình điện thoại
const TABBAR = [['tong-quan', 'Tổng quan', 'home'], ['huong-dan', 'Hướng dẫn', 'doc'], ['bai-viet', 'Bài viết', 'list'], ['thong-ke', 'Thống kê', 'chart'], ['gop-y', 'Góp ý', 'inbox']];
const NEED = { 'tu-dong': 'site', 'chan-trang': 'site', 'tu-soan': 'comps', 'huong-dan': 'comps', 'vi-tri': 'comps', 'goi-y-loi': 'comps', 'thong-bao': 'site', 'bai-viet': 'posts', 'doi-hinh': 'site', 'ti-le': 'site', 'bien-tap-vien': 'users', 'nhat-ky': 'audit', 'thong-ke': 'stats', 'gop-y': 'feedback', discord: 'owner' };
const allowed = k => !NEED[k] || (NEED[k] === 'owner' ? !!S.me?.owner : (S.me?.perms || []).includes(NEED[k]));
const VIEWS = {
  'tong-quan': ['Tổng quan', 'Tình trạng số liệu đang hiện trên web.', overview],
  'thong-ke': ['Thống kê truy cập', 'Ai đang xem web, xem trang nào, đến từ đâu. Đếm bằng công cụ riêng của web, không cookie, không lưu IP.', statsView],
  'gop-y': ['Góp ý & báo cáo', 'Thư người xem gửi ở trang Góp ý / Báo lỗi. Đọc, ghi chú và trả lời qua email.', feedbackView],
  'thong-bao': ['Thông báo', 'Thanh ghim đầu trang, thông báo trong chuông hoặc cửa sổ lớn giữa màn hình. Hẹn giờ hiện, hẹn giờ gỡ hoặc để mãi.', notice],
  'chan-trang': ['Chân trang & mùa', 'Tên mùa ở banner trang chủ và link mạng xã hội ở chân trang.', footerView],
  'bai-viet': ['Bài viết & trang', 'Bài soạn ở đây hiện trên web sau 1–2 phút, không cần đẩy code lại.', posts],
  'doi-hinh': ['Đội hình', 'Ghim đội hình lên mục Đề cử hoặc ẩn đội hình có số liệu lỗi. Số liệu không bị sửa.', comps],
  'vi-tri': ['Xếp vị trí', 'Cách xếp tướng trên bàn cờ cho từng đội hình. Riot không có dữ liệu vị trí nên phần này nhập tay.', boardsView],
  'tu-soan': ['Đội hình tự soạn', 'Tự tạo đội hình chưa có trong số liệu: tướng, sao, trang bị, chủ lực, hạng và lối chơi. Hiện trên web với nhãn Biên tập, không có số liệu trận.', customView],
  'goi-y-loi': ['Gợi ý đội hình cho lõi', 'Mục Đội Hình Nên Chọn Lõi Này ở trang từng lõi. Web tự gợi ý theo tộc hệ và tướng có trong lõi; ở đây bạn thêm đội tay, ẩn bớt hoặc tắt gợi ý tự động.', augPickView],
  'huong-dan': ['Hướng dẫn & lối chơi', 'Lối chơi (reroll cấp mấy, lên cấp mấy, mốc sao), tên hiển thị, tướng đầu trận, điều kiện chơi, mẹo mở khoá, nâng cấp ưu tiên, lõi nên chọn, ghi chú trang bị, mẹo bổ sung — hiện ở trang chi tiết đội hình.', guidesView],
  'tai-khoan': ['Tài khoản của tôi', 'Đổi mật khẩu và bật mã xác thực 2 lớp để bảo vệ tài khoản.', myAccount],
  'bien-tap-vien': ['Biên tập viên', 'Tạo tài khoản cho người viết hướng dẫn đội hình, bài viết… và chọn họ được làm gì.', usersView],
  'nhat-ky': ['Nhật ký thao tác', '300 thao tác gần nhất: ai làm gì, lúc nào, từ IP nào.', auditView],
  'tu-dong': ['Tự động cập nhật', 'Dán key Riot mới mỗi ngày (key dev hết hạn sau 24 giờ). Cloudflare tự lấy trận, sao lưu và cập nhật web mỗi 6 giờ, không cần mở máy tính.', autoView],
  discord: ['Discord', 'Bot lệnh gạch chéo và webhook đăng tin mới vào server Discord. Chỉ chủ web thấy mục này. Khoá dán ở đây lưu kín trên Cloudflare, không bao giờ hiện lại.', discordView],
  'ti-le': ['Tỉ lệ cửa hàng', 'Dùng cho trang Máy Tính Roll (tỉ lệ ra tướng và vàng lên cấp).', odds],
};
function counts() {
  return { 'tu-soan': Object.keys(S.custom || {}).length || '', 'huong-dan': Object.keys(S.guides || {}).length || '', 'vi-tri': Object.keys(S.boards || {}).length || '', 'goi-y-loi': Object.keys(S.augpicks || {}).length || '', 'bai-viet': S.posts.length || '', 'doi-hinh': (S.site.pinned || []).length ? `${S.site.pinned.length} ghim` : '', 'gop-y': S.extras?.fbNew ? `${S.extras.fbNew} mới` : '' };
}
function render() {
  if (!allowed(S.tab)) S.tab = 'tong-quan';
  const c = counts();
  app.className = 'adm-app';
  app.innerHTML = `<aside class="adm-side" id="side">
      <a class="adm-brand" href="/admin/">${(NAME() === 'MetaCoVN' ? `<img class="logo-img" src="/assets/brand/logo-ngang.png" alt="MetaCoVN">` : `<img src="/assets/brand/icon-192.png" alt=""><b>${esc(NAME())}</b>`)}<span>Admin</span></a>
      <nav class="adm-nav">${NAV.map(([g, items]) => { const its = items.filter(([k]) => allowed(k)); return its.length ? `<h4>${g}</h4>${its.map(([k, l, i]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${ico(i)}${l}<span class="count">${c[k] || ''}</span></button>`).join('')}` : ''; }).join('')}</nav>
      <div class="adm-me"><b>${esc(S.me?.name || '')}</b><span>${S.me?.owner ? 'Chủ web' : 'Biên tập viên'} · ${esc(S.me?.username || '')}${S.me?.totp ? ' · 2 lớp ✓' : ''}</span></div>
      <div class="adm-side-foot"><a href="/" target="_blank" rel="noopener">${ico('ext')}Xem web</a><button id="logout">${ico('out')}Đăng xuất</button></div>
    </aside>
    <main class="adm-main"><header class="adm-head" id="head"></header><div class="adm-body" id="view"></div></main>
    <div class="adm-scrim" id="scrim"></div>
    <nav class="adm-tabbar" aria-label="Mục chính">${TABBAR.filter(([k]) => allowed(k)).map(([k, l, i]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${ico(i)}<span>${l}</span>${k === 'gop-y' && S.extras?.fbNew ? `<i class="tb-dot">${S.extras.fbNew > 9 ? '9+' : S.extras.fbNew}</i>` : ''}</button>`).join('')}<button id="tb-more" class="${TABBAR.some(([k]) => k === S.tab) ? '' : 'on'}">${ico('menu')}<span>Thêm</span></button></nav>`;
  $$('.adm-nav button, .adm-tabbar button[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.edit = null; S.fbOpen = null; app.classList.remove('nav-open'); render(); window.scrollTo(0, 0); });
  $('#tb-more').onclick = () => app.classList.add('nav-open');
  $('#scrim').onclick = () => app.classList.remove('nav-open');
  $('#logout').onclick = async () => { try { await api('logout', { method: 'POST' }); } catch { /* bỏ qua */ } loginView('Đã đăng xuất.'); };
  const [title, desc, fn] = VIEWS[S.tab];
  head({ title, desc });
  fn($('#view'));
}
function head({ title, desc = '', crumb = '', acts = '' }) {
  $('#head').innerHTML = `<button class="adm-menu" id="menu" aria-label="Mở menu">${ico('menu')}</button>
    <div>${crumb ? `<div class="crumb">${crumb}</div>` : ''}<h1>${esc(title)}</h1>${desc ? `<p>${esc(desc)}</p>` : ''}</div><div class="acts">${acts}<button class="btn cmdk-btn" id="cmdk-open" title="Tìm hoặc gõ lệnh (Ctrl K)">${ico('search')}<span>Tìm hoặc gõ lệnh</span><kbd>Ctrl K</kbd></button></div>`;
  $('#menu').onclick = () => app.classList.toggle('nav-open');
  $('#cmdk-open').onclick = palette;
}
// Điện thoại: chọn đội hình xong thì cuộn tới phần soạn, giữ dải đội hình đang chọn trong tầm nhìn
function mobileFocus() {
  if (innerWidth > 760) return;
  const on = $('.bd-items button.on'); on?.scrollIntoView({ block: 'nearest', inline: 'center' });
  const card = $$('.bd-wrap > .card')[1]; if (card) window.scrollTo({ top: card.getBoundingClientRect().top + scrollY - 64 });
}
async function saveSite(patch, okMsg) {
  const r = await api('site', { method: 'PUT', body: { ...S.site, ...patch } });
  S.site = r.site; toast(okMsg || 'Đã lưu. Web cập nhật sau 1–2 phút.');
}


// ---------- Ctrl K: tìm mục, bài viết, đội hình và chạy lệnh nhanh
function palette() {
  if ($('#cmdk') || !S.me) return;
  const go = t => { S.tab = t; S.edit = null; render(); window.scrollTo(0, 0); };
  const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const items = [
    ...Object.entries(VIEWS).filter(([k]) => allowed(k)).map(([k, [t, d]]) => ({ kind: 'Mục', t, d, run: () => go(k) })),
    ...(allowed('tu-dong') ? [{ kind: 'Lệnh', t: 'Cập nhật số liệu ngay', d: 'Báo Cloudflare lấy trận và build lại', run: async () => { if (!confirm('Cập nhật số liệu ngay (mất khoảng 15–20 phút)?')) return; try { const r = await api('auto/run', { method: 'POST' }); toast(r.run.msg, !r.ok); } catch (e) { toast(e.message, true); } } }] : []),
    ...(allowed('thong-bao') ? [{ kind: 'Lệnh', t: 'Gửi thông báo mới', d: 'Thanh ghim, chuông hoặc cửa sổ lớn', run: () => { S.nEdit = null; go('thong-bao'); } }] : []),
    { kind: 'Lệnh', t: 'Xem web', d: 'Mở trang chủ ở tab mới', run: () => window.open('/', '_blank', 'noopener') },
    ...(allowed('bai-viet') ? (S.posts || []).map(p => ({ kind: 'Bài', t: p.title || p.slug, d: p.published ? 'Đã đăng · mở trên web' : 'Bản nháp', run: () => p.published ? window.open(`/${p.slug}/`, '_blank', 'noopener') : go('bai-viet') })) : []),
    ...(S.dataComps || []).map(c => ({ kind: 'Đội', t: c.name, d: `Hạng ${c.tier || '–'} · mở trang đội trên web`, run: () => window.open(`/comps/${c.id}/`, '_blank', 'noopener') })),
  ];
  const box = document.createElement('div');
  box.id = 'cmdk'; box.className = 'cmdk';
  box.innerHTML = `<div class="cmdk-card" role="dialog" aria-modal="true" aria-label="Tìm hoặc gõ lệnh"><input class="cmdk-in" placeholder="Tìm mục, bài viết, đội hình hoặc lệnh…" aria-label="Tìm"><div class="cmdk-list" role="listbox"></div><div class="cmdk-foot">↑ ↓ chọn · Enter mở · Esc đóng</div></div>`;
  document.body.append(box);
  const inp = $('.cmdk-in', box), list = $('.cmdk-list', box);
  let sel = 0, shown = [];
  const draw = () => {
    const q = norm(inp.value).trim();
    shown = (q ? items.filter(x => norm(`${x.t} ${x.d}`).includes(q)) : items.filter(x => x.kind !== 'Đội' && x.kind !== 'Bài')).slice(0, 12);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.innerHTML = shown.length ? shown.map((x, i) => `<button role="option" aria-selected="${i === sel}" data-i="${i}"><span class="cmdk-k">${x.kind}</span><b>${esc(x.t)}</b><small>${esc(x.d || '')}</small></button>`).join('') : '<p class="muted">Không thấy gì khớp.</p>';
    $('[aria-selected=true]', list)?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => box.remove();
  const run = i => { const x = shown[i]; if (!x) return; close(); x.run(); };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
    else if (e.key === 'Escape') close();
  };
  list.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) run(+b.dataset.i); };
  box.onclick = e => { if (e.target === box) close(); };
  draw(); inp.focus();
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });

// ---------- tổng quan
function ago(ts) {
  if (!ts) return '–';
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 48 * 60 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`;
}
function overview(el) {
  const m = S.meta, age = m.updatedAt ? (Date.now() - m.updatedAt) / 3600e3 : null;
  const health = m.demo ? ['bad', 'Dữ liệu giả lập', 'Web đang hiện số liệu mẫu. Chạy 3-LAY-SO-LIEU-THAT.bat trên máy có Riot API key để lấy số liệu thật.']
    : age == null ? ['bad', 'Chưa có số liệu', 'Chưa có lần cập nhật nào.']
      : age > 13 ? ['warn', 'Số liệu cũ', `Lần cập nhật cuối ${ago(m.updatedAt)}. Kiểm tra key Riot ở mục Tự động cập nhật (key dev hết hạn sau 24 giờ).`]
        : ['good', 'Bình thường', `Cập nhật ${ago(m.updatedAt)}, lần tiếp theo trong vòng 6 giờ.`];
  const pub = S.posts.filter(p => p.published).length;
  const rows = [
    ['Máy chủ', `${esc((m.platform || '').toUpperCase())} · ${(m.tiers || []).map(t => esc(t.charAt(0) + t.slice(1).toLowerCase())).join(', ')}`],
    ['Bản cập nhật', `${esc(m.patchLabel || m.patch || '?')}${m.patchLabel && m.patch ? ` <span class="muted">(mã Riot ${esc(m.patch)})</span>` : ''}`],
    ['Dữ liệu tướng', m.staticSet && m.staticSet !== m.set ? `Mùa ${esc(m.staticSet)} <span class="muted">(khác mùa của trận đấu)</span>` : `Mùa ${esc(m.set ?? '?')}`],
    ['Cập nhật lúc', m.updatedAt ? new Date(m.updatedAt).toLocaleString('vi-VN') : '–'],
    ['Ai lên, ai xuống', m.hasMovers ? '<span class="pill good">Bật</span>' : '<span class="pill">Chưa đủ dữ liệu bản trước</span>'],
    ['So sánh máy chủ', m.hasRegions ? `<span class="pill good">Bật</span> <span class="muted">với ${esc((m.comparePlatform || '').toUpperCase())}</span>` : m.comparePlatform ? '<span class="pill">Chưa đủ trận</span>' : '<span class="pill">Tắt</span>'],
    ['Đội hình ghim / ẩn', `${(S.site.pinned || []).length} / ${(S.site.hidden || []).length}`],
    ['Bài viết từ trang này', `${pub} đã đăng · ${S.posts.length - pub} bản nháp`],
  ];
  const go = t => { if (!allowed(t)) return; S.tab = t; S.edit = null; render(); window.scrollTo(0, 0); };
  const quick = [['bai-viet', 'Viết bài mới', 'Có chèn đội hình', 'doc'], ['thong-bao', 'Gửi thông báo', 'Thanh ghim, chuông, cửa sổ lớn', 'bell'], ['doi-hinh', 'Ghim đội hình', 'Lên mục Đề cử trang chủ', 'grid'], ['huong-dan', 'Viết hướng dẫn', 'Cho từng đội hình', 'doc'], ['thong-ke', 'Xem lượt truy cập', 'Hôm nay, 7 ngày', 'chart'], ['tu-dong', 'Dán key Riot', 'Tự cập nhật mỗi 6 giờ', 'chart']].filter(([k]) => allowed(k));
  el.innerHTML = `<div class="alert ${health[0]}"><span class="status ${health[0]}">${health[1]}</span><span>${esc(health[2])}</span></div>
    <div class="ov-kpis">
      <div class="ov-kpi"><span>Trận đã tính</span><b>${nf(m.matches)}</b><small>${nf(m.boards)} đội · bản ${esc(m.patchLabel || m.patch || '–')}</small></div>
      <div class="ov-kpi"><span>Cập nhật số liệu</span><b>${m.updatedAt ? new Date(m.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '–'}</b><small>${ago(m.updatedAt)}</small></div>
      <div class="ov-kpi" id="ov-key"><span>Key Riot</span><b>…</b><small>&nbsp;</small></div>
      <div class="ov-kpi"><span>Đội hình</span><b>${nf(S.dataComps.length)}</b><small>${(S.site.pinned || []).length} ghim · ${(S.site.hidden || []).length} ẩn${Object.keys(S.custom || {}).length ? ` · ${Object.keys(S.custom).length} tự soạn` : ''}</small></div>
    </div>
    <div class="ov-row">
      <section class="card ov-chart"><div class="card-h"><h2>Trận mới mỗi lần lấy</h2><span class="ov-legend"><i class="vn"></i>Việt Nam <i class="kr"></i>Hàn</span></div><div class="card-b" id="ov-chart"><div class="muted">Đang tải…</div></div></section>
      <section class="card"><div class="card-h"><h2>Tự động cập nhật</h2>${allowed('tu-dong') ? '<button class="btn link" data-go="tu-dong">Mở ›</button>' : ''}</div><div class="card-b" id="ov-auto"><div class="muted">Đang tải…</div></div></section>
    </div>
    <div class="ov-row">
      <section class="card"><div class="card-h"><h2>Hoạt động gần đây</h2>${allowed('nhat-ky') ? '<button class="btn link" data-go="nhat-ky">Xem hết ›</button>' : ''}</div><div id="ov-log"><div class="card-b muted">${allowed('nhat-ky') ? 'Đang tải…' : 'Chỉ chủ web xem được nhật ký.'}</div></div></section>
      <section class="card"><div class="card-h"><h2>Việc nhanh</h2><span class="muted">Hoặc bấm Ctrl K</span></div><div class="card-b ov-quick">${quick.map(([k, t, d, i]) => `<button data-go="${k}">${ico(i)}<b>${t}</b><small>${d}</small></button>`).join('')}<a href="/" target="_blank" rel="noopener">${ico('ext')}<b>Xem web</b><small>Mở tab mới</small></a></div></section>
    </div>
    <details class="card ov-more"><summary class="card-h"><h2>Chi tiết số liệu</h2><span class="muted">Bấm để mở</span></summary>
      <table class="kv">${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table></details>`;
  $$('[data-go]', el).forEach(b => b.onclick = () => go(b.dataset.go));
  if (allowed('tu-dong')) api('auto').then(st => {
    const left = st.keyExpiresAt ? st.keyExpiresAt - Date.now() : 0;
    const k = $('#ov-key'); if (k) { k.classList.toggle('bad', !st.keyFresh); k.innerHTML = `<span>Key Riot</span><b>${!st.hasKey ? 'Chưa có' : st.keyFresh ? `${Math.floor(left / 3600e3)}g ${Math.floor(left % 3600e3 / 60000)}p` : 'Hết hạn'}</b><small>${st.keyFresh ? `còn lại · hết lúc ${new Date(st.keyExpiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : 'Dán key mới để web tự cập nhật'}</small>`; }
    const next = (() => { const d = new Date(); d.setUTCMinutes(0, 0, 0); do d.setUTCHours(d.getUTCHours() + 1); while (d.getUTCHours() % 6); return d; })();
    const a = $('#ov-auto'); if (a) a.innerHTML = `<div class="ov-keybar ${st.keyFresh ? '' : 'bad'}"><i style="width:${st.keyFresh ? Math.max(3, Math.round(left / 864e5 * 100)) : 0}%"></i></div>
      <table class="kv ov-kv"><tr><th>Lần chạy tới</th><td>${st.keyFresh ? next.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : `<span class="txt-bad">${st.hasKey ? 'Tạm dừng vì key hết hạn' : 'Chưa có key Riot'}</span>`}</td></tr>
      <tr><th>Lịch</th><td>Mỗi 6 giờ: 1h · 7h · 13h · 19h</td></tr>
      <tr><th>Lần báo build</th><td>${st.last ? `${esc(st.last.msg)} <span class="muted">(${ago(st.last.at)})</span>` : '–'}</td></tr>
      <tr><th>Lần lấy trận</th><td>${st.crawl ? `${ago(st.crawl.at)} · VN +${nf(st.crawl.servers?.vn2?.saved || 0)}${st.crawl.servers?.kr ? ` · Hàn +${nf(st.crawl.servers.kr.saved)}` : ''}${st.crawl.servers?.vn2?.left ? ` · còn ${nf(st.crawl.servers.vn2.left)} trận chờ` : ''}` : 'Chưa có'}</td></tr></table>
      <button class="btn primary" id="ov-run" ${st.hasHook ? '' : 'disabled'}>Cập nhật số liệu ngay</button>`;
    $('#ov-run')?.addEventListener('click', e => { if (!confirm('Báo Cloudflare lấy trận và build lại ngay (mất khoảng 15–20 phút, tốn phút build)?')) return; busy(e.currentTarget, async () => { try { const r = await api('auto/run', { method: 'POST' }); toast(r.run.msg, !r.ok); } catch (err) { toast(err.message, true); } }); });
    const log = st.crawlLog || [], c = $('#ov-chart');
    if (!c) return;
    if (!log.length) { c.innerHTML = '<div class="muted">Chưa có lần lấy trận nào trên Cloudflare. Biểu đồ hiện sau lần chạy tự động đầu tiên.</div>'; return; }
    const max = Math.max(1, ...log.map(x => (x.s.vn2 || 0) + (x.s.kr || 0)));
    c.innerHTML = `<div class="ov-bars">${log.map(x => { const vn = x.s.vn2 || 0, kr = x.s.kr || 0, d = new Date(x.at); return `<div class="ov-bar" title="${d.toLocaleString('vi-VN')}: VN +${vn}, Hàn +${kr}${x.ok ? '' : ' (lỗi)'}"><small>${vn + kr}</small><span><i class="kr" style="height:${kr / max * 100}%"></i><i class="vn${x.ok ? '' : ' err'}" style="height:${vn / max * 100}%"></i></span><em>${d.getDate()}/${d.getMonth() + 1}<br>${d.getHours()}h</em></div>`; }).join('')}</div>`;
    c.scrollLeft = c.scrollWidth; // điện thoại: mở ra thấy lần lấy trận mới nhất
  }).catch(() => { $('#ov-auto') && ($('#ov-auto').innerHTML = '<div class="muted">Không tải được.</div>'); });
  else { $('#ov-key').innerHTML = '<span>Key Riot</span><b>–</b><small>Cần quyền cài đặt web</small>'; $('#ov-chart').innerHTML = '<div class="muted">Cần quyền cài đặt web.</div>'; $('#ov-auto').innerHTML = '<div class="muted">Cần quyền cài đặt web.</div>'; }
  if (allowed('nhat-ky')) api('audit').then(({ audit }) => {
    const box = $('#ov-log'); if (!box) return;
    box.innerHTML = audit.length ? audit.slice(0, 7).map(a => `<div class="ov-log"><i class="${/lỗi|xoá|khoá/i.test(a.a) ? 'bad' : /key|cập nhật/i.test(a.a) ? 'gold' : /đăng|tạo|lưu/i.test(a.a) ? 'good' : ''}"></i><span><b>${esc(a.u)}</b> ${esc(a.a)}${a.d ? ` <small>${esc(String(a.d).slice(0, 80))}</small>` : ''}</span><em>${ago(Date.parse(a.t))}</em></div>`).join('') : '<div class="card-b muted">Chưa có thao tác nào.</div>';
  }).catch(() => {});
}

// ---------- thông báo: thanh ghim / chuông / hộp nổi
const N_KIND = { bar: ['Thanh ghim', 'Dải ngang đầu trang'], bell: ['Chuông', 'Vào danh sách thông báo'], popup: ['Cửa sổ lớn', 'Hiện to giữa màn hình khi mở web'] };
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
const NT_BRAND = new Set(["zalo", "facebook", "tiktok", "youtube", "discord"]);
const DC_INVITE = /^https:\/\/(www\.)?(discord\.gg\/[\w-]{2,40}|discord\.com\/invite\/[\w-]{2,40})\/?$/;
// Nội dung cửa sổ lớn (giống web): dòng "- " thành danh sách, /lenh và #kenh thành nhãn
function ntBody(text) {
  const chip = h => h.replace(/(^|[\s(])(\/[a-z]{3,15})(?=[\s,.;:)]|$)/g, '$1<code class="cmd">$2</code>').replace(/(^|[\s(])(#[a-z][a-z0-9-]{2,40})(?=[\s,.;:)]|$)/g, '$1<code class="ch">$2</code>');
  const out = []; let list = [];
  const flush = () => { if (list.length) out.push(`<ul>${list.map(x => `<li>${chip(x)}</li>`).join('')}</ul>`); list = []; };
  for (const line of esc(text || '').split('\n')) { const m = line.match(/^\s*[-•]\s+(.+)/); if (m) list.push(m[1]); else { flush(); if (line.trim()) out.push(`<p>${chip(line)}</p>`); } }
  flush(); return out.join('');
}
const N_ICONS = { '': 'Không', zalo: 'Zalo', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', discord: 'Discord', news: 'Bài viết', gift: 'Quà', trophy: 'Giải đấu', tool: 'Bảo trì' };
// Mẫu có sẵn: bấm một cái là điền sẵn, sửa lại chữ và link cho đúng rồi đăng
const N_TPL = (so = {}) => [
  ['Nhóm Zalo', { tone: 'blue', icon: 'zalo', freq: 'visit', title: 'Vào nhóm Zalo MetaCoVN', text: 'Nhóm Zalo để hỏi đội hình, khoe top 1 và nhận thông báo khi có bản cập nhật mới. Bấm vào là tham gia, miễn phí.', btn: 'Vào nhóm Zalo', href: so.zalo || 'https://zalo.me/g/ma-nhom-cua-ban' }],
  ['Server Discord', { tone: 'discord', icon: 'discord', freq: 'day', title: 'Vào server Discord MetaCoVN', text: 'Nơi người chơi DTCL VN2 hỏi đáp và cập nhật meta, miễn phí:\n- Gõ /doihinh, /tuong, /trangbi là bot trả số liệu kèm ảnh\n- Báo bản mới, bài mới ở kênh #tin-moi-metacovn\n- Hỏi đội hình, khoe top 1 cùng người chơi VN2', btn: 'Vào Discord ngay', href: DC_INVITE.test(so.discord || '') ? so.discord : '' }],
  ['Fanpage Facebook', { tone: 'blue', icon: 'facebook', freq: 'day', title: 'Theo dõi fanpage MetaCoVN', text: 'Tier list mới, mẹo leo rank và video đội hình được đăng lên fanpage mỗi tuần. Bấm theo dõi để không bỏ lỡ.', btn: 'Theo dõi fanpage', href: so.facebook || 'https://facebook.com/ten-fanpage' }],
  ['Kênh TikTok', { tone: 'red', icon: 'tiktok', freq: 'day', title: 'Xem mẹo DTCL 1 phút trên TikTok', text: 'Mỗi ngày một video ngắn: đội hình đang mạnh, cách roll, lên đồ cho chủ lực.', btn: 'Mở kênh TikTok', href: so.tiktok || 'https://tiktok.com/@ten-kenh' }],
  ['Bài viết mới', { tone: 'gold', icon: 'news', freq: 'once', title: 'Bài mới: 5 đội hình leo rank dễ nhất', text: 'Tổng hợp những đội hình dễ chơi, ít tranh tướng và đang có tỉ lệ top 4 cao trên máy chủ VN2.', btn: 'Đọc ngay', href: '/doi-hinh-leo-rank-19-1c/' }],
  ['Sự kiện, quà tặng', { tone: 'green', icon: 'gift', freq: 'visit', title: 'Minigame tuần này: đoán đội hình top 1', text: 'Bình luận đội hình bạn nghĩ sẽ mạnh nhất tuần này. Người đoán đúng sớm nhất nhận quà từ MetaCoVN.', btn: 'Xem thể lệ', href: 'https://facebook.com/ten-fanpage' }],
  ['Giải đấu', { tone: 'gold', icon: 'trophy', freq: 'visit', title: 'Giải DTCL cộng đồng MetaCoVN', text: 'Đăng ký theo nhóm 8 người, đánh vào tối thứ Bảy. Còn ít suất, đăng ký sớm để giữ chỗ.', btn: 'Đăng ký tham gia', href: 'https://forms.gle/ma-form' }],
  ['Ủng hộ từ thiện', { tone: 'gold', icon: 'zalo', freq: 'day', title: 'Vào nhóm Zalo, cùng làm việc tốt', text: 'Bạn bấm vào nhóm, MetaCoVN góp thêm một phần ủng hộ. Cảm ơn bạn!', btn: 'Vào nhóm Zalo', href: so.zalo || 'https://zalo.me/g/ma-nhom-cua-ban', pledge: true }],
  ['Bảo trì web', { tone: 'red', icon: 'tool', freq: 'day', title: 'Web đang cập nhật số liệu', text: 'Từ 23:00 đến 23:30 tối nay, số liệu có thể hiện chưa đủ trong lúc web lấy trận mới. Bạn vẫn xem đội hình bình thường.', btn: '', href: '' }],
];
const N_PL_SRC = { auto: ['Tự đếm lượt bấm nút', 'Mỗi người bấm nút chính tính 1 lần, máy admin không tính'], manual: ['Nhập tay số thật', 'Bạn tự xem số người theo dõi / vào nhóm rồi nhập vào'] };
const lastDay = () => { const d = new Date(); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0); return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`; };
const vnd = x => `${Math.round(x || 0).toLocaleString('vi-VN')}đ`;
const plLine = (n, counts) => { const p = n.pledge; if (!p) return ''; const c = p.source === 'manual' ? p.manual : counts?.[n.id]; const k = Math.min(c || 0, p.goal);
  return `<span class="nt-mini pl">♥ ${c == null ? '…' : c.toLocaleString('vi-VN')}/${p.goal.toLocaleString('vi-VN')} ${p.source === 'manual' ? esc(p.unit) : 'lượt bấm'} · <em>${vnd(k * p.per)}</em> · chuyển ${p.pay.split('-').reverse().join('/')}${p.imgs?.length ? ` · ${p.imgs.length} ảnh chứng từ` : ''}</span>`; };
const N_FREQ = { once: ['Một lần', 'Mỗi máy chỉ thấy một lần'], day: ['Mỗi ngày', 'Mỗi ngày hiện lại một lần'], visit: ['Mỗi lần mở web', 'Tới khi người xem tick “Không hiện lại”'] };
const N_TONE = { gold: ['Vàng', '#f0b23e'], blue: ['Xanh', '#6cc7ff'], green: ['Lục', '#5ee39a'], red: ['Đỏ', '#C1272C'], discord: ['Tím Discord', '#5865F2'] };
const N_PAGES = { home: 'Trang chủ', comps: 'Đội hình', units: 'Tướng', items: 'Trang bị', augments: 'Lõi', traits: 'Tộc hệ', posts: 'Bài viết', tools: 'Công cụ' };
const nState = n => { const now = Date.now(); if (n.status === 'draft') return ['Nháp', '']; if (n.status === 'off') return ['Đã gỡ', '']; if (n.start && n.start > now) return ['Hẹn giờ', 'blue']; if (n.end != null && n.end <= now) return ['Hết hạn', '']; return [n.kind === 'bar' ? 'Đang ghim' : 'Đang hiện', 'good']; };
const dtLocal = ts => { if (!ts) return ''; const d = new Date(ts - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const dtShow = ts => ts ? new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
// ---- Thống kê cửa sổ thông báo: người xem bấm gì
const NT_EVS = [['go', 'Bấm nút chính', 'var(--c)'], ['later', '“Để sau” / “Đã hiểu”', '#8f8778'], ['x', 'Bấm ✕', '#5f5a52'], ['out', 'Bấm ra ngoài / Esc', '#3e3a34']];
const ntPct = (a, b) => b ? Math.round(a * 100 / b) : 0;
const ntMini = s => s?.show ? `<span class="nt-mini">Hiện ${s.show.toLocaleString('vi-VN')} lần · <em>${ntPct(s.go || 0, s.show)}%</em> bấm nút chính</span>` : '<span class="nt-mini">Chưa có ai xem</span>';
function ntStatsCard(pops, ev) {
  if (!pops.length) return '';
  const body = pops.map(n => {
    const s = ev[n.id] || {}, show = s.show || 0, c = N_TONE[n.tone]?.[1] || '#f0b23e';
    const closed = NT_EVS.reduce((a, [k]) => a + (s[k] || 0), 0), other = Math.max(0, show - closed);
    return `<div class="nts" style="--c:${c}">
      <div class="nts-h"><b>${esc(n.title || n.text)}</b><span>${show ? `${show.toLocaleString('vi-VN')} lần hiện · ${(s.people || 0).toLocaleString('vi-VN')} người` : 'Chưa có ai xem'}</span></div>
      ${show ? `<div class="nts-bar">${NT_EVS.map(([k, , col]) => s[k] ? `<i style="width:${s[k] * 100 / show}%;background:${col}" title="${s[k]}"></i>` : '').join('')}</div>
      <div class="nts-grid">${NT_EVS.map(([k, t, col]) => `<div><i style="background:${col}"></i><span>${t}</span><b>${(s[k] || 0).toLocaleString('vi-VN')}</b><em>${ntPct(s[k] || 0, show)}%</em></div>`).join('')}
        ${n.freq === 'once' ? '' : `<div><i class="never"></i><span>Tick “Không hiện lại”</span><b>${(s.never || 0).toLocaleString('vi-VN')}</b><em>${ntPct(s.never || 0, show)}%</em></div>`}
        ${other ? `<div><i class="other"></i><span>Rời trang, chưa bấm gì</span><b>${other.toLocaleString('vi-VN')}</b><em>${ntPct(other, show)}%</em></div>` : ''}</div>` : ''}
    </div>`;
  }).join('');
  return `<section class="card"><div class="card-h"><h2>Người xem bấm gì</h2><span class="muted">Cửa sổ lớn · máy admin không tính</span></div><div class="card-b nts-wrap">${body}</div></section>`;
}
async function notice(el) {
  el.innerHTML = '<div class="card"><div class="card-b muted">Đang tải…</div></div>';
  let st;
  try { st = await api('notices'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  try { st.ev = (await api('stats/notices')).stats || {}; } catch { st.ev = {}; }
  const draw = () => {
    const ed = { title: '', img: '', freq: 'once', ...(S.nEdit || { kind: 'bar', tone: 'gold', text: '', btn: '', href: '', start: null, end: null, pages: [], closable: true }) };
    let plImgs = [...(ed.pledge?.imgs || [])];
    const pl = { per: 1000, goal: 1000, cause: 'Mặt trận Tổ quốc Việt Nam', pay: lastDay(), source: 'auto', unit: '', manual: 0, proof: '', ...(ed.pledge || {}) };
    const legacy = S.site.announcement;
    el.innerHTML = `<div class="nt-grid">
      <form class="card" id="f-nt">
        <div class="card-h"><h2>${ed.id ? 'Sửa thông báo' : 'Soạn thông báo'}</h2>${ed.id ? '<button type="button" class="btn link" id="nt-new">+ Thông báo mới</button>' : ''}</div>
        <div class="card-b form">
          <div class="field"><span>Kiểu hiển thị</span><div class="nt-kinds">${Object.entries(N_KIND).map(([k, [t, d]]) => `<label class="nt-kind"><input type="radio" name="kind" value="${k}" ${ed.kind === k ? 'checked' : ''}><b>${t}</b><small>${d}</small></label>`).join('')}</div></div>
          <div class="field"><span>Màu</span><div class="nt-tones">${Object.entries(N_TONE).map(([k, [t, c]]) => `<label class="nt-tone"><input type="radio" name="tone" value="${k}" ${ed.tone === k ? 'checked' : ''}><i style="background:${c}"></i>${t}</label>`).join('')}</div></div>
          <div class="nt-big" id="nt-big" ${ed.kind === 'popup' ? '' : 'hidden'}>
            <div class="field"><span>Mẫu có sẵn (bấm để điền nhanh, rồi sửa chữ và link)</span><div class="nt-tpls">${N_TPL().map(([t, v], i) => `<button type="button" class="nt-tpl" data-tpl="${i}" style="--c:${N_TONE[v.tone][1]}"><i>${NT_ICON[v.icon]}</i>${t}</button>`).join('')}</div></div>
            <label class="field"><span>Tiêu đề lớn</span><input class="input" name="title" maxlength="90" value="${esc(ed.title)}" placeholder="Ví dụ: Bản 19.2 đã ra mắt!"></label>
            <div class="field"><span>Ảnh bìa (không bắt buộc)</span><div class="nt-img"><div class="nt-img-pv" id="nt-img-pv">${ed.img ? `<img src="${esc(ed.img)}" alt="">` : '<em>Chưa có ảnh</em>'}</div>
              <div class="cover-acts"><label class="btn" id="nt-img-pick">Chọn ảnh<input type="file" id="nt-img-file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn link danger" id="nt-img-clear" ${ed.img ? '' : 'hidden'}>Bỏ ảnh</button></div>
              <small>Ảnh ngang tỉ lệ 2:1 đẹp nhất, web tự cắt cho vừa. Có ảnh bìa thì ảnh hiện thay cho biểu tượng.</small></div><input type="hidden" name="img" value="${esc(ed.img)}"></div>
            <div class="field"><span>Biểu tượng (hiện khi không có ảnh bìa)</span><div class="nt-icons">${Object.entries(N_ICONS).map(([k, t]) => `<label class="nt-ic" title="${t}"><input type="radio" name="icon" value="${k}" ${(ed.icon || '') === k ? 'checked' : ''}>${k ? NT_ICON[k] : '<b>—</b>'}<small>${t}</small></label>`).join('')}</div></div>
            <div class="field"><span>Hiện lại khi nào</span><div class="nt-kinds">${Object.entries(N_FREQ).map(([k, [t, d]]) => `<label class="nt-kind"><input type="radio" name="freq" value="${k}" ${ed.freq === k ? 'checked' : ''}><b>${t}</b><small>${d}</small></label>`).join('')}</div></div>
            <div class="nt-plf">
              <div class="nt-auto"><span><b>♥ Ủng hộ từ thiện theo lượt</b><small>Mỗi lượt bấm / người theo dõi = một số tiền bạn tự ủng hộ. Người xem thấy tiến độ ngay trong cửa sổ.</small></span><label class="switch"><input type="checkbox" name="plOn" ${ed.pledge ? 'checked' : ''}><i></i></label></div>
              <div id="nt-pl-f" ${ed.pledge ? '' : 'hidden'}>
                <div class="row2"><label class="field"><span>Mỗi lượt ủng hộ (đồng)</span><input class="input" type="number" inputmode="numeric" name="plPer" min="100" step="100" value="${pl.per}"></label>
                  <label class="field"><span>Mục tiêu (số lượt)</span><input class="input" type="number" inputmode="numeric" name="plGoal" min="1" value="${pl.goal}"><small id="nt-pl-sum"></small></label></div>
                <label class="field"><span>Ủng hộ cho</span><input class="input" name="plCause" maxlength="120" value="${esc(pl.cause)}"></label>
                <div class="row2"><label class="field"><span>Ngày chuyển tiền</span><input class="input" type="date" name="plPay" value="${esc(pl.pay)}"><small>Mặc định: ngày cuối tháng này</small></label>
                  <label class="field"><span>Link bài đăng chứng từ (không bắt buộc)</span><input class="input" name="plProof" maxlength="300" value="${esc(pl.proof)}" placeholder="https://facebook.com/… bài đăng sao kê"><small>Ví dụ bài đăng trên fanpage. Có thể bỏ trống.</small></label></div>
                <div class="field"><span>Ảnh chứng từ chuyển khoản</span>
                  <div class="nt-plimgs" id="nt-plimgs"></div>
                  <div class="cover-acts"><label class="btn" id="nt-plimg-pick">+ Thêm ảnh chứng từ<input type="file" id="nt-plimg-file" accept="image/png,image/jpeg,image/webp" multiple hidden></label></div>
                  <small>Chụp màn hình giao dịch trong app ngân hàng rồi tải lên, chọn được nhiều ảnh một lúc (tối đa 12). Nhớ che số tài khoản, số dư của bạn trước khi tải. Có ảnh thì người xem thấy nút “Xem chứng từ chuyển khoản”.</small></div>
                <div class="field"><span>Đếm theo</span><div class="nt-kinds two">${Object.entries(N_PL_SRC).map(([k, [t, d]]) => `<label class="nt-kind"><input type="radio" name="plSrc" value="${k}" ${pl.source === k ? 'checked' : ''}><b>${t}</b><small>${d}</small></label>`).join('')}</div></div>
                <div class="row2" id="nt-pl-man" ${pl.source === 'manual' ? '' : 'hidden'}><label class="field"><span>Đếm cái gì</span><input class="input" name="plUnit" maxlength="40" value="${esc(pl.unit)}" placeholder="người vào nhóm Zalo"></label>
                  <label class="field"><span>Số hiện tại</span><input class="input" type="number" inputmode="numeric" name="plMan" min="0" value="${pl.manual || 0}"><small>Sửa số này mỗi khi bạn xem lại Zalo / Facebook</small></label></div>
                <p class="nt-pl-note" id="nt-pl-note"></p>
              </div>
            </div>
          </div>
          <label class="field"><span>Nội dung</span><textarea class="textarea" name="text" maxlength="${ed.kind === 'popup' ? 600 : 300}" rows="${ed.kind === 'popup' ? 4 : 3}" placeholder="Ví dụ: Bản 19.2 đã ra! Số liệu đang được làm mới…">${esc(ed.text)}</textarea><small id="nt-cnt"></small></label>
          <div class="row2"><label class="field"><span>Chữ trên nút (không bắt buộc)</span><input class="input" name="btn" maxlength="40" value="${esc(ed.btn)}" placeholder="Xem chi tiết"></label>
            <label class="field"><span>Dẫn tới</span><input class="input" name="href" maxlength="300" value="${esc(ed.href)}" placeholder="/bai-viet-moi/ hoặc https://…"></label></div>
          <div class="row2"><label class="field"><span>Bắt đầu</span><input class="input" type="datetime-local" name="start" value="${dtLocal(ed.start)}"><small>Để trống = hiện ngay</small></label>
            <div class="field"><span>Khi nào gỡ</span><div class="seg" id="nt-endmode"><button type="button" data-m="never" class="${ed.end == null ? 'on' : ''}">Không tự gỡ</button><button type="button" data-m="at" class="${ed.end != null ? 'on' : ''}">Hẹn ngày gỡ</button></div>
              <input class="input" type="datetime-local" name="end" value="${dtLocal(ed.end)}" ${ed.end == null ? 'hidden' : ''} style="margin-top:6px"><small id="nt-endhint">${ed.end == null ? 'Hiện mãi tới khi bạn bấm Gỡ ở mục Danh sách' : ''}</small></div></div>
          <div class="field"><span>Hiện ở trang</span><div class="nt-pages"><label class="check"><input type="checkbox" name="allp" ${ed.pages.length ? '' : 'checked'}> Mọi trang</label>${Object.entries(N_PAGES).map(([k, t]) => `<label class="check"><input type="checkbox" name="pg" value="${k}" ${ed.pages.includes(k) ? 'checked' : ''} ${ed.pages.length ? '' : 'disabled'}> ${t}</label>`).join('')}</div></div>
          <label class="check" id="nt-closable" ${ed.kind === 'popup' ? 'hidden' : ''}><input type="checkbox" name="closable" ${ed.closable ? 'checked' : ''}> Cho người xem bấm ✕ để ẩn</label>
          <div class="field"><span>Xem trước</span><div id="nt-pv"></div></div>
        </div>
        <div class="card-f"><button type="button" class="btn" id="nt-draft">Lưu nháp</button><button class="btn primary" id="nt-pub">${ed.id && ed.status === 'live' ? 'Lưu thay đổi' : 'Đăng'}</button></div>
      </form>
      <div class="stack">
        <section class="card"><div class="card-h"><h2>Danh sách</h2><span class="muted">${st.notices.length} thông báo</span></div>
          ${legacy ? `<div class="nt-row"><i class="nt-dot" style="background:#f0b23e"></i><div class="nt-main"><b>${esc(legacy)}</b><small>Dải thông báo kiểu cũ</small></div><div class="nt-acts"><span class="pill good">Đang ghim</span><button class="btn link" id="nt-legacy">Gỡ</button></div></div>` : ''}
          ${st.notices.length ? st.notices.map(n => { const [lab, cls] = nState(n); return `<div class="nt-row${S.nEdit?.id === n.id ? ' on' : ''}"><i class="nt-dot" style="background:${N_TONE[n.tone]?.[1] || '#f0b23e'}"></i>
            <div class="nt-main"><b>${esc(n.kind === 'popup' && n.title ? n.title : n.text)}</b>${n.kind === 'popup' ? ntMini(st.ev[n.id]) + plLine(n, st.counts) : ''}<small>${N_KIND[n.kind]?.[0] || ''} · ${n.end == null ? 'không tự gỡ' : `gỡ lúc ${dtShow(n.end)}`}${n.start ? ` · từ ${dtShow(n.start)}` : ''}${n.pages?.length ? ` · ${n.pages.map(x => N_PAGES[x]).join(', ')}` : ''}</small></div>
            <div class="nt-acts"><span class="pill ${cls}">${lab}</span><span><button class="btn link" data-ed="${n.id}">Sửa</button>${n.status === 'live' ? `<button class="btn link danger" data-off="${n.id}">${lab === 'Hẹn giờ' ? 'Huỷ hẹn' : 'Gỡ'}</button>` : `<button class="btn link" data-on="${n.id}">Đăng lại</button>`}<button class="btn link danger" data-del="${n.id}" title="Xoá hẳn">Xoá</button></span></div></div>`; }).join('') : (legacy ? '' : '<div class="empty">Chưa có thông báo nào.</div>')}
        </section>
        ${ntStatsCard(st.notices.filter(n => n.kind === 'popup'), st.ev)}
        <section class="card"><div class="card-h"><h2>Thông báo tự động</h2><span class="muted">Hiện trong chuông</span></div><div class="card-b">
          ${[['data', 'Báo khi số liệu vừa cập nhật', 'Sau mỗi lần web lấy trận mới'], ['posts', 'Báo khi có bài viết mới', 'Bài hướng dẫn tộc hệ không tính']].map(([k, t, d]) => `<div class="nt-auto"><span><b>${t}</b><small>${d}</small></span><label class="switch"><input type="checkbox" data-auto="${k}" ${st.auto[k] ? 'checked' : ''}><i></i></label></div>`).join('')}
        </div></section>
      </div></div>`;
    const f = $('#f-nt');
    let endMode = ed.end == null ? 'never' : 'at';
    const read = status => ({
      id: ed.id, status, kind: f.kind.value, tone: f.tone.value, text: f.text.value.trim(), btn: f.btn.value.trim(), href: f.href.value.trim(),
      start: f.start.value ? new Date(f.start.value).toISOString() : null, end: endMode === 'at' && f.end.value ? new Date(f.end.value).toISOString() : null,
      pages: f.allp.checked ? [] : $$('input[name=pg]:checked', f).map(x => x.value), closable: f.kind.value === 'popup' ? true : f.closable.checked,
      title: f.title.value.trim(), img: f.img.value, freq: f.freq.value || 'once', icon: f.icon.value || '',
      pledge: f.kind.value === 'popup' && f.plOn.checked ? { on: true, per: +f.plPer.value, goal: +f.plGoal.value, cause: f.plCause.value.trim(), pay: f.plPay.value, source: f.plSrc.value || 'auto', unit: f.plUnit.value.trim(), manual: +f.plMan.value || 0, proof: f.plProof.value.trim(), imgs: plImgs } : null,
    });
    // tiến độ hiện tại để xem trước: số thật nếu đang sửa thông báo đã có
    const plNow = v => v.pledge.source === 'manual' ? v.pledge.manual : (ed.pledge?.source === 'auto' ? st.counts?.[ed.id] || 0 : 0);
    const plBox = v => { const p = v.pledge; if (!p) return ''; const c = plNow(v), g = Math.max(1, p.goal || 1), k = Math.min(c, g), auto = p.source !== 'manual';
      return `<div class="pl"><div class="pl-h">♡ ${auto ? 'Mỗi lượt bấm' : `Mỗi ${esc(p.unit || '…')}`} = <b>${vnd(p.per)}</b> MetaCoVN ủng hộ ${esc(p.cause || '…')}</div><div class="pl-bar"><i style="width:${Math.min(100, c * 100 / g)}%"></i></div><div class="pl-n"><span><b>${c.toLocaleString('vi-VN')}</b>/${g.toLocaleString('vi-VN')} ${auto ? 'lượt bấm' : esc(p.unit)}</span><b>${vnd(k * p.per)}</b></div><div class="pl-f"><span>Chuyển ngày ${(p.pay || '').split('-').reverse().join('/')}${auto ? ' · mỗi người 1 lần' : ''}</span>${p.imgs?.length || p.proof ? `<u>Xem chứng từ${p.imgs?.length ? ` (${p.imgs.length} ảnh)` : ''}</u>` : ''}</div></div>`; };
    const plForm = v => {
      $('#nt-pl-f').hidden = !f.plOn.checked;
      const src = f.plSrc.value || 'auto'; $('#nt-pl-man').hidden = src !== 'manual';
      $('#nt-pl-sum').textContent = +f.plPer.value > 0 && +f.plGoal.value > 0 ? `Đạt mục tiêu = ${vnd(+f.plPer.value * +f.plGoal.value)}` : '';
      $('#nt-pl-note').innerHTML = src === 'auto'
        ? `Web chỉ biết ai <b>bấm nút “${esc(v.btn || 'nút chính')}”</b> trên web, không biết họ có theo dõi / vào nhóm thật không, nên người xem sẽ thấy chữ <b>“lượt bấm”</b>. ${v.btn && v.href ? '' : '<b class="bad">Cần điền “Chữ trên nút” và “Dẫn tới” ở dưới.</b> '}${ed.pledge?.since ? `Đang đếm từ ${dtShow(ed.pledge.since)}.` : 'Chỉ đếm lượt bấm từ lúc bạn đăng.'}`
        : 'Người xem thấy đúng số bạn nhập kèm ngày cập nhật. Nhớ sửa số thường xuyên cho khớp thực tế.';
    };
    const pv = () => {
      const v = read('live'), c = N_TONE[v.tone][1];
      const big = v.kind === 'popup';
      $('#nt-big').hidden = !big; $('#nt-closable').hidden = big; f.text.maxLength = big ? 600 : 300;
      $('#nt-cnt').textContent = `${v.text.length}/${big ? 600 : 300}`;
      plForm(v);
      const dc = big && v.icon === 'discord' && !v.pledge;
      const dcWarn = dc && !DC_INVITE.test(v.href) ? '<p class="nt-pv-warn">Chưa có link mời Discord thật ở ô "Dẫn tới", nên chưa đăng được. Lấy link: Discord › server › Mời mọi người › Sao chép link (nên chọn Không bao giờ hết hạn), hoặc dán vào ô Discord ở Chân trang &amp; mùa để mẫu tự điền.</p>' : '';
      $('#nt-pv').innerHTML = big ? `<div class="nt-pv-stage"><div class="nt-pv-big${dc ? ' dc' : ''}" style="--c:${c}"><em class="x">✕</em>${v.img ? `<img src="${esc(v.img)}" alt="">` : dc ? `<div class="hero dc"><span class="l">${NT_ICON.discord}</span><i>+</i><span class="r"><img src="/assets/brand/icon-192.png" alt=""></span></div>` : NT_ICON[v.icon] ? `<div class="hero${NT_BRAND.has(v.icon) ? ' brand' : ''}"><span>${NT_ICON[v.icon]}</span></div>` : ''}<div class="b"><span class="tag">${dc ? 'Cộng đồng Discord' : 'Thông báo'}</span><b>${esc(v.title || 'Thông báo từ MetaCoVN')}</b><div class="txt">${ntBody(v.text || 'Nội dung thông báo')}</div>${dcWarn}${plBox(v)}<div class="acts">${v.btn && v.href ? `<a>${esc(v.btn)}</a>` : ''}<span>${v.btn && v.href ? 'Để sau' : 'Đã hiểu'}</span></div>${v.freq === 'once' ? '' : '<small>☐ Không hiện lại thông báo này</small>'}</div></div></div>`
        : `<div class="nt-pv ${v.kind}" style="--c:${c}"><i>!</i><span>${esc(v.text || 'Nội dung thông báo')}</span>${v.btn && v.href ? `<a>${esc(v.btn)} →</a>` : ''}${v.closable ? '<em>✕</em>' : ''}</div>`;
    };
    const plImgDraw = () => {
      $('#nt-plimgs').innerHTML = plImgs.length ? plImgs.map((u, i) => `<figure><img src="${esc(u)}" alt="Chứng từ ${i + 1}"><button type="button" data-plx="${i}" aria-label="Bỏ ảnh ${i + 1}">✕</button><figcaption>${i + 1}</figcaption></figure>`).join('') : '<em>Chưa có ảnh chứng từ</em>';
      $$('[data-plx]').forEach(b => b.onclick = () => { plImgs.splice(+b.dataset.plx, 1); plImgDraw(); pv(); });
      $('#nt-plimg-pick').hidden = plImgs.length >= 12;
    };
    $('#nt-plimg-file').onchange = async e => { const files = [...e.target.files].slice(0, 12 - plImgs.length); e.target.value = ''; if (!files.length) return;
      const pick = $('#nt-plimg-pick'); pick.classList.add('busy'); let ok = 0;
      for (const file of files) { try { const r = await uploadImage(file, { maxW: 1000 }); plImgs.push(r.url); ok++; plImgDraw(); } catch (err) { toast(err.message, true); } }
      pick.classList.remove('busy'); pv(); if (ok) toast(`Đã tải ${ok} ảnh chứng từ. Bấm Lưu để người xem thấy.`); };
    plImgDraw();
    const imgPv = () => { $('#nt-img-pv').innerHTML = f.img.value ? `<img src="${esc(f.img.value)}" alt="">` : '<em>Chưa có ảnh</em>'; $('#nt-img-clear').hidden = !f.img.value; pv(); };
    $('#nt-img-file').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; const pick = $('#nt-img-pick'); pick.classList.add('busy');
      try { const r = await uploadImage(file, { crop: [1120, 560] }); f.img.value = r.url; imgPv(); toast(`Đã tải ảnh (${r.kb} KB)`); } catch (err) { toast(err.message, true); } finally { pick.classList.remove('busy'); } };
    $('#nt-img-clear').onclick = () => { f.img.value = ''; imgPv(); };
    $$('[data-tpl]').forEach(b => b.onclick = () => {
      const [, v] = N_TPL(S.site.social || {})[+b.dataset.tpl];
      f.title.value = v.title; f.text.value = v.text; requestAnimationFrame(() => f.text.dispatchEvent(new Event('input', { bubbles: true }))); f.btn.value = v.btn; f.href.value = v.href;
      for (const [name, val] of [['tone', v.tone], ['icon', v.icon], ['freq', v.freq]]) { const r = f.querySelector(`input[name=${name}][value="${val}"]`); if (r) r.checked = true; }
      f.plOn.checked = !!v.pledge;
      $$('[data-tpl]').forEach(x => x.classList.toggle('on', x === b)); pv();
      if (/ma-nhom|ten-fanpage|ten-kenh|ma-form/.test(v.href)) toast('Nhớ thay link mẫu bằng link thật của bạn ở ô "Dẫn tới"');
      else if (v.icon === 'discord' && !v.href) toast('Dán link mời Discord (https://discord.gg/…) vào ô "Dẫn tới" rồi đăng');
    });
    const grow = () => { const t = f.text; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
    f.oninput = () => { pv(); grow(); }; f.onchange = pv; pv(); requestAnimationFrame(grow);
    f.allp.onchange = () => { $$('input[name=pg]', f).forEach(x => { x.disabled = f.allp.checked; if (f.allp.checked) x.checked = false; }); };
    $$('#nt-endmode button').forEach(b => b.onclick = () => { endMode = b.dataset.m; $$('#nt-endmode button').forEach(x => x.classList.toggle('on', x === b)); f.end.hidden = endMode === 'never'; $('#nt-endhint').textContent = endMode === 'never' ? 'Hiện mãi tới khi bạn bấm Gỡ ở mục Danh sách' : ''; });
    const save = async (status, btn) => busy(btn, async () => {
      try { const r = await api('notices', { method: 'PUT', body: read(status) }); st.notices = r.notices; S.nEdit = null; toast(status === 'draft' ? 'Đã lưu nháp.' : 'Đã đăng. Web hiện sau khoảng 1 phút.'); draw(); } catch (e) { toast(e.message, true); }
    });
    f.onsubmit = e => { e.preventDefault(); save('live', $('#nt-pub')); };
    $('#nt-draft').onclick = e => save('draft', e.currentTarget);
    $('#nt-new')?.addEventListener('click', () => { S.nEdit = null; draw(); });
    $('#nt-legacy')?.addEventListener('click', e => busy(e.currentTarget, async () => { try { await saveSite({ announcement: '' }, 'Đã gỡ dải thông báo cũ.'); draw(); } catch (err) { toast(err.message, true); } }));
    $$('[data-ed]').forEach(b => b.onclick = () => { S.nEdit = st.notices.find(n => n.id === b.dataset.ed); draw(); window.scrollTo(0, 0); });
    const setStatus = (id, status, btn) => busy(btn, async () => { const n = st.notices.find(x => x.id === id); try { const r = await api('notices', { method: 'PUT', body: { ...n, status, start: n.start ? new Date(n.start).toISOString() : null, end: n.end != null && n.end > Date.now() ? new Date(n.end).toISOString() : null } }); st.notices = r.notices; toast(status === 'off' ? 'Đã gỡ khỏi web.' : 'Đã đăng lại.'); draw(); } catch (e) { toast(e.message, true); } });
    $$('[data-off]').forEach(b => b.onclick = () => setStatus(b.dataset.off, 'off', b));
    $$('[data-on]').forEach(b => b.onclick = () => setStatus(b.dataset.on, 'live', b));
    $$('[data-del]').forEach(b => b.onclick = () => { if (!confirm('Xoá hẳn thông báo này?')) return; busy(b, async () => { try { const r = await api(`notices?id=${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); st.notices = r.notices; if (S.nEdit?.id === b.dataset.del) S.nEdit = null; draw(); } catch (e) { toast(e.message, true); } }); });
    $$('[data-auto]').forEach(x => x.onchange = async () => { const body = { ...st.auto, [x.dataset.auto]: x.checked }; try { st.auto = (await api('notices/auto', { method: 'PUT', body })).auto; toast('Đã lưu.'); } catch (e) { x.checked = !x.checked; toast(e.message, true); } });
  };
  draw();
}

// ---------- chân trang & tên mùa
function footerView(el) {
  const so = S.site.social || {};
  const NETS = [['facebook', 'Facebook', 'https://facebook.com/…'], ['tiktok', 'TikTok', 'https://tiktok.com/@…'], ['youtube', 'YouTube', 'https://youtube.com/@…'], ['discord', 'Discord', 'https://discord.gg/…'], ['zalo', 'Zalo', 'https://zalo.me/…']];
  el.innerHTML = `<form class="card" id="f-foot"><div class="card-h"><h2>Banner mùa</h2></div><div class="card-b form">
      <label class="field"><span>Tên mùa</span><input class="input" name="seasonName" maxlength="60" value="${esc(S.site.seasonName || '')}" placeholder="${esc(S.meta.seasonName || 'Ví dụ: Nhạc Hội Muôn Màu')}"><small>Để trống thì dùng tên có sẵn theo số mùa (${esc(S.meta.seasonName || 'chưa có')}).</small></label></div>
    <div class="card-h"><h2>Mạng xã hội ở chân trang</h2></div><div class="card-b form">
      ${NETS.map(([k, l, ph]) => `<label class="field"><span>${l}</span><input class="input" name="${k}" maxlength="200" value="${esc(so[k] || '')}" placeholder="${ph}"></label>`).join('')}
      <small class="muted">Để trống mạng nào thì không hiện biểu tượng đó. Email liên hệ lấy từ .env (CONTACT_EMAIL).</small>
      <div class="zl-box" id="zl-box" hidden><div class="zl-qr" id="zl-qr"></div><div><b>Mã QR nhóm Zalo</b><p class="muted">Có link Zalo thì trang chủ hiện khung "Vào nhóm Zalo" kèm mã QR này (máy tính) và nút bấm (điện thoại). Tải ảnh để đăng Facebook, TikTok hoặc in ra.</p><button type="button" class="btn" id="zl-dl">Tải ảnh mã QR</button></div></div></div>
    <div class="card-f"><button class="btn primary">Lưu</button></div></form>`;
  const f = $('#f-foot');
  const zl = async () => {
    const z = f.zalo.value.trim(), box = $('#zl-box');
    if (!/^https:\/\/(www\.)?zalo\.me\/.+/.test(z)) { box.hidden = true; return; }
    try {
      const { default: qrcode } = await import('/assets/vendor/qrcode.js');
      const qr = qrcode(0, 'M'); qr.addData(z); qr.make();
      $('#zl-qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      box.hidden = false;
      $('#zl-dl').onclick = () => {
        const n = qr.getModuleCount(), cell = Math.floor(720 / (n + 4)), side = cell * (n + 4), W = side + 120, H = side + 260;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const c = cv.getContext('2d');
        c.fillStyle = '#121110'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#0068ff'; c.fillRect(0, 0, W, 10);
        c.fillStyle = '#f6f3ee'; c.font = '800 46px "Be Vietnam Pro", "Segoe UI", sans-serif'; c.textAlign = 'center';
        c.fillText('Nhóm Zalo MetaCoVN', W / 2, 92);
        c.fillStyle = '#fff'; c.fillRect(60, 130, side, side);
        c.fillStyle = '#000';
        for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect(60 + (k + 2) * cell, 130 + (r + 2) * cell, cell, cell);
        c.fillStyle = '#a8a196'; c.font = '500 30px "Be Vietnam Pro", "Segoe UI", sans-serif';
        c.fillText('Quét bằng Zalo để nhận meta ĐTCL mỗi bản mới', W / 2, 130 + side + 60);
        c.fillStyle = '#f0b23e'; c.font = '700 30px "Be Vietnam Pro", "Segoe UI", sans-serif';
        c.fillText('metacovn.com', W / 2, 130 + side + 106);
        cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'ma-qr-nhom-zalo-metacovn.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
      };
    } catch { box.hidden = true; }
  };
  f.zalo.addEventListener('input', zl); zl();
  f.onsubmit = e => { e.preventDefault(); busy($('button.primary', f), async () => {
    const social = Object.fromEntries(NETS.map(([k]) => [k, f[k].value.trim()]).filter(([, v]) => v));
    const bad = Object.keys(social).find(k => !/^https:\/\//.test(social[k]));
    if (bad) return toast(`Link ${bad} phải bắt đầu bằng https://`, true);
    try { await saveSite({ social, seasonName: f.seasonName.value.trim() || null }); const dropped = Object.keys(social).filter(k => !(S.site.social || {})[k]); if (dropped.length) toast(`Link ${dropped.join(', ')} không đúng địa chỉ của mạng đó nên chưa lưu`, true); } catch (err) { toast(err.message, true); }
  }); };
}


// ---------- tự động cập nhật (key Riot + Deploy Hook lưu trên Cloudflare, không hiện lại)
// Giờ ra mắt các bản trên máy chủ VN2 (scripts/aggregate.js tự nhận, xem lib/release-detect.js) để chia trận đúng bản
const REL_SRC = {
  'nhap-tay': ['ok', 'Nhập tay'],
  'riot-status': ['ok', 'Riot báo bảo trì xong'],
  'khoang-nghi': ['ok', 'Khoảng nghỉ bảo trì trong dữ liệu trận'],
  'noi-dung': ['ok', 'Trận có nội dung bản mới'],
  'chu': ['warn', 'Ước lượng theo buổi ghi trong bài cập nhật'],
  'doan': ['bad', 'Đoán: chỉ biết ngày'],
};
function releasesCard(meta) {
  const list = (meta?.releases || []).slice(-6).reverse();
  if (!list.length) return '';
  const fmt = iso => { const d = new Date(iso); return isNaN(d) ? esc(iso) : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); };
  const guess = list.some(r => (REL_SRC[r.nguon] || ['bad'])[0] !== 'ok');
  return `<section class="card"><div class="card-h"><h2>Giờ ra mắt các bản</h2></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>Bản</th><th>Từ (giờ VN)</th><th>Nguồn</th></tr></thead><tbody>
    ${list.map(r => { const s = REL_SRC[r.nguon] || ['bad', r.nguon]; return `<tr><td><b>${esc(r.ban)}</b></td><td>${fmt(r.tu)}</td><td class="txt-${s[0]}">${esc(s[1])}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="card-b"><p class="hint" style="margin:0">Trận đánh trước giờ này tính vào bản trước. Web tự nhận giờ: Riot báo bảo trì, khoảng không ai đánh lúc bảo trì, hoặc trận có đồ/tướng của bản mới.${guess ? ' Dòng màu vàng/đỏ là chưa có bằng chứng, có thể lệch vài giờ.' : ''}</p></div></section>`;
}

async function autoView(el) {
  el.innerHTML = '<div class="card"><div class="card-b muted">Đang tải…</div></div>';
  let st;
  try { st = await api('auto'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const when = ts => ts ? new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '–';
  const left = st.keyExpiresAt ? Math.max(0, st.keyExpiresAt - Date.now()) : 0;
  const keyState = !st.hasKey ? ['bad', 'Chưa có key'] : st.keyFresh ? ['ok', `Còn khoảng ${Math.floor(left / 3600e3)} giờ ${Math.floor(left % 3600e3 / 60000)} phút`] : ['bad', 'Đã hết hạn, dán key mới'];
  const c = st.crawl, cs = c?.servers || {};
  const crawlTxt = !c ? 'Chưa có lần lấy trận nào trên Cloudflare.'
    : c.ok === false ? `Lỗi lúc ${when(c.at)}: ${esc(c.error || '')}`
    : `${when(c.at)} · VN: +${nf(cs.vn2?.saved || 0)} trận (quét ${nf(cs.vn2?.scanned || 0)}/${nf(cs.vn2?.players || 0)} người${cs.vn2?.left ? `, còn ${nf(cs.vn2.left)} trận chờ tải` : ''})${cs.kr ? ` · Hàn: +${nf(cs.kr.saved)} trận` : ''} · đang giữ ${nf(c.total || 0)} trận`;
  el.innerHTML = `
    <section class="card"><div class="card-h"><h2>Tình trạng</h2></div><div class="card-b">
      <div class="auto-grid">
        <div><small class="muted">Key Riot</small><b class="${keyState[0] === 'ok' ? 'txt-ok' : 'txt-bad'}">${keyState[1]}</b>${st.hasKey ? `<small class="muted">đuôi …${esc(st.keyTail || '')} · dán lúc ${when(st.keySavedAt)}</small>` : ''}</div>
        <div><small class="muted">Link Deploy Hook</small><b class="${st.hasHook ? 'txt-ok' : 'txt-bad'}">${st.hasHook ? 'Đã cài' : 'Chưa cài'}</b></div>
        <div><small class="muted">Lần báo build gần nhất</small><b>${st.last ? when(st.last.at) : '–'}</b>${st.last ? `<small class="${st.last.ok ? 'muted' : 'txt-bad'}">${esc(st.last.msg)} (${esc(st.last.by || '')})</small>` : ''}</div>
        <div><small class="muted">Lần lấy trận gần nhất</small><small>${crawlTxt}</small></div>
      </div>
      <p class="muted" style="margin:12px 0 0">Lịch tự động: 7h, 13h, 19h và 1h (giờ Việt Nam). Mỗi lần Cloudflare lấy thêm trận khoảng 11 phút, sao lưu B2 rồi cập nhật web. Hết hạn key thì lịch tự bỏ qua, web vẫn chạy với số liệu cũ.</p>
    </div></section>
    ${releasesCard(S.meta)}
    <form class="card" id="f-key"><div class="card-h"><h2>Key Riot hằng ngày</h2></div><div class="card-b form">
      <label class="field"><span>Key mới</span><input class="input" name="riotKey" autocomplete="off" spellcheck="false" placeholder="RGAPI-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx">
      <small>Lấy ở <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> (bấm Regenerate API Key). Web thử key với Riot trước khi lưu. Key lưu kín trên Cloudflare, trang này không bao giờ hiện lại.</small></label>
      <label class="check"><input type="checkbox" name="runNow" checked> Cập nhật số liệu ngay sau khi lưu</label>
    </div><div class="card-f"><button class="btn primary">Lưu key</button></div></form>
    <form class="card" id="f-hook"><div class="card-h"><h2>Link Deploy Hook (cài một lần)</h2></div><div class="card-b form">
      <label class="field"><span>${st.hasHook ? 'Thay link mới' : 'Link'}</span><input class="input" name="deployHook" autocomplete="off" spellcheck="false" placeholder="https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/…">
      <small>Cloudflare › Workers & Pages › metacovn › Settings › Build › Deploy Hooks. ${st.hasHook ? 'Đã cài rồi, chỉ dán lại khi tạo link mới.' : ''}</small></label>
    </div><div class="card-f"><button class="btn">Lưu link</button><button class="btn primary" type="button" id="run-now" ${st.hasHook ? '' : 'disabled'}>Cập nhật ngay</button></div></form>`;
  const save = async (form, body) => busy($('button', form), async () => {
    try {
      const r = await api('auto', { method: 'PUT', body });
      toast(r.run ? r.run.msg : 'Đã lưu', r.run ? !r.run.ok : false);
      autoView(el);
    } catch (e) { toast(e.message, true); }
  });
  $('#f-key').onsubmit = e => { e.preventDefault(); const f = e.target; const k = f.riotKey.value.trim(); if (!k) return toast('Dán key vào trước', true); save(f, { riotKey: k, runNow: f.runNow.checked }); };
  $('#f-hook').onsubmit = e => { e.preventDefault(); const f = e.target; const h = f.deployHook.value.trim(); if (!h) return toast('Dán link vào trước', true); save(f, { deployHook: h }); };
  $('#run-now').onclick = e => busy(e.target, async () => {
    try { const r = await api('auto/run', { method: 'POST' }); toast(r.run.msg, !r.run.ok); autoView(el); } catch (err) { toast(err.message, true); }
  });
}

// ---------- Discord: bot lệnh gạch chéo + webhook tin mới (lib/discord.js). Khoá chỉ gửi lên, không bao giờ trả về.
async function discordView(el) {
  el.innerHTML = '<div class="card"><div class="card-b muted">Đang tải…</div></div>';
  let st;
  try { st = await api('discord'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const when = ts => ts ? new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '–';
  const src = k => st.src[k] === 'secret' ? ' <small class="muted">(secret Cloudflare)</small>' : '';
  const cmd = { ok: ['txt-ok', `Đã đăng ký ${st.names.length} lệnh`], pending: ['txt-warn', 'Đang đăng ký (tối đa 15 phút)'], error: ['txt-bad', `Discord báo lỗi ${st.commandsError || ''}, thử lại sau 1 giờ`], off: ['txt-bad', 'Cần Application ID + token bot'] }[st.commands];
  const last = st.last;
  const lastTxt = !last ? 'Chưa đăng tin nào.' : last.err ? `Lỗi lúc ${when(last.at)}: ${esc(last.err)}` : last.seeded && !last.sent ? `${when(last.at)}: đã ghi nhớ các bài đang có, từ giờ chỉ đăng bài mới` : `${when(last.at)}: đã đăng ${last.sent} tin${last.titles?.length ? ` (${esc(last.titles.join(', '))})` : ''}`;
  const row = (label, ok, okTxt, badTxt) => `<div><small class="muted">${label}</small><b class="${ok ? 'txt-ok' : 'txt-bad'}">${ok ? okTxt : badTxt}</b></div>`;
  const field = (k, label, hint, has, pw) => `<label class="field"><span>${label}${src(k)}</span><input class="input" name="${k}" type="${pw ? 'password' : 'text'}" autocomplete="off" spellcheck="false" placeholder="${has ? 'Đã có, chỉ dán khi muốn thay' : ''}" ${st.src[k] === 'secret' ? 'disabled' : ''}><small>${hint}</small></label>`;
  const copyRow = (label, value, open) => `<label class="field"><span>${label}</span><div style="display:flex;gap:8px;min-width:0"><input class="input" readonly value="${esc(value)}" style="min-width:0"><button class="btn" type="button" data-copy="${esc(value)}">Copy</button>${open ? `<a class="btn primary" href="${esc(value)}" target="_blank" rel="noopener">Mở</a>` : ''}</div></label>`;
  el.innerHTML = `
    <section class="card"><div class="card-h"><h2>Tình trạng</h2></div><div class="card-b">
      <div class="auto-grid">
        ${row('Bot', st.hasPublicKey, 'Đang bật', 'Chưa bật (thiếu Public Key)')}
        <div><small class="muted">Lệnh gạch chéo</small><b class="${cmd[0]}">${cmd[1]}</b><small class="muted">${esc(st.names.join(' '))}</small></div>
        ${row('Webhook tin mới', st.hasWebhook, 'Đã cài', 'Chưa cài')}
        <div><small class="muted">Lần đăng tin gần nhất</small><small>${lastTxt}</small></div>
      </div>
      <div class="form" style="margin-top:14px">
        ${copyRow('Interactions Endpoint URL (dán vào Discord Developer Portal › General Information)', st.endpoint, false)}
        ${st.invite ? copyRow('Link mời bot vào server (chỉ xin quyền dùng lệnh, không đọc hay gửi tin)', st.invite, true) : ''}
      </div>
      <p class="muted" style="margin:12px 0 0">Mỗi người tối đa 5 lệnh mỗi phút, bot không bao giờ ping ai. Webhook kiểm tra 15 phút một lần, mỗi bài chỉ đăng một lần, tối đa 3 tin mỗi lượt. Lần đầu chỉ ghi nhớ các bài đang có, không đăng lại bài cũ.</p>
    </div></section>
    <form class="card" id="f-dc"><div class="card-h"><h2>Khoá Discord</h2></div><div class="card-b form">
      ${field('publicKey', 'Public Key', 'Developer Portal › General Information › Public Key (64 ký tự).', st.hasPublicKey, false)}
      ${field('appId', 'Application ID', 'Cùng chỗ với Public Key. Bỏ trống thì web tự lấy từ token.', !!st.appId, false)}
      ${field('token', 'Token bot', 'Mục Bot › Reset Token. Chỉ dùng để đăng ký lệnh. Web thử token với Discord trước khi lưu.', st.hasToken, true)}
      ${field('webhook', 'Link webhook', 'Discord › Cài đặt máy chủ › Tích hợp › Webhook › Sao chép URL webhook.', st.hasWebhook, true)}
      <small class="muted">${st.savedAt ? `Lưu lần cuối ${when(st.savedAt)}. ` : ''}Ô để trống thì giữ khoá cũ.</small>
    </div><div class="card-f"><button class="btn primary">Lưu khoá</button><button class="btn" type="button" id="dc-test" ${st.hasWebhook ? '' : 'disabled'}>Gửi tin thử</button><button class="btn danger" type="button" id="dc-off">Tắt Discord</button></div></form>`;
  el.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Đã copy'); } catch { toast('Không copy được, hãy chép tay', true); } });
  $('#f-dc').onsubmit = e => {
    e.preventDefault();
    const f = e.target, body = {};
    for (const k of ['publicKey', 'appId', 'token', 'webhook']) { const v = f[k].value.trim(); if (v) body[k] = v; }
    if (!Object.keys(body).length) return toast('Dán khoá vào trước', true);
    busy($('button', f), async () => {
      try {
        const r = await api('discord', { method: 'PUT', body });
        const bad = r.commands && r.commands.ok === false;
        toast(bad ? 'Đã lưu, nhưng Discord chưa nhận lệnh. Web sẽ tự thử lại sau 1 giờ.' : 'Đã lưu khoá', bad);
        discordView(el);
      } catch (err) { toast(err.message, true); }
    });
  };
  $('#dc-test').onclick = e => busy(e.currentTarget, async () => { try { toast((await api('discord/test', { method: 'POST' })).msg); } catch (err) { toast(err.message, true); } });
  $('#dc-off').onclick = e => {
    if (!confirm('Xoá các khoá Discord đã dán ở đây? Bot và webhook sẽ tắt (khoá đặt bằng secret Cloudflare vẫn giữ).')) return;
    busy(e.currentTarget, async () => { try { await api('discord', { method: 'PUT', body: { clear: true } }); toast('Đã tắt Discord'); discordView(el); } catch (err) { toast(err.message, true); } });
  };
}

// ---------- ghim / ẩn đội hình
function comps(el) {
  const pin = new Set(S.site.pinned || []), hid = new Set(S.site.hidden || []);
  const known = new Set(S.comps.map(c => c.id));
  const stale = [...pin, ...hid].filter(id => !known.has(id));
  el.innerHTML = `${stale.length ? `<div class="alert"><span>${stale.length} đội hình đã ghim hoặc ẩn trước đây không còn trong bản này và sẽ được bỏ khi lưu.</span></div>` : ''}
    <section class="card">
      <div class="toolbar"><input class="input" id="q" placeholder="Lọc theo tên"><span class="muted" id="sum"></span></div>
      <div class="scroll"><table class="tbl"><thead><tr><th>Đội hình</th><th class="c">Hạng</th><th class="num">Vị trí TB</th><th class="num">Top 4</th><th class="num">Số trận</th><th class="c">Ghim</th><th class="c">Ẩn</th></tr></thead><tbody>
      ${S.comps.map(c => `<tr data-n="${esc(slugify(c.name))}"><td><b>${esc(c.name)}</b></td><td class="c">${c.tier ? `<span class="tier ${esc(c.tier)}">${esc(c.tier)}</span>` : ''}</td>
        <td class="num">${c.editor ? '<span class="status">Tự soạn</span>' : (+c.avg).toFixed(2)}</td><td class="num">${c.top4 != null ? `${(+c.top4).toFixed(1)}%` : '–'}</td><td class="num">${c.editor ? '–' : nf(c.games)}</td>
        <td class="c"><label class="switch" title="Ghim"><input type="checkbox" data-pin="${esc(c.id)}" ${pin.has(c.id) ? 'checked' : ''}><i></i></label></td>
        <td class="c"><label class="switch" title="Ẩn"><input type="checkbox" data-hid="${esc(c.id)}" ${hid.has(c.id) ? 'checked' : ''}><i></i></label></td></tr>`).join('')}
      </tbody></table></div>
      <div class="card-f"><span class="hint">Ghim tối đa 10 đội hình. Một đội hình không thể vừa ghim vừa ẩn.</span><button class="btn primary" id="save-comps">Lưu thay đổi</button></div>
    </section>`;
  const sum = () => { $('#sum').textContent = `${S.comps.length} đội hình · ${$$('[data-pin]:checked', el).length} ghim · ${$$('[data-hid]:checked', el).length} ẩn`; };
  el.onchange = e => {
    const x = e.target; if (!x.checked) return sum();
    const other = x.dataset.pin ? $(`[data-hid="${CSS.escape(x.dataset.pin)}"]`, el) : $(`[data-pin="${CSS.escape(x.dataset.hid)}"]`, el);
    if (other) other.checked = false; sum();
  };
  sum();
  $('#q').oninput = e => { const q = slugify(e.target.value); $$('tbody tr', el).forEach(tr => { tr.hidden = !!q && !tr.dataset.n.includes(q); }); };
  $('#save-comps').onclick = e => busy(e.currentTarget, async () => {
    const pinned = $$('[data-pin]:checked', el).map(x => x.dataset.pin), hidden = $$('[data-hid]:checked', el).map(x => x.dataset.hid);
    if (pinned.length > 10) return toast('Chỉ ghim tối đa 10 đội hình', true);
    try { await saveSite({ pinned, hidden }); render(); } catch (err) { toast(err.message, true); }
  });
}

// ---------- bài viết
function newPost(type) {
  const base = { type, title: '', slug: '', date: new Date().toISOString().slice(0, 10), body: '', published: false, isNew: true };
  return type === 'post' ? { ...base, category: 'Tin Tức' } : { ...base, group: 'Hướng Dẫn' };
}
// Soạn sẵn bài tổng kết bản cập nhật từ số liệu (Ai lên ai xuống + đội hình mạnh nhất). Ban biên tập đọc lại, sửa lời rồi mới đăng.
async function patchDraft() {
  const [m, meta] = await Promise.all([getJson('/data/movers.json', null), getJson('/data/meta.json', {})]);
  const f2 = v => (+v).toFixed(2), sgn = v => (v > 0 ? '+' : '') + (+v).toFixed(2);
  const patch = meta.patchLabel || m?.to || '';
  const top = S.comps.filter(c => !c.editor && (c.tier === 'S' || c.tier === 'A')).sort((a, b) => a.avg - b.avg).slice(0, 8);
  const L = [];
  L.push(`Tổng kết meta **bản ${patch}** từ ${nf(meta.boards || 0)} đội hình đã phân tích${m && !m.none ? `, so với bản ${m.from}` : ''}. Số liệu tự động, chỉ mang tính tham khảo.`, '');
  L.push('## Đội hình mạnh nhất', '', '| Đội hình | Hạng | Vị trí TB | Top 4 | Tỉ lệ chọn |', '|---|---|---|---|---|');
  for (const c of top) L.push(`| [${c.name}](/comps/${c.id}/) | ${c.tier} | ${f2(c.avg)} | ${(+c.top4).toFixed(1)}% | ${(+c.pick).toFixed(2)}% |`);
  L.push('', '*Viết vài câu nhận xét vì sao các đội hình này mạnh.*', '');
  if (m && !m.none) {
    const sec = (title, list, href) => {
      const up = list.filter(x => x.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5), dn = list.filter(x => x.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5);
      if (!up.length && !dn.length) return;
      L.push(`## ${title}`, '', '| | Bản trước | Bản này | Thay đổi | Top 4 |', '|---|---|---|---|---|');
      for (const x of [...up, ...dn]) L.push(`| ${href(x) ? `[${x.name}](${href(x)})` : x.name} | ${f2(x.avgPrev)} | ${f2(x.avgNow)} | ${x.delta < 0 ? '▲' : '▼'} ${sgn(x.delta)} | ${(+x.top4Now).toFixed(1)}% |`);
      L.push('');
    };
    sec('Đội hình lên, xuống', m.comps || [], x => x.id ? `/comps/${x.id}/` : '');
    sec('Tướng lên, xuống', m.units || [], x => x.slug ? `/units/${x.slug}/` : '');
    sec('Trang bị lên, xuống', m.items || [], x => x.slug ? `/items/${x.slug}/` : '');
    if (m.newComps?.length) { L.push('## Đội hình mới nổi', ''); for (const c of m.newComps.slice(0, 5)) L.push(`- ${c.name}`); L.push(''); }
    L.push('Vị trí trung bình càng nhỏ càng tốt: ▲ là mạnh lên. Xem đầy đủ ở trang [Ai lên, ai xuống](/ai-len-ai-xuong/).');
  } else L.push('*Chưa đủ trận bản trước để so sánh lên, xuống.*');
  const p = newPost('post');
  return { ...p, title: `Tổng kết meta DTCL bản ${patch}: đội hình mạnh nhất, ai lên ai xuống`, slug: slugify(`tong-ket-meta-ban-${patch}`), category: 'Cập Nhật', body: L.join('\n') };
}
const CATS = ['Tin Tức', 'Cập Nhật', 'Hướng Dẫn'];
function posts(el) {
  if (S.edit) return editor(el, S.edit);
  app.classList.remove('editing');
  head({ ...{ title: VIEWS['bai-viet'][0], desc: VIEWS['bai-viet'][1] }, acts: '<button class="btn primary" id="new-post">+ Viết bài mới</button><button class="btn" id="new-page">Trang hướng dẫn mới</button><button class="btn" id="patch-draft" title="Tự soạn bản nháp từ số liệu bản mới nhất">Nháp tổng kết bản mới</button>' });
  const list = [...S.posts].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const pending = Object.keys(localStorage).filter(k => k.startsWith(DRAFT_KEY)).map(k => { try { return { k, ...JSON.parse(localStorage[k]) }; } catch { return null; } }).filter(x => x && x.isNew);
  el.innerHTML = `${pending.map(d => `<div class="alert"><b>Bài đang soạn dở</b><span>“${esc(d.title || 'Chưa có tiêu đề')}”, lưu trên máy này lúc ${esc(hhmm(d.at))}.</span><button class="btn" data-resume="${esc(d.k)}">Viết tiếp</button></div>`).join('')}
    <section class="card">
    ${list.length ? `<div class="post-list">${list.map(p => `<article class="post-row">
        <button type="button" class="pr-thumb" data-edit="${esc(p.slug)}" aria-label="Sửa ${esc(p.title)}">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : `<span>${ico('doc')}</span>`}</button>
        <div class="pr-main">
          <button type="button" class="pr-title" data-edit="${esc(p.slug)}">${esc(p.title || 'Chưa có tiêu đề')}</button>
          <div class="pr-meta">${p.published ? '<span class="status good">Đã đăng</span>' : '<span class="status warn">Bản nháp</span>'}<span>${p.type === 'post' ? esc(p.category || 'Bài viết') : `Trang · ${esc(p.group || '')}`}</span><span>${esc(fmtDate(p.date))}</span></div>
        </div>
        <div class="pr-acts"><button class="btn" data-edit="${esc(p.slug)}">Sửa</button>${p.published ? `<a class="btn" href="/${esc(p.slug)}/" target="_blank" rel="noopener">Xem</a>` : ''}<button class="btn link danger" data-del="${esc(p.slug)}">Xoá</button></div>
      </article>`).join('')}</div>`
    : '<div class="empty">Chưa có bài nào. Bấm <b>+ Viết bài mới</b> để bắt đầu.</div>'}
    <div class="card-f"><span class="hint">Bài trong thư mục content/ trên máy vẫn hiện như cũ. Bài soạn ở đây có cùng đường dẫn sẽ thay bài đó.</span></div></section>`;
  $('#new-post').onclick = () => { S.edit = newPost('post'); render(); window.scrollTo(0, 0); };
  $('#new-page').onclick = () => { S.edit = newPost('page'); render(); window.scrollTo(0, 0); };
  $('#patch-draft').onclick = async () => {
    try { const d = await patchDraft(); if (S.posts.some(x => x.slug === d.slug)) d.slug += '-' + Date.now().toString(36).slice(-4); S.edit = d; render(); window.scrollTo(0, 0); toast('Đã soạn bản nháp, hãy đọc lại và thêm nhận xét trước khi đăng'); } catch (err) { toast('Không soạn được: ' + err.message, true); }
  };
  $$('[data-resume]', el).forEach(b => b.onclick = () => {
    const d = JSON.parse(localStorage[b.dataset.resume]);
    S.edit = { ...newPost(d.type || 'post'), ...d.f, body: d.body, isNew: true, _key: b.dataset.resume, _restore: true }; render(); window.scrollTo(0, 0);
  });
  $$('[data-edit]', el).forEach(b => b.onclick = () => { S.edit = { ...S.posts.find(p => p.slug === b.dataset.edit) }; render(); window.scrollTo(0, 0); });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const p = S.posts.find(x => x.slug === b.dataset.del);
    if (!confirm(`Xoá "${p.title}"? Không khôi phục được.`)) return;
    try { await api(`posts/${p.slug}`, { method: 'DELETE' }); S.posts = S.posts.filter(x => x.slug !== p.slug); localStorage.removeItem(DRAFT_KEY + p.slug); toast('Đã xoá'); render(); } catch (err) { toast(err.message, true); }
  });
}
const DRAFT_KEY = 'mcv-soan:';
const hhmm = ts => { const d = new Date(ts); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${d.getDate()}/${d.getMonth() + 1}`; };
const fmtDate = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : s || ''; };

// Ảnh tải lên: thu nhỏ và nén WebP ngay trên máy trước khi gửi. crop=[W,H] thì cắt giữa đúng khung đó.
async function uploadImage(file, { maxW = 1200, crop = null } = {}) {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('Chỉ nhận ảnh PNG, JPG hoặc WebP');
  if (file.size > 15 * 1024 * 1024) throw new Error('Ảnh lớn quá 15 MB');
  const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Không đọc được tệp')); r.readAsDataURL(file); });
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Tệp không phải ảnh')); i.src = src; });
  const c = document.createElement('canvas'), g = c.getContext('2d');
  if (crop) {
    const [W, H] = crop; c.width = W; c.height = H;
    const k = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    g.imageSmoothingQuality = 'high'; g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  } else {
    const k = Math.min(1, maxW / im.naturalWidth); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
  }
  let data = '';
  for (const q of [0.85, 0.75, 0.62, 0.5, 0.4]) { data = c.toDataURL('image/webp', q); if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', q); if (data.length * 0.75 < 650 * 1024) break; }
  const r = await api('upload', { method: 'POST', body: { data } });
  return { url: r.url, kb: Math.round(data.length * 0.75 / 1024) };
}

// Hộp thoại nhỏ (trên điện thoại hiện từ dưới lên)
function dialog(title, html, mount) {
  const d = document.createElement('div'); d.className = 'dlg';
  d.innerHTML = `<div class="dlg-box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dlg-h"><b>${esc(title)}</b><button type="button" class="dlg-x" aria-label="Đóng">×</button></div><div class="dlg-b">${html}</div></div>`;
  document.body.append(d);
  const close = () => { d.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  d.addEventListener('mousedown', e => { if (e.target === d) close(); });
  $('.dlg-x', d).onclick = close;
  mount(d, close);
  // điện thoại: không tự bật bàn phím khi mở hộp thoại
  if (matchMedia('(pointer:fine)').matches) setTimeout(() => $('input:not([type=file]),.dlg-b button', d)?.focus(), 30);
  return close;
}

// Biểu tượng thanh công cụ soạn bài
const T = {
  h2: '<path d="M4 6v12M12 6v12M4 12h8"/><path d="M15.5 10.5a2.3 2.3 0 1 1 4 1.6L15.5 18h4.5"/>',
  h3: '<path d="M4 6v12M12 6v12M4 12h8"/><path d="M15.5 9h4l-2.2 3a2.4 2.4 0 1 1-1.9 4"/>',
  b: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  i: '<path d="M14 5h-4M14 19h-4M13 5l-2 14"/>',
  ul: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  ol: '<path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M3.5 14.2a1.4 1.4 0 1 1 2.3 1.1L3.6 18h2.8"/>',
  quote: '<path d="M5 17c0-4 1-7 4-9M13 17c0-4 1-7 4-9"/><path d="M5 17h3v-3H5zM13 17h3v-3h-3z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  img: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>',
  tbl: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 10h17M3.5 14.5h17M10 5v14"/>',
  comp: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8.5l3 1.7v3.6l-3 1.7-3-1.7v-3.6z"/>',
  unit: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  code: '<path d="m9 8-5 4 5 4M15 8l5 4-5 4"/>',
};
const tIco = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${T[k]}</svg>`;
const TOOLS = [
  ['h2', 'Tiêu đề', 'h2'], ['h3', 'Tiêu đề nhỏ', 'h3'], ['b', 'Đậm', 'b'], ['i', 'Nghiêng', 'i'], ['ul', 'Gạch đầu dòng', 'ul'], ['ol', 'Đánh số', 'ol'], ['quote', 'Trích dẫn', 'quote'],
  '|', ['link', 'Link', 'link'], ['img', 'Ảnh', 'img'], ['tbl', 'Bảng', 'tbl'], ['comp', 'Đội hình', 'comp'], ['unit', 'Tướng', 'unit'],
  '|', ['undo', 'Hoàn tác', 'undo'], ['redo', 'Làm lại', 'redo'], ['src', 'Mã', 'code'],
];

function editor(el, p) {
  const kind = p.type === 'post' ? 'bài viết' : 'trang';
  app.classList.add('editing');
  head({ title: p.isNew ? `Viết ${kind} mới` : `Sửa ${kind}`, crumb: 'Bài viết & trang', acts: '<button type="button" class="btn" id="back">← Danh sách</button>' });
  const cats = [...CATS, ...(p.category && !CATS.includes(p.category) ? [p.category] : [])];
  el.innerHTML = `<form id="f-post" class="editor ed2" novalidate>
    <div class="main">
      <div id="restore"></div>
      <textarea class="title-input" name="title" maxlength="160" rows="1" placeholder="Nhập tiêu đề ${kind}…">${esc(p.title)}</textarea>
      ${p.type === 'post' ? `<div class="cat-row" role="radiogroup" aria-label="Chuyên mục"><span>Chuyên mục</span>${cats.map(c => `<label class="cat-chip"><input type="radio" name="category" value="${esc(c)}" ${c === (p.category || 'Tin Tức') ? 'checked' : ''}><i>${esc(c)}</i></label>`).join('')}</div>`
    : `<label class="cat-row"><span>Nhóm trong menu</span><input class="input" name="group" maxlength="60" value="${esc(p.group || '')}" placeholder="Ví dụ: Hướng Dẫn"></label>`}
      <section class="card rte-card">
        <div class="rte-tools" id="tools" role="toolbar" aria-label="Định dạng">${TOOLS.map(t => t === '|' ? '<i class="sep"></i>' : `<button type="button" data-cmd="${t[0]}" title="${t[1]}" aria-label="${t[1]}">${tIco(t[2])}<span>${t[1]}</span></button>`).join('')}</div>
        <div class="rte-tbl" id="tbl-tools" hidden><b>Bảng</b><button type="button" data-tb="row">+ Hàng</button><button type="button" data-tb="col">+ Cột</button><button type="button" data-tb="delrow">− Hàng</button><button type="button" data-tb="delcol">− Cột</button><button type="button" data-tb="del" class="danger">Xoá bảng</button></div>
        <div class="rte content" id="rte" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Nội dung" spellcheck="true" data-ph="Bắt đầu viết ở đây… Dùng các nút phía trên để thêm tiêu đề, ảnh, bảng, link."></div>
        <textarea class="rte-src" id="src" spellcheck="false" hidden aria-label="Mã Markdown"></textarea>
        <div class="rte-foot"><span id="wc"></span><span id="autosave"></span></div>
      </section>
    </div>
    <div class="side">
      <section class="card pub-card"><div class="card-h"><h2>Đăng bài</h2><span id="pub-status"></span></div>
        <div class="card-b"><p class="pub-hint" id="pub-hint"></p></div>
        <div class="pub-acts" id="pub-acts"></div></section>
      <section class="card"><div class="card-h"><h2>Ảnh bìa</h2></div><div class="card-b">
        <button type="button" class="cover-box" id="cover-box" aria-label="Chọn ảnh bìa"></button>
        <div class="cover-acts"><label class="btn" id="cover-pick">Chọn ảnh<input type="file" id="cover-file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn link danger" id="cover-clear">Bỏ ảnh</button></div>
        <small class="muted">Ảnh tự cắt theo khung ảnh chia sẻ Facebook/Zalo. Không có thì web tự lấy ảnh Linh Thú.</small>
      </div></section>
      <details class="card more" id="more"><summary>Tuỳ chọn thêm <small>không bắt buộc</small></summary><div class="card-b form">
        <label class="field"><span>Tóm tắt</span><textarea class="textarea" name="excerpt" maxlength="300" rows="3" placeholder="Để trống thì lấy đoạn đầu bài">${esc(p.excerpt && !p.isNew ? p.excerpt : (p._restore ? p.excerpt || '' : ''))}</textarea><small>Hiện ở danh sách bài và kết quả Google.</small></label>
        <label class="field"><span>Ngày đăng</span><input class="input" name="date" type="date" value="${esc(p.date)}"></label>
        ${p.type === 'post' ? `<label class="field"><span>Tác giả</span><input class="input" name="author" maxlength="80" value="${esc(p.author || '')}" placeholder="${esc(S.meta.author || 'Phạm Thành Long')}"></label>` : ''}
        <label class="field"><span>Đường dẫn</span><input class="input mono" name="slug" maxlength="120" value="${esc(p.slug)}" placeholder="tu-tao-tu-tieu-de" autocapitalize="none" spellcheck="false"><small id="slug-show"></small></label>
        <label class="field"><span>Link ảnh bìa</span><input class="input" name="cover" maxlength="300" value="${esc(p.cover || '')}" placeholder="https://…"></label>
      </div></details>
    </div></form>`;

  const f = $('#f-post'), rte = $('#rte'), src = $('#src');
  let srcMode = false, lastRange = null;
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* trình duyệt cũ */ }
  const load = md => { rte.innerHTML = markdown(md || '').html || '<p><br></p>'; tidy(); };
  // thêm ô trống cho dễ bấm, bỏ id tiêu đề (web tự tạo lại)
  const tidy = () => {
    rte.querySelectorAll('h1,h2,h3,h4').forEach(h => h.removeAttribute('id'));
    rte.querySelectorAll('td,th').forEach(c => { if (!c.textContent.trim() && !c.querySelector('img,br')) c.innerHTML = '<br>'; });
    rte.querySelectorAll('a').forEach(a => { a.removeAttribute('target'); a.removeAttribute('rel'); });
    rte.querySelectorAll('img').forEach(i => i.removeAttribute('loading'));
    if (!rte.firstElementChild) rte.innerHTML = '<p><br></p>';
    const last = rte.lastElementChild;
    if (last && !/^(P|H[1-6])$/.test(last.tagName)) rte.insertAdjacentHTML('beforeend', '<p><br></p>');
  };
  const md = () => (srcMode ? src.value.trim() : htmlToMd(rte));
  const fields = () => {
    const d = Object.fromEntries(new FormData(f));
    return { title: String(d.title || '').replace(/\s*\n\s*/g, ' ').trim(), category: d.category, group: d.group, excerpt: d.excerpt, date: d.date, author: d.author, slug: d.slug, cover: d.cover };
  };
  const snap = () => JSON.stringify({ ...fields(), body: md() });
  load(p.body);
  if (!p._orig) p._orig = p._restore ? '' : snap();
  const key = () => p._key || DRAFT_KEY + (p.isNew ? `moi-${p.type}` : p.slug);
  const dirty = () => snap() !== p._orig;

  // ---- trạng thái đăng + nút
  const pubUi = () => {
    $('#pub-status').innerHTML = p.isNew ? '<span class="status warn">Chưa lưu</span>' : p.published ? '<span class="status good">Đang hiện trên web</span>' : '<span class="status warn">Bản nháp</span>';
    $('#pub-hint').innerHTML = p.published && !p.isNew
      ? `Sửa xong bấm <b>Cập nhật</b>. <a href="/${esc(p.slug)}/" target="_blank" rel="noopener">Xem bài trên web ↗</a>`
      : 'Bản nháp chỉ người quản trị thấy. Bấm <b>Đăng bài</b> để hiện lên web (sau 1–2 phút).';
    $('#pub-acts').innerHTML = p.published && !p.isNew
      ? '<button type="button" class="btn" data-pub="unpub">Gỡ khỏi web</button><button type="button" class="btn primary" data-pub="pub">Cập nhật</button>'
      : '<button type="button" class="btn" data-pub="draft">Lưu nháp</button><button type="button" class="btn primary" data-pub="pub">Đăng bài</button>';
    $$('#pub-acts [data-pub]').forEach(b => b.onclick = () => save(b.dataset.pub, b));
  };
  pubUi();

  // ---- số chữ + tự lưu trên máy
  let tm = 0;
  const wc = () => { const n = (srcMode ? src.value : rte.innerText).trim().split(/\s+/).filter(Boolean).length; $('#wc').textContent = `${nf(n)} chữ`; rte.classList.toggle('is-empty', !rte.textContent.trim() && !rte.querySelector('img,table')); };
  const changed = () => {
    wc(); clearTimeout(tm);
    tm = setTimeout(() => {
      Object.assign(p, fields(), { body: md() });
      if (!dirty()) return;
      try { localStorage.setItem(key(), JSON.stringify({ at: Date.now(), type: p.type, isNew: !!p.isNew, title: p.title, f: fields(), body: p.body })); $('#autosave').textContent = `Đã tự lưu trên máy lúc ${hhmm(Date.now()).split(' ')[0]}`; } catch { /* hết chỗ */ }
    }, 600);
  };
  wc();
  rte.addEventListener('input', changed);
  src.addEventListener('input', changed);
  f.addEventListener('input', e => { if (e.target !== src) changed(); });
  f.addEventListener('change', changed);

  // bản soạn dở trên máy (khi chưa kịp lưu)
  try {
    const d = !p._restore && JSON.parse(localStorage.getItem(key()) || 'null');
    if (d && JSON.stringify({ ...d.f, body: d.body }) !== p._orig) {
      $('#restore').innerHTML = `<div class="alert"><b>Có bản soạn dở chưa lưu</b><span>Lúc ${esc(hhmm(d.at))} trên máy này.</span><span class="acts"><button type="button" class="btn primary" id="rs-yes">Mở bản soạn dở</button><button type="button" class="btn link" id="rs-no">Bỏ qua</button></span></div>`;
      $('#rs-yes').onclick = () => { for (const [k, v] of Object.entries(d.f || {})) { const inp = f.elements[k]; if (!inp) continue; if (inp instanceof RadioNodeList) [...inp].forEach(r => r.checked = r.value === v); else inp.value = v ?? ''; } load(d.body); coverShow(); fitTitle(); wc(); $('#restore').innerHTML = ''; toast('Đã mở lại bản soạn dở'); };
      $('#rs-no').onclick = () => { localStorage.removeItem(key()); $('#restore').innerHTML = ''; };
    }
  } catch { /* bỏ qua */ }
  delete p._restore;

  // ---- tiêu đề tự giãn dòng, Enter nhảy xuống nội dung
  const fitTitle = () => { f.title.style.height = 'auto'; f.title.style.height = f.title.scrollHeight + 'px'; };
  f.title.addEventListener('input', fitTitle); requestAnimationFrame(fitTitle);
  f.title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); rte.focus(); } });
  const slugShow = () => { $('#slug-show').textContent = `Địa chỉ bài: /${slugify(f.slug.value || fields().title) || '…'}/`; };
  f.title.addEventListener('input', () => { if (p.isNew && !f.slug.dataset.touched) f.slug.value = slugify(fields().title); slugShow(); });
  f.slug.addEventListener('input', () => { f.slug.dataset.touched = 1; slugShow(); });
  slugShow();

  // ---- vị trí con trỏ trong khung soạn (giữ lại khi bấm nút / mở hộp thoại)
  const inRte = n => n && rte.contains(n.nodeType === 1 ? n : n.parentNode);
  const curRange = () => { const s = getSelection(); return s.rangeCount && inRte(s.anchorNode) ? s.getRangeAt(0) : null; };
  const restore = () => {
    rte.focus();
    const s = getSelection(); s.removeAllRanges();
    if (lastRange && rte.contains(lastRange.startContainer)) s.addRange(lastRange);
    else { const r = document.createRange(); r.selectNodeContents(rte); r.collapse(false); s.addRange(r); }
  };
  const blockOf = n => { let x = n?.nodeType === 1 ? n : n?.parentNode; while (x && x.parentNode !== rte) x = x.parentNode; return x && x.parentNode === rte ? x : null; };
  const exec = (c, v = null) => { document.execCommand(c, false, v); changed(); };
  const ui = () => {
    if (!document.contains(rte)) return document.removeEventListener('selectionchange', ui);
    const r = curRange(); if (r) lastRange = r.cloneRange();
    const at = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode);
    const tag = at?.closest?.('h2,h3,h4,blockquote,li,td,th')?.tagName;
    const st = c => { try { return document.queryCommandState(c); } catch { return false; } };
    const on = { h2: tag === 'H2', h3: tag === 'H3' || tag === 'H4', quote: tag === 'BLOCKQUOTE', b: !!r && st('bold'), i: !!r && st('italic'), ul: !!r && st('insertUnorderedList'), ol: !!r && st('insertOrderedList'), src: srcMode };
    $$('#tools [data-cmd]').forEach(b => b.classList.toggle('on', !!on[b.dataset.cmd]));
    $('#tbl-tools').hidden = srcMode || !at?.closest?.('td,th');
  };
  document.addEventListener('selectionchange', ui);
  // nút trên thanh công cụ không lấy mất con trỏ trong khung soạn
  $$('#tools button, #tbl-tools button').forEach(b => b.addEventListener('mousedown', e => e.preventDefault()));

  const insertBlock = html => {
    const b = blockOf(lastRange?.startContainer);
    const tmp = document.createElement('div'); tmp.innerHTML = html;
    const nodes = [...tmp.childNodes];
    const empty = b && b.tagName === 'P' && !b.textContent.trim() && !b.querySelector('img');
    if (b) { b.after(...nodes); if (empty) b.remove(); } else rte.append(...nodes);
    let next = nodes[nodes.length - 1].nextElementSibling;
    if (!next || next.tagName !== 'P') { next = document.createElement('p'); next.innerHTML = '<br>'; nodes[nodes.length - 1].after(next); }
    const r = document.createRange(); r.setStart(next, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); lastRange = r.cloneRange();
    changed(); return nodes;
  };
  const toggleBlock = tag => {
    restore();
    const r = curRange(), at = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode);
    if (at?.closest('td,th')) return toast('Trong ô bảng không đặt tiêu đề được', true);
    const cur = at?.closest('h2,h3,h4,blockquote')?.tagName.toLowerCase();
    exec('formatBlock', `<${cur === tag ? 'p' : tag}>`);
  };

  const cmd = {
    h2: () => toggleBlock('h2'), h3: () => toggleBlock('h3'), quote: () => toggleBlock('blockquote'),
    b: () => { restore(); exec('bold'); }, i: () => { restore(); exec('italic'); },
    ul: () => { restore(); exec('insertUnorderedList'); }, ol: () => { restore(); exec('insertOrderedList'); },
    undo: () => { restore(); exec('undo'); }, redo: () => { restore(); exec('redo'); },
    link: () => linkDlg(), img: () => imgDlg(), comp: () => pickDlg('comp'), unit: () => pickDlg('unit'),
    tbl: () => {
      const [b] = insertBlock(`<div class="table-wrap"><table><thead><tr><th>Cột 1</th><th>Cột 2</th><th>Cột 3</th></tr></thead><tbody>${'<tr><td><br></td><td><br></td><td><br></td></tr>'.repeat(2)}</tbody></table></div>`);
      const c = b.querySelector('th'); const r = document.createRange(); r.selectNodeContents(c); const s = getSelection(); s.removeAllRanges(); s.addRange(r); lastRange = r.cloneRange();
      toast('Đã thêm bảng. Bấm vào ô để gõ, dùng thanh Bảng để thêm hàng/cột.');
    },
    src: () => {
      srcMode = !srcMode;
      if (srcMode) { src.value = htmlToMd(rte); rte.hidden = true; src.hidden = false; src.style.height = Math.max(320, rte.offsetHeight) + 'px'; }
      else { load(src.value); src.hidden = true; rte.hidden = false; }
      $$('#tools [data-cmd]').forEach(b => { if (!['src', 'undo', 'redo'].includes(b.dataset.cmd)) b.disabled = srcMode; });
      ui(); wc();
    },
  };
  $$('#tools [data-cmd]').forEach(b => b.onclick = () => cmd[b.dataset.cmd]());

  // ---- bảng: thêm/bớt hàng, cột
  $$('#tbl-tools [data-tb]').forEach(b => b.onclick = () => {
    const at = lastRange && (lastRange.startContainer.nodeType === 1 ? lastRange.startContainer : lastRange.startContainer.parentNode);
    const cell = at?.closest?.('td,th'), tr = cell?.parentNode, table = cell?.closest('table');
    if (!cell || !rte.contains(table)) return;
    const idx = [...tr.children].indexOf(cell), rows = [...table.rows];
    const wrapEl = table.closest('.table-wrap') && rte.contains(table.closest('.table-wrap')) ? table.closest('.table-wrap') : table;
    const put = c => { const r = document.createRange(); r.selectNodeContents(c); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); lastRange = r.cloneRange(); };
    const k = b.dataset.tb;
    if (k === 'row') {
      const nr = document.createElement('tr'); nr.innerHTML = '<td><br></td>'.repeat(Math.max(...rows.map(r => r.cells.length)));
      if (tr.parentNode.tagName === 'THEAD') { let tb = table.tBodies[0]; if (!tb) { tb = table.createTBody(); } tb.prepend(nr); } else tr.after(nr);
      put(nr.cells[Math.min(idx, nr.cells.length - 1)]);
    } else if (k === 'col') {
      rows.forEach(r => { const c = document.createElement(r.parentNode.tagName === 'THEAD' ? 'th' : 'td'); c.innerHTML = r.parentNode.tagName === 'THEAD' ? 'Cột mới' : '<br>'; const ref = r.cells[idx]; if (ref) ref.after(c); else r.append(c); });
      put(tr.cells[idx + 1]);
    } else if (k === 'delrow') {
      if (tr.parentNode.tagName === 'THEAD' || tr === rows[0]) return toast('Hàng tiêu đề không xoá được. Muốn bỏ cả bảng thì bấm Xoá bảng.', true);
      const near = tr.nextElementSibling || tr.previousElementSibling || rows[0]; tr.remove(); put(near.cells[Math.min(idx, near.cells.length - 1)]);
    } else if (k === 'delcol') {
      if (Math.max(...rows.map(r => r.cells.length)) <= 1) return toast('Bảng phải có ít nhất 1 cột. Muốn bỏ cả bảng thì bấm Xoá bảng.', true);
      rows.forEach(r => r.cells[idx]?.remove()); put(tr.cells[Math.max(0, idx - 1)]);
    } else if (k === 'del') {
      if (!confirm('Xoá cả bảng này?')) return;
      const p2 = document.createElement('p'); p2.innerHTML = '<br>'; wrapEl.replaceWith(p2); put(p2); $('#tbl-tools').hidden = true;
    }
    changed();
  });

  // ---- link
  const linkDlg = () => {
    const r = lastRange, a = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode)?.closest?.('a');
    const sel = a ? a.textContent : (r ? r.toString() : '');
    dialog(a ? 'Sửa link' : 'Chèn link', `<form class="form" id="dl-f">
      <label class="field"><span>Chữ hiển thị</span><input class="input" name="t" value="${esc(sel)}" placeholder="Ví dụ: Xem đội hình" maxlength="200"></label>
      <label class="field"><span>Đường link</span><input class="input" name="u" value="${esc(a?.getAttribute('href') || '')}" placeholder="https://… hoặc /comps/…" inputmode="url" autocapitalize="none" spellcheck="false" maxlength="300"></label>
      <div class="dlg-acts">${a ? '<button type="button" class="btn link danger" id="dl-rm">Bỏ link</button>' : ''}<button class="btn primary">${a ? 'Lưu link' : 'Chèn link'}</button></div></form>`, (d, close) => {
      const fm = $('#dl-f', d);
      if (!sel) setTimeout(() => fm.t.focus(), 40); else setTimeout(() => fm.u.focus(), 40);
      fm.onsubmit = e => {
        e.preventDefault();
        const u = cleanUrl(fm.u.value), t = fm.t.value.trim() || fm.u.value.trim();
        if (!u) return toast('Link phải bắt đầu bằng https:// hoặc / (trang trong web)', true);
        close(); restore();
        if (a) { const rr = document.createRange(); rr.selectNode(a); const s = getSelection(); s.removeAllRanges(); s.addRange(rr); }
        exec('insertHTML', `<a href="${esc(u)}">${esc(t)}</a>`);
      };
      if (a) $('#dl-rm', d).onclick = () => { close(); a.replaceWith(document.createTextNode(a.textContent)); changed(); };
    });
  };

  // ---- ảnh trong bài
  const putImg = (url, alt) => insertBlock(`<p><img src="${esc(url)}" alt="${esc(alt || '')}"></p>`);
  const imgDlg = () => dialog('Chèn ảnh', `<div class="form">
      <label class="btn primary big" id="im-pick">Chọn ảnh từ máy / điện thoại<input type="file" id="im-file" accept="image/png,image/jpeg,image/webp" hidden></label>
      <div class="or">hoặc dán link ảnh</div>
      <input class="input" id="im-url" placeholder="https://…" inputmode="url" autocapitalize="none" spellcheck="false">
      <label class="field"><span>Mô tả ảnh <small class="muted">(giúp Google hiểu ảnh, không bắt buộc)</small></span><input class="input" id="im-alt" maxlength="120" placeholder="Ví dụ: Đội hình Kha'Zix cuối trận"></label>
      <div class="dlg-acts"><button type="button" class="btn" id="im-ok">Chèn ảnh từ link</button></div>
      <small class="muted">Ảnh tự thu nhỏ và nén trước khi tải lên. Không dùng logo Riot.</small></div>`, (d, close) => {
    $('#im-file', d).onchange = async ev => {
      const file = ev.target.files[0]; if (!file) return;
      const pick = $('#im-pick', d); pick.classList.add('busy'); pick.firstChild.textContent = 'Đang tải ảnh lên…';
      try { const r = await uploadImage(file); close(); putImg(r.url, $('#im-alt', d).value); toast(`Đã chèn ảnh (${r.kb} KB)`); } catch (err) { toast(err.message, true); pick.classList.remove('busy'); pick.firstChild.textContent = 'Chọn ảnh từ máy / điện thoại'; }
    };
    $('#im-ok', d).onclick = () => { const u = cleanUrl($('#im-url', d).value); if (!u || !/^(https:\/\/|\/)/.test(u)) return toast('Link ảnh phải bắt đầu bằng https://', true); close(); putImg(u, $('#im-alt', d).value); };
  });

  // ---- chèn link tới đội hình / tướng
  const pickDlg = typ => {
    const list = typ === 'comp' ? S.comps.map(c => ({ id: c.id, name: c.name, href: `/comps/${c.id}/`, sub: c.tier ? `Hạng ${c.tier}` : '' }))
      : [...S.units].sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'vi')).map(u => ({ name: u.name, href: `/units/${u.slug || u.id}/`, sub: `${u.cost} vàng`, img: u.icon }));
    if (!list.length) return toast('Chưa có số liệu để chọn', true);
    dialog(typ === 'comp' ? 'Chèn đội hình' : 'Chèn tướng', `<input class="input" id="pk-q" placeholder="Tìm ${typ === 'comp' ? 'đội hình' : 'tướng'}…" autocapitalize="none">
      <div class="pick-list" id="pk-l">${list.map((x, i) => `<button type="button" data-i="${i}" data-n="${esc(slugify(x.name))}">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : ''}<b>${esc(x.name)}</b><small>${esc(x.sub)}</small></button>`).join('')}</div>
      ${typ === 'comp' ? `<label class="pk-mode"><input type="checkbox" id="pk-full" checked> Chèn khung đội hình đầy đủ (bàn cờ, đồ, Ấn, lên cấp…), số liệu tự cập nhật theo bản mới</label>` : ''}
      <small class="muted">${typ === 'comp' ? 'Bỏ chọn ô trên thì chèn thành link tới trang đội hình.' : 'Chèn thành link, bấm vào sẽ mở trang tướng trên web.'}</small>`, (d, close) => {
      $('#pk-q', d).oninput = e => { const q = slugify(e.target.value); $$('#pk-l button', d).forEach(b => b.hidden = !!q && !b.dataset.n.includes(q)); };
      $$('#pk-l button', d).forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; const full = typ === 'comp' && $('#pk-full', d)?.checked; close(); restore();
        exec('insertHTML', full ? `<p>[[doi-hinh:${esc(x.id)}]]</p><p><br></p>` : `<a href="${esc(x.href)}">${esc(x.name)}</a>&nbsp;`); });
    });
  };

  // ---- dán: chỉ giữ định dạng web hiểu (bỏ màu, font…); dán ảnh thì tải lên
  rte.addEventListener('paste', async e => {
    const cd = e.clipboardData; if (!cd) return;
    const file = [...cd.files].find(x => x.type.startsWith('image/'));
    e.preventDefault();
    if (file) { try { toast('Đang tải ảnh lên…'); const r = await uploadImage(file); putImg(r.url, ''); toast(`Đã chèn ảnh (${r.kb} KB)`); } catch (err) { toast(err.message, true); } return; }
    const html = cd.getData('text/html'), text = cd.getData('text/plain');
    const inCell = (() => { const r = curRange(); const at = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode); return !!at?.closest('td,th'); })();
    if (inCell || (!html && !/\n/.test(text) && !/^(#{1,4}\s|\|)/.test(text))) return exec('insertText', text.replace(/\s*\n\s*/g, ' '));
    const mdText = html ? htmlStringToMd(html) : (/^(#{1,4}\s|\||[-*]\s|\d+\.\s|>)/m.test(text) ? text : text.split(/\n/).map(s => s.trim()).filter(Boolean).join('\n\n'));
    exec('insertHTML', markdown(mdText).html.replace(/ id="[^"]*"/g, '').replace(/ (target|rel|loading)="[^"]*"/g, ''));
    tidy();
  });
  rte.addEventListener('drop', async e => {
    const file = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith('image/')); if (!file) return;
    e.preventDefault(); try { toast('Đang tải ảnh lên…'); const r = await uploadImage(file); putImg(r.url, ''); toast(`Đã chèn ảnh (${r.kb} KB)`); } catch (err) { toast(err.message, true); }
  });
  // trong bảng: Tab sang ô kế, Enter xuống hàng dưới (ô bảng không xuống dòng được); hết bảng thì tự thêm hàng
  rte.addEventListener('keydown', e => {
    if ((e.key !== 'Tab' && e.key !== 'Enter') || e.isComposing) return;
    const r = curRange(), at = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode);
    const cell = at?.closest?.('td,th'); if (!cell || !rte.contains(cell)) return;
    e.preventDefault();
    const table = cell.closest('table'), rows = [...table.rows], ri = rows.indexOf(cell.parentNode), ci = [...cell.parentNode.cells].indexOf(cell);
    const addRow = () => { const nr = document.createElement('tr'); nr.innerHTML = '<td><br></td>'.repeat(Math.max(...rows.map(x => x.cells.length))); (table.tBodies[0] || table.createTBody()).append(nr); changed(); return nr; };
    let next;
    if (e.key === 'Enter') next = (rows[ri + 1] || addRow()).cells[ci];
    else if (e.shiftKey) next = cell.previousElementSibling || rows[ri - 1]?.cells[rows[ri - 1].cells.length - 1];
    else next = cell.nextElementSibling || (rows[ri + 1] || addRow()).cells[0];
    if (!next) return;
    // ô còn chữ mẫu "Cột 1" thì chọn hết để gõ đè
    const rr = document.createRange(); rr.selectNodeContents(next); if (!/^Cột (\d+|mới)$/.test(next.textContent.trim())) rr.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(rr);
  });
  // bấm link trong khung soạn: không mở trang, mà hỏi sửa link
  rte.addEventListener('click', e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); const r = document.createRange(); r.selectNodeContents(a); lastRange = r; linkDlg(); } });

  // ---- ảnh bìa
  const coverShow = () => {
    const url = f.cover.value.trim(), ok = /^(https:\/\/|\/(?!\/))/.test(url);
    $('#cover-box').innerHTML = ok ? `<img src="${esc(url)}" alt="">` : `<span class="muted">${tIco('img')}Bấm để chọn ảnh bìa</span>`;
    $('#cover-clear').hidden = !ok;
  };
  coverShow();
  f.cover.addEventListener('input', coverShow);
  $('#cover-box').onclick = () => $('#cover-file').click();
  $('#cover-clear').onclick = () => { f.cover.value = ''; coverShow(); changed(); };
  $('#cover-file').onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
    const pick = $('#cover-pick'); pick.classList.add('busy');
    try { const r = await uploadImage(file, { crop: [1200, 630] }); f.cover.value = r.url; coverShow(); changed(); toast(`Đã tải ảnh bìa (${r.kb} KB)`); } catch (err) { toast(err.message, true); } finally { pick.classList.remove('busy'); }
  };

  // ---- lưu / đăng
  const save = (mode, btn) => busy(btn, async () => {
    const d = fields(), body = md();
    if (!d.title) { toast('Bạn chưa nhập tiêu đề', true); f.title.focus(); return; }
    if (mode === 'pub' && !body) { toast('Bài chưa có nội dung', true); rte.focus(); return; }
    if (mode === 'unpub' && !confirm('Gỡ bài khỏi web? Bài vẫn được giữ lại dạng bản nháp.')) return;
    let slug = slugify(d.slug || d.title);
    if (!slug) return toast('Tiêu đề cần có chữ hoặc số để tạo đường dẫn', true);
    if (p.isNew) { const base = slug; let n = 2; while (S.posts.some(x => x.slug === slug)) slug = `${base}-${n++}`; }
    const published = mode === 'pub' ? true : mode === 'unpub' ? false : !!p.published;
    const data = { ...d, slug, body, published, type: p.type };
    if (p.type === 'post') delete data.group; else delete data.category;
    try {
      const oldKey = key();
      const r = await api(`posts/${p.isNew ? slug : p.slug}`, { method: 'PUT', body: data });
      S.posts = [r.post, ...S.posts.filter(x => x.slug !== p.slug && x.slug !== r.post.slug)];
      localStorage.removeItem(oldKey);
      if (mode === 'pub') { S.edit = null; render(); window.scrollTo(0, 0); toast(p.published && !p.isNew ? 'Đã cập nhật. Web đổi sau 1–2 phút.' : 'Đã đăng! Bài hiện trên web sau 1–2 phút.'); return; }
      Object.assign(p, r.post); delete p.isNew; delete p._key;
      f.slug.value = p.slug; f.slug.dataset.touched = 1; slugShow();
      p._orig = snap(); localStorage.removeItem(key()); $('#autosave').textContent = '';
      head({ title: `Sửa ${kind}`, crumb: 'Bài viết & trang', acts: '<button type="button" class="btn" id="back">← Danh sách</button>' }); bindBack();
      pubUi(); toast(mode === 'unpub' ? 'Đã gỡ bài khỏi web' : 'Đã lưu nháp');
    } catch (err) { toast(err.message, true); }
  });
  f.onsubmit = e => e.preventDefault();
  const bindBack = () => { $('#back').onclick = () => { if (dirty() && !confirm('Bài có thay đổi chưa lưu. Vẫn về danh sách?\n(Bản soạn dở vẫn được giữ trên máy này.)')) return; S.edit = null; render(); window.scrollTo(0, 0); }; };
  bindBack();
}


// ---------- xếp vị trí tướng (bàn cờ 4 hàng × 7 ô). Dữ liệu trận của Riot không có vị trí nên phần này nhập tay.
const BROWS = 4, BCOLS = 7;
const unitOf = (c, id) => c.units.find(u => u.id === id) || S.units.find(u => u.id === id) || { id, name: id, cost: 1 };

// ---------- tài khoản của tôi: đổi mật khẩu + mã xác thực 2 lớp
function myAccount(el) {
  const me = S.me;
  el.innerHTML = `<div class="grid2">
    <section class="card"><div class="card-h"><h2>Mật khẩu</h2></div><div class="card-b">
      ${me.owner ? `<p>Bạn là <b>chủ web</b>. Tên đăng nhập và mật khẩu chủ web nằm trong Cloudflare (secret), chỉ đổi được trên máy tính bằng file <code>7-CAI-DAT-TRANG-ADMIN.bat</code> (chọn 1).</p>`
      : `<form id="pwf" class="stack">
        <label class="field"><span>Mật khẩu hiện tại</span><input class="input" type="password" name="old" autocomplete="current-password" required></label>
        <label class="field"><span>Mật khẩu mới</span><input class="input" type="password" name="pw" autocomplete="new-password" minlength="10" required></label>
        <label class="field"><span>Nhập lại mật khẩu mới</span><input class="input" type="password" name="pw2" autocomplete="new-password" minlength="10" required></label>
        <p class="hint">Ít nhất 10 ký tự, có cả chữ và số. Đổi xong sẽ phải đăng nhập lại.</p>
        <button class="btn primary">Đổi mật khẩu</button></form>`}
    </div></section>
    <section class="card"><div class="card-h"><h2>Xác thực 2 lớp</h2>${me.totp ? '<span class="status good">Đang bật</span>' : '<span class="status warn">Chưa bật</span>'}</div><div class="card-b" id="tf">
      ${me.totp ? `<p>Mỗi lần đăng nhập cần thêm mã 6 số trong ứng dụng Authenticator trên điện thoại.</p>
        <form id="tf-off" class="stack"><label class="field"><span>Nhập mã 6 số hiện tại để tắt</span><input class="input" name="code" inputmode="numeric" maxlength="7" required></label><button class="btn danger">Tắt xác thực 2 lớp</button></form>`
      : `<p>Bật để kẻ gian có lấy được mật khẩu cũng không vào được: mỗi lần đăng nhập cần thêm mã 6 số đổi liên tục trên điện thoại của bạn.</p>
        <button class="btn primary" id="tf-start">Bật xác thực 2 lớp</button>`}
    </div></section></div>`;
  const pwf = $('#pwf');
  if (pwf) pwf.onsubmit = e => { e.preventDefault(); busy(e.submitter || $('button', pwf), async () => {
    if (pwf.pw.value !== pwf.pw2.value) return toast('Hai lần nhập mật khẩu mới không khớp', true);
    try { await api('me/password', { method: 'PUT', body: { old: pwf.old.value, password: pwf.pw.value } }); loginView('Đã đổi mật khẩu. Đăng nhập lại bằng mật khẩu mới.'); } catch (err) { toast(err.message, true); }
  }); };
  const off = $('#tf-off');
  if (off) off.onsubmit = e => { e.preventDefault(); busy($('button', off), async () => {
    try { await api('me/2fa', { method: 'POST', body: { action: 'disable', code: off.code.value } }); loginView('Đã tắt xác thực 2 lớp. Đăng nhập lại.'); } catch (err) { toast(err.message, true); }
  }); };
  const st = $('#tf-start');
  if (st) st.onclick = () => busy(st, async () => {
    try {
      const r = await api('me/2fa', { method: 'POST', body: { action: 'start' } });
      const pretty = r.secret.match(/.{1,4}/g).join(' ');
      $('#tf').innerHTML = `<ol class="steps">
          <li>Cài <b>Google Authenticator</b> (hoặc Microsoft Authenticator, Authy) trên điện thoại.</li>
          <li>Trong ứng dụng bấm <b>+</b> › <b>Nhập khoá thiết lập</b> (Enter a setup key). Tên tài khoản: <b>${esc(NAME())} – ${esc(me.username)}</b>, khoá:</li>
        </ol>
        <div class="secret"><code id="sec">${esc(pretty)}</code><button class="btn sm" id="cp">Copy</button></div>
        <p class="hint">Đang mở trang này trên điện thoại có sẵn ứng dụng? <a href="${esc(r.uri)}">Bấm vào đây để thêm thẳng</a>. Loại mã: theo thời gian.</p>
        <form id="tf-ok" class="stack"><label class="field"><span>3. Nhập mã 6 số ứng dụng đang hiện</span><input class="input" name="code" inputmode="numeric" maxlength="7" required autofocus></label>
        <button class="btn primary">Xác nhận và bật</button></form>
        <p class="hint">Mất điện thoại: ${me.owner ? 'chạy 7-CAI-DAT-TRANG-ADMIN.bat (chọn 2) để tắt.' : 'nhờ chủ web tắt giúp trong mục Biên tập viên.'}</p>`;
      $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(r.secret); toast('Đã copy khoá'); } catch { toast('Không copy được, hãy chép tay', true); } };
      const ok = $('#tf-ok');
      ok.onsubmit = e => { e.preventDefault(); busy($('button', ok), async () => {
        try { await api('me/2fa', { method: 'POST', body: { action: 'confirm', code: ok.code.value } }); loginView('Đã bật xác thực 2 lớp. Đăng nhập lại (sẽ hỏi mã 6 số).'); } catch (err) { toast(err.message, true); }
      }); };
    } catch (err) { toast(err.message, true); }
  });
}

// ---------- biên tập viên (chỉ chủ web)
async function usersView(el) {
  el.innerHTML = '<section class="card"><div class="empty">Đang tải…</div></section>';
  let data;
  try { data = await api('users'); } catch (err) { el.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
  const P = data.permNames || S.permNames;
  const users = data.users.sort((a, b) => a.username.localeCompare(b.username));
  const genPw = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint32Array(14)); return [...r].map(x => a[x % a.length]).join('') + (r[0] % 10); };
  const form = (u = null) => `<form class="card" id="uf"><div class="card-h"><h2>${u ? `Sửa: ${esc(u.username)}` : 'Tạo tài khoản biên tập viên'}</h2></div><div class="card-b stack">
      <div class="grid2"><label class="field"><span>Tên đăng nhập</span><input class="input" name="username" value="${esc(u?.username || '')}" ${u ? 'readonly' : ''} pattern="[a-z0-9][a-z0-9._-]{2,31}" maxlength="32" required placeholder="vd: buffalo"></label>
      <label class="field"><span>Tên hiển thị (ghi dưới bài hướng dẫn)</span><input class="input" name="name" value="${esc(u?.name || '')}" maxlength="60" required placeholder="vd: Buffalo TFT"></label></div>
      <div class="field"><span>Được phép</span>${Object.entries(P).map(([k, l]) => `<label class="check"><input type="checkbox" name="perm" value="${k}" ${(u ? u.perms.includes(k) : k === 'comps') ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      <label class="field"><span>${u ? 'Mật khẩu mới (để trống = giữ nguyên)' : 'Mật khẩu'}</span><div class="row"><input class="input" name="password" autocomplete="new-password" ${u ? '' : 'required'} minlength="10" placeholder="ít nhất 10 ký tự, có chữ và số"><button type="button" class="btn" id="gen">Tạo ngẫu nhiên</button></div></label>
      ${u ? `<label class="check"><input type="checkbox" name="disabled" ${u.disabled ? 'checked' : ''}> Khoá tài khoản (đăng xuất ngay, không đăng nhập được)</label>
        ${u.totp ? '<label class="check"><input type="checkbox" name="reset2fa"> Tắt xác thực 2 lớp của người này (khi họ mất điện thoại)</label>' : ''}` : ''}
      <p class="hint">Gửi tên đăng nhập + mật khẩu cho người đó qua kênh riêng (Zalo, Messenger…), dặn họ đổi mật khẩu và bật xác thực 2 lớp ở "Tài khoản của tôi".</p>
    </div><div class="card-f">${u ? '<button type="button" class="btn link danger" id="udel">Xoá tài khoản</button>' : ''}<span style="flex:1"></span>${u ? '<button type="button" class="btn" id="ucancel">Huỷ</button>' : ''}<button class="btn primary">${u ? 'Lưu' : 'Tạo tài khoản'}</button></div></form>`;
  const draw = (edit = null) => {
    el.innerHTML = `<section class="card"><div class="card-h"><h2>Tài khoản biên tập (${users.length})</h2></div>
      ${users.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tên đăng nhập</th><th>Tên hiển thị</th><th>Quyền</th><th>2 lớp</th><th>Đăng nhập gần nhất</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr${u.disabled ? ' class="muted"' : ''}><td><b>${esc(u.username)}</b>${u.disabled ? ' <span class="status bad">Đã khoá</span>' : ''}</td><td>${esc(u.name)}</td><td>${u.perms.map(k => `<span class="pill">${esc((P[k] || k).split(',')[0])}</span>`).join(' ') || '<span class="muted">Không</span>'}</td><td>${u.totp ? '✓' : '–'}</td><td>${u.lastLogin ? ago(Date.parse(u.lastLogin)) : 'Chưa'}</td><td><button class="btn sm" data-e="${esc(u.username)}">Sửa</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">Chưa có biên tập viên nào.</div>'}</section>
      <div style="height:16px"></div>${form(edit)}`;
    $$('[data-e]', el).forEach(b => b.onclick = () => draw(users.find(u => u.username === b.dataset.e)));
    if ($('#ucancel')) $('#ucancel').onclick = () => draw();
    $('#gen').onclick = () => { const f = $('#uf'); f.password.value = genPw(); f.password.type = 'text'; };
    if ($('#udel')) $('#udel').onclick = async () => {
      if (!confirm(`Xoá tài khoản "${edit.username}"? Người này sẽ không đăng nhập được nữa. Bài họ đã viết vẫn giữ.`)) return;
      try { await api(`users/${encodeURIComponent(edit.username)}`, { method: 'DELETE' }); toast('Đã xoá'); usersView(el); } catch (err) { toast(err.message, true); }
    };
    $('#uf').onsubmit = e => { e.preventDefault(); const f = e.target; busy($('.card-f .primary', f), async () => {
      const body = { name: f.name.value, perms: $$('input[name=perm]:checked', f).map(x => x.value), password: f.password.value || undefined, disabled: !!f.disabled?.checked, reset2fa: !!f.reset2fa?.checked };
      try {
        await api(`users/${encodeURIComponent(f.username.value.trim().toLowerCase())}`, { method: 'PUT', body });
        toast(edit ? 'Đã lưu' : `Đã tạo tài khoản ${f.username.value}`);
        usersView(el);
      } catch (err) { toast(err.message, true); }
    }); };
  };
  draw();
}

// ---------- nhật ký (chỉ chủ web)
async function auditView(el) {
  el.innerHTML = '<section class="card"><div class="empty">Đang tải…</div></section>';
  try {
    const { audit } = await api('audit');
    el.innerHTML = `<section class="card">${audit.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Lúc</th><th>Tài khoản</th><th>Thao tác</th><th>Chi tiết</th><th>IP</th></tr></thead><tbody>
      ${audit.map(a => `<tr><td class="nowrap">${esc(new Date(a.t).toLocaleString('vi-VN'))}</td><td><b>${esc(a.u)}</b></td><td>${esc(a.a)}</td><td class="muted">${esc(a.d || '')}</td><td class="muted">${esc(a.ip || '')}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Chưa có thao tác nào.</div>'}</section>`;
  } catch (err) { el.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}

// ---------- hướng dẫn đội hình (giống phần viết tay của metatft.gg)
// Gợi ý lõi soạn sẵn (chưa lưu): lõi riêng của tướng trong đội + lõi mang tên tộc hệ chính (Vòng Tròn, Vương Miện…)
// và thứ tự nâng cấp theo lối chơi. Ban biên tập đọc lại, sửa rồi mới bấm Lưu.
function augDraft(c, AUGS) {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const has = (a, name) => new RegExp(`(^|[^\\p{L}])${esc(name)}([^\\p{L}]|$)`, 'iu').test(`${a.name} ${a.desc || ''}`);
  const heroOf = uid => AUGS.find(a => a.id.toLowerCase() === `${String(uid).toLowerCase()}_heroaugment`);
  const carry = c.units.find(u => u.carry);
  // chỉ lõi riêng của chính chủ lực; lõi riêng của tướng phụ (vd. Sett trong đội Aphelios) không hợp đội này
  const heroes = carry && heroOf(carry.id) ? [heroOf(carry.id)] : [];
  const traits = [...(c.main ? [c.main] : []), ...c.traits.filter(t => t.style >= 2 && t.id !== c.main?.id)].slice(0, 3);
  const score = a => (/Crown|Circlet/i.test(a.id) ? 0 : /PrismaticTour/i.test(a.id) ? 2 : 1);
  const traitAugs = [];
  for (const t of traits) {
    const list = AUGS.filter(a => !/_HeroAugment$/i.test(a.id) && has(a, t.name)).sort((a, b) => score(a) - score(b)).slice(0, t === traits[0] ? 3 : 2);
    for (const a of list) if (!traitAugs.includes(a)) traitAugs.push(a);
  }
  const augs = [...heroes, ...traitAugs].slice(0, 6);
  const type = c.style?.type;
  const prio = type === 'reroll' ? ['combat', 'kinh-te', 'trang-bi'] : type === 'fast9' ? ['kinh-te', 'trang-bi', 'combat'] : type === 'fast8' ? ['kinh-te', 'combat', 'trang-bi'] : ['trang-bi', 'combat', 'kinh-te'];
  // Lõi chủ đạo chỉ là lõi riêng của tướng (đội hình đánh theo lõi đó); lõi tộc hệ để ở Lõi nên chọn
  const core = heroes[0] || null;
  const tn = traits.map(t => `**${t.name}**`).join(', ');
  const note = type === 'reroll'
    ? `Đội reroll: ưu tiên lõi Combat để giữ máu khi lăn ${carry ? `**${carry.name}**` : 'chủ lực'} 3 sao, sau đó lõi kinh tế để có vàng roll.${tn ? ` Lõi tộc hệ ${tn} là lựa chọn tốt khi gặp.` : ''}`
    : type === 'fast9' || type === 'fast8'
      ? `Đội lên cấp ${type === 'fast9' ? 9 : 8}: lấy 1–2 lõi kinh tế để lên cấp sớm tìm ${carry ? `**${carry.name}**` : 'chủ lực'}.${tn ? ` Gặp lõi tộc hệ ${tn} thì ưu tiên.` : ''}`
      : `Ưu tiên lõi trang bị cho ${carry ? `**${carry.name}**` : 'chủ lực'}.${tn ? ` Lõi tộc hệ ${tn} hợp với đội này.` : ''}`;
  return { augs: augs.map(a => a.id), coreAug: core?.id || null, prio, augNote: note };
}

function guidesView(el) {
  if (!S.comps.length) { el.innerHTML = '<section class="card"><div class="empty">Chưa có đội hình nào trong số liệu.</div></section>'; return; }
  const G = S.guides || {};
  if (!S.comps.some(c => c.key === S.gsel)) S.gsel = S.comps[0].key;
  const c = S.comps.find(x => x.key === S.gsel);
  const g = G[c.key] || {};
  let early = [...(g.early || [])];
  const md = k => esc(g[k]?.md || '');
  const others = S.units.filter(u => !c.units.some(x => x.id === u.id) && u.cost).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'vi'));
  const PR = [['kinh-te', 'Kinh Tế'], ['trang-bi', 'Trang Bị'], ['combat', 'Combat']];
  const prio = g.prio || [];
  el.innerHTML = `<div class="bd-wrap">
    <section class="card bd-list"><div class="toolbar"><input class="input" id="gq" placeholder="Lọc đội hình"></div>
      <div class="bd-items">${S.comps.map(x => `<button data-k="${esc(x.key)}" data-n="${esc(slugify((G[x.key]?.name || '') + ' ' + x.name))}" class="${x.key === c.key ? 'on' : ''}">${x.tier ? `<span class="tier ${esc(x.tier)}">${esc(x.tier)}</span>` : ''}<b>${esc(G[x.key]?.name || x.name)}</b>${x.editor ? '<span class="status">Tự soạn</span>' : ''}${G[x.key] ? '<span class="status good">Đã viết</span>' : ''}</button>`).join('')}</div></section>
    <section class="card"><div class="card-h"><h2>${esc(c.name)}</h2>${G[c.key] ? `<span class="muted">Lưu ${ago(Date.parse(G[c.key].updatedAt))}</span>` : '<span class="status warn">Chưa viết</span>'}</div>
      <div class="card-b gd-form">
        ${styleSection(c)}
        <div class="gd-draftbar"><div><b>Gợi ý lõi soạn sẵn</b><small>Điền lõi chủ đạo, lõi nên chọn, thứ tự nâng cấp và ghi chú lõi theo tướng, tộc hệ và lối chơi của đội. Chưa lưu cho tới khi bạn bấm Lưu.</small></div><button type="button" class="btn" id="g-draft">Điền gợi ý</button></div>
        <label class="field"><span>Tên hiển thị <small class="muted">(để trống = tên tự đặt "${esc(c.name)}")</small></span><input class="input" id="g-name" maxlength="80" value="${esc(g.name || '')}" placeholder="Ví dụ: Zeri Exodia"></label>
        <div class="field"><span>Tướng đầu trận <small class="muted">(bấm để chọn, tối đa 8, theo thứ tự bấm)</small></span>
          <div class="bd-units" id="g-early"></div>
          <select class="select" id="g-other" style="margin-top:8px"><option value="">Thêm tướng khác…</option>${others.map(u => `<option value="${esc(u.id)}">${u.cost} vàng · ${esc(u.name)}</option>`).join('')}</select></div>
        <label class="field"><span>Điều kiện chơi</span><textarea class="textarea" id="g-cond" rows="3" maxlength="3000" placeholder="Ví dụ: Form def đầu trận khoẻ, chuỗi thắng và đồ đẹp cho **Zeri**.">${md('cond')}</textarea></label>
        <label class="field"><span>Mẹo mở khoá</span><textarea class="textarea" id="g-unlock" rows="3" maxlength="3000" placeholder="Ví dụ: Lên cấp 9 kẹp Gragas + một tướng Heartsteel để mở khoá **Smeech**.">${md('unlock')}</textarea></label>
        <div class="field"><span>Nâng cấp ưu tiên <small class="muted">(thứ tự chọn lõi)</small></span>
          <div class="gd-prio-pick">${[0, 1, 2].map(i => `<select class="select" data-p="${i}"><option value="">—</option>${PR.map(([k, l]) => `<option value="${k}"${prio[i] === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`).join('<span>→</span>')}</div>
          <textarea class="textarea" id="g-prioNote" rows="2" maxlength="3000" placeholder="Ví dụ: 3 lõi kinh tế áp dụng cho bài này." style="margin-top:8px">${md('prioNote')}</textarea></div>
        <div class="field"><span>Lõi chủ đạo <small class="muted">(chỉ chọn lõi riêng của tướng, ví dụ Cứu Hộ Sẵn Sàng của Renekton. Đội hình sẽ mang tên lõi và hiện ở tab "Lõi". Lõi Vòng Tròn / Vương Miện để ở Lõi nên chọn)</small></span>
          <div class="gd-aug-picked" id="g-core"></div>
          <input class="input" id="g-coreq" placeholder="Gõ tên lõi chủ đạo, ví dụ: cứu hộ, cú chốt…" autocomplete="off" style="margin-top:8px">
          <div class="gd-aug-res" id="g-coreres"></div></div>
        <div class="field"><span>Lõi nên chọn <small class="muted">(tối đa 8, theo thứ tự bấm — hiện ở hướng dẫn và trang từng lõi)</small></span>
          <div class="gd-aug-picked" id="g-augs"></div>
          <input class="input" id="g-augq" placeholder="Gõ tên lõi để tìm, ví dụ: vương miện, hiếm…" autocomplete="off" style="margin-top:8px">
          <div class="gd-aug-res" id="g-augres"></div>
          <textarea class="textarea" id="g-augNote" rows="2" maxlength="3000" placeholder="Ví dụ: Ưu tiên lõi kinh tế ở 2-1, lõi Vương Miện Jazz nếu có." style="margin-top:8px">${md('augNote')}</textarea></div>
        <label class="field"><span>Ghi chú trang bị <small class="muted">(hiện dưới Phân Tích Trang Bị)</small></span><textarea class="textarea" id="g-itemNote" rows="4" maxlength="3000" placeholder="Ví dụ: **Zeri** cần Ngọn Giáo Shojin và Vô Cực Kiếm. Không nên cầm Cuồng Đao Guinsoo.">${md('itemNote')}</textarea></label>
        <label class="field"><span>Mẹo bổ sung</span><textarea class="textarea" id="g-tips" rows="4" maxlength="3000">${md('tips')}</textarea></label>
        <p class="hint">Viết **chữ đậm** để tô màu tên tướng/trang bị. Xuống dòng hai lần để tách đoạn, bắt đầu dòng bằng "- " để làm danh sách. Lưu xong, trang đội hình cập nhật sau 1–2 phút.</p>
      </div>
      <div class="card-f"><button class="btn link danger" id="g-del" ${G[c.key] ? '' : 'disabled'}>Xoá hướng dẫn</button><span style="flex:1"></span><a class="btn" href="/comps/${esc(c.id)}/" target="_blank" rel="noopener">Xem trang</a><button class="btn primary" id="g-save">Lưu</button></div></section></div>`;
  const drawEarly = () => {
    const pool = [...c.units, ...early.filter(id => !c.units.some(u => u.id === id)).map(id => unitOf(c, id))];
    $('#g-early').innerHTML = pool.map(u => { const k = early.indexOf(u.id); return `<button type="button" class="bd-u cost-${u.cost}${k >= 0 ? ' pick' : ''}" data-u="${esc(u.id)}">${u.icon ? `<img src="${esc(u.icon)}" alt="">` : ''}<span>${k >= 0 ? `${k + 1}. ` : ''}${esc(u.name)}</span></button>`; }).join('');
  };
  drawEarly();
  // Lõi nên chọn
  let augs = [...(g.augs || [])];
  const AUG = Object.fromEntries((S.augments || []).map(a => [a.id, a]));
  const augIc = a => (a?.icon ? `<img src="${esc(a.icon)}" alt="">` : '');
  const drawAugs = () => {
    $('#g-augs').innerHTML = augs.length ? augs.map((id, i) => `<button type="button" class="bd-u pick" data-rm="${esc(id)}" title="Bấm để bỏ">${augIc(AUG[id])}<span>${i + 1}. ${esc(AUG[id]?.name || id)} ✕</span></button>`).join('') : '<span class="muted">Chưa chọn lõi nào.</span>';
  };
  const searchAugs = () => {
    const q = slugify($('#g-augq').value);
    const res = q ? (S.augments || []).filter(a => !augs.includes(a.id) && slugify(a.name + ' ' + (a.desc || '')).includes(q)).slice(0, 12) : [];
    $('#g-augres').innerHTML = res.map(a => `<button type="button" class="bd-u" data-add="${esc(a.id)}" title="${esc(a.desc || '')}">${augIc(a)}<span>${esc(a.name)}</span></button>`).join('');
  };
  drawAugs();
  // Lõi chủ đạo: gợi ý trước các lõi riêng của tướng trong đội (mã DA_<Tướng>19_HeroAugment)
  let coreAug = g.coreAug || null;
  const heroOf = uid => (S.augments || []).find(a => a.id.toLowerCase() === `${String(uid).toLowerCase()}_heroaugment`);
  // chỉ gợi ý lõi riêng của chính chủ lực (đội hình đánh theo lõi phải lấy tướng đó làm chủ lực)
  const heroSugs = [...new Set(c.units.filter(u => u.carry).map(u => heroOf(u.id)).filter(Boolean))];
  const drawCore = () => {
    const a = coreAug && AUG[coreAug];
    $('#g-core').innerHTML = coreAug ? `<button type="button" class="bd-u pick" data-core-rm title="Bấm để bỏ">${augIc(a)}<span>★ ${esc(a?.name || coreAug)} ✕</span></button>`
      : (heroSugs.length ? `<span class="muted">Gợi ý lõi riêng của chủ lực:</span>${heroSugs.map(x => `<button type="button" class="bd-u" data-core="${esc(x.id)}" title="${esc(x.desc || '')}">${augIc(x)}<span>${esc(x.name)}</span></button>`).join('')}` : '<span class="muted">Không phải đội hình đánh theo lõi.</span>');
  };
  const searchCore = () => {
    const q = slugify($('#g-coreq').value);
    const res = q ? (S.augments || []).filter(a => a.id !== coreAug && slugify(a.name + ' ' + (a.desc || '')).includes(q)).slice(0, 10) : [];
    $('#g-coreres').innerHTML = res.map(a => `<button type="button" class="bd-u" data-core="${esc(a.id)}" title="${esc(a.desc || '')}">${augIc(a)}<span>${esc(a.name)}</span></button>`).join('');
  };
  drawCore();
  $('#g-coreq').oninput = searchCore;
  const pickCore = e => {
    const b = e.target.closest('[data-core],[data-core-rm]'); if (!b) return;
    coreAug = b.hasAttribute('data-core-rm') ? null : b.dataset.core; $('#g-coreq').value = ''; searchCore(); drawCore();
  };
  $('#g-core').onclick = pickCore; $('#g-coreres').onclick = pickCore;
  if (!(S.augments || []).length) $('#g-augq').placeholder = 'Chưa có danh sách lõi — chạy cập nhật dữ liệu rồi tải lại trang.';
  $('#g-augq').oninput = searchAugs;
  $('#g-augres').onclick = e => { const b = e.target.closest('[data-add]'); if (!b || augs.length >= 8) return; augs.push(b.dataset.add); drawAugs(); searchAugs(); };
  $('#g-augs').onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; augs = augs.filter(x => x !== b.dataset.rm); drawAugs(); searchAugs(); };
  $('#g-early').onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; const id = b.dataset.u; early = early.includes(id) ? early.filter(x => x !== id) : early.length < 8 ? [...early, id] : early; drawEarly(); };
  $('#g-other').onchange = e => { const id = e.target.value; if (id && !early.includes(id) && early.length < 8) early.push(id); e.target.value = ''; drawEarly(); };
  $('#g-draft').onclick = () => {
    const d = augDraft(c, S.augments || []);
    if (!d.augs.length && !d.coreAug) toast('Đội này chưa có lõi riêng theo tướng hoặc tộc hệ. Đã điền thứ tự nâng cấp và ghi chú, hãy tự chọn lõi chung.');
    for (const id of d.augs) if (!augs.includes(id) && augs.length < 8) augs.push(id);
    if (!coreAug && d.coreAug) coreAug = d.coreAug;
    $$('.gd-prio-pick select').forEach((x, i) => { if (!x.value) x.value = d.prio[i] || ''; });
    if (!$('#g-augNote').value.trim()) $('#g-augNote').value = d.augNote;
    drawAugs(); drawCore();
    if (d.augs.length) toast('Đã điền gợi ý. Đọc lại, bỏ lõi không hợp rồi bấm Lưu.');
    $('#g-core').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  $('#g-save').onclick = e => busy(e.currentTarget, async () => {
    const body = { key: c.key, name: $('#g-name').value, early, augs, coreAug, prio: $$('.gd-prio-pick select').map(x => x.value).filter(Boolean) };
    for (const k of ['cond', 'unlock', 'prioNote', 'itemNote', 'tips', 'augNote']) body[k] = $(`#g-${k}`).value;
    try { const r = await api('guide', { method: 'PUT', body }); S.guides = r.guides; toast('Đã lưu. Trang đội hình cập nhật sau 1–2 phút.'); render(); }
    catch (err) { toast(err.message, true); }
  });
  $('#g-del').onclick = async () => {
    if (!confirm(`Xoá hướng dẫn của "${c.name}"?`)) return;
    try { const r = await api(`guide?key=${encodeURIComponent(c.key)}`, { method: 'DELETE' }); S.guides = r.guides; toast('Đã xoá'); render(); } catch (err) { toast(err.message, true); }
  };
  styleWire(c);
  $$('.bd-items button', el).forEach(b => b.onclick = () => { S.gsel = b.dataset.k; render(); mobileFocus(); });
  $('#gq').oninput = ev => { const q = slugify(ev.target.value); $$('.bd-items button', el).forEach(b => { b.hidden = !!q && !b.dataset.n.includes(q); }); };
}

// ---------- gợi ý đội hình cho từng lõi (trên web: mục "Đội Hình Nên Chọn Lõi Này")
// Tự động: đội hình có tộc hệ / tướng mà chính lõi nhắc tới. Ở đây ban biên tập thêm đội tay, bỏ bớt hoặc tắt tự động.
function augPickView(el) {
  const P = S.augpicks || {};
  const augs = (S.augments || []).filter(a => a.id);
  const AU = Object.fromEntries(augs.map(a => [a.id, a]));
  const lk = { units: S.units, traits: S.traits || [], items: S.items || [] };
  const guidePicks = id => S.comps.filter(c => S.guides?.[c.key]?.coreAug === id || (S.guides?.[c.key]?.augs || []).includes(id));
  const autoFor = (a, add) => {
    const skip = new Set([...guidePicks(a.id).map(c => c.key), ...add]);
    // đội hình đánh theo lõi riêng của tướng khác thì không gợi ý cho lõi này
    const need = c => { const k = S.guides?.[c.key]?.coreAug; return k && /_HeroAugment$/i.test(k) ? k : null; };
    return augComps(a, S.comps, lk, 12).list.filter(x => !skip.has(x.c.key) && (!need(x.c) || need(x.c) === a.id));
  };
  const order = a => (P[a.id] ? 0 : 1);
  const list = [...augs].sort((a, b) => order(a) - order(b) || String(a.name).localeCompare(String(b.name), 'vi'));
  if (!AU[S.asel]) S.asel = list[0]?.id || null;
  const a = AU[S.asel];
  const icon = x => (x?.icon ? `<img src="${esc(x.icon)}" alt="" loading="lazy">` : '');
  const cIcon = c => icon(S.units.find(u => u.id === c.carry));
  el.innerHTML = `<div class="bd-wrap ap-wrap">
    <section class="card bd-list"><div class="toolbar"><input class="input" id="apq" placeholder="Tìm lõi theo tên hoặc hiệu ứng"></div>
      <div class="bd-items">${list.map(x => `<button data-id="${esc(x.id)}" data-n="${esc(slugify(x.name + ' ' + (x.desc || '')))}" class="${x.id === S.asel ? 'on' : ''}">${icon(x)}<b>${esc(x.name)}</b>${P[x.id] ? '<span class="status good">Đã chỉnh</span>' : ''}</button>`).join('') || '<p class="muted" style="padding:8px 10px;margin:0">Chưa có dữ liệu lõi.</p>'}</div></section>
    <section class="card" id="ap-card"></section></div>`;
  $$('.bd-items button', el).forEach(b => b.onclick = () => { S.asel = b.dataset.id; S.adraft = null; render(); mobileFocus(); });
  $('#apq').oninput = ev => { const q = slugify(ev.target.value); $$('.bd-items button', el).forEach(b => { b.hidden = !!q && !b.dataset.n.includes(q); }); };
  if (!a) return;
  const saved = P[a.id] || {};
  const d = S.adraft && S.adraft.for === a.id ? S.adraft : (S.adraft = { for: a.id, add: [...(saved.add || [])], hide: [...(saved.hide || [])], off: !!saved.off });
  const card = $('#ap-card');
  const draw = () => {
    const byKey = Object.fromEntries(S.comps.map(c => [c.key, c]));
    const gp = guidePicks(a.id);
    const auto = autoFor(a, d.add);
    const t = augTargets(a, lk);
    const hero = t.hero && S.units.find(u => u.id === t.hero);
    const found = hero ? [`lõi riêng của ${hero.name}`] : [...t.traits.map(x => x.name), ...t.units.map(x => x.name)];
    const row = (c, acts, extra = '') => `<div class="ap-row${extra}"><span class="ap-c">${cIcon(c)}<b>${esc(c.name)}</b><span class="tier ${esc(c.tier)}">${esc(c.tier)}</span>${c.editor ? '<small class="muted">Tự soạn</small>' : ''}</span>${acts}</div>`;
    card.innerHTML = `<div class="card-h"><h2>${esc(a.name)}</h2>${P[a.id] ? `<span class="muted">Lưu ${ago(Date.parse(P[a.id].updatedAt))}${P[a.id].by ? ` · ${esc(P[a.id].by)}` : ''}</span>` : '<span class="muted">Đang để tự động</span>'}</div>
      <div class="card-b ap-form">
        <div class="ap-aug">${icon(a)}<p>${esc(String(a.desc || 'Lõi này chưa có mô tả.').replace(/\\n/g, ' '))}</p></div>
        <p class="hint">${found.length ? `Máy đọc được trong lõi: <b>${found.map(esc).join(', ')}</b>.` : 'Lõi này không nhắc tộc hệ hay tướng nào nên không có gợi ý tự động. Web ghi lõi hợp với hầu hết đội hình, hoặc hiện các đội bạn thêm tay bên dưới.'} Gợi ý tự động chỉ dựa vào chữ trong lõi, không phải tỉ lệ thắng (Riot không cho số liệu lõi).</p>
        <div class="field"><span>Ban biên tập chọn <small class="muted">(đứng đầu trên web)</small></span>
          <div class="ap-list">${d.add.map(k => byKey[k] ? row(byKey[k], `<button type="button" class="btn sm" data-unadd="${esc(k)}">Bỏ</button>`) : '').join('')}
          ${gp.map(c => row(c, '<small class="muted ap-src">Từ Hướng dẫn đội hình</small>')).join('')}
          ${!d.add.length && !gp.length ? '<p class="muted" style="margin:0">Chưa có. Thêm bên dưới hoặc chọn lõi trong Hướng dẫn đội hình.</p>' : ''}</div>
          <div class="ap-addbar"><input class="input" id="ap-cq" placeholder="Tìm đội hình để thêm…" autocomplete="off"></div><div class="ap-res" id="ap-res"></div></div>
        <div class="field"><span>Gợi ý tự động</span>
          <label class="ap-off"><input type="checkbox" id="ap-off" ${d.off ? 'checked' : ''}> Tắt gợi ý tự động cho lõi này</label>
          <div class="ap-list${d.off ? ' dim' : ''}">${auto.length ? auto.slice(0, 8).map(x => {
            const hid = d.hide.includes(x.c.key);
            return row(x.c, `<small class="muted ap-why">${x.why.map(esc).join(' · ')}</small><button type="button" class="btn sm" data-hide="${esc(x.c.key)}">${hid ? 'Hiện lại' : 'Ẩn'}</button>`, hid ? ' off' : '');
          }).join('') : '<p class="muted" style="margin:0">Không có đội hình nào khớp.</p>'}</div>
          ${auto.length > 6 ? '<p class="hint" style="margin:6px 0 0">Web hiện tối đa 6 đội đầu tiên chưa bị ẩn.</p>' : ''}</div>
      </div>
      <div class="card-f"><button class="btn link" id="ap-reset" ${P[a.id] ? '' : 'disabled'}>Về tự động</button><span style="flex:1"></span><a class="btn" href="/augments/${esc(a.slug)}/" target="_blank" rel="noopener">Xem trên web</a><button class="btn primary" id="ap-save">Lưu</button></div>`;
    const res = () => {
      const q = slugify($('#ap-cq').value);
      const taken = new Set([...d.add, ...gp.map(c => c.key)]);
      const r = q ? S.comps.filter(c => !taken.has(c.key) && slugify(c.name).includes(q)).slice(0, 8) : [];
      $('#ap-res').innerHTML = r.map(c => `<button type="button" class="bd-u" data-add="${esc(c.key)}">${cIcon(c)}<span>${esc(c.name)} +</span></button>`).join('');
    };
    $('#ap-cq').oninput = res;
    $('#ap-res').onclick = e => { const b = e.target.closest('[data-add]'); if (!b || d.add.length >= 12) return; d.add.push(b.dataset.add); d.hide = d.hide.filter(k => k !== b.dataset.add); draw(); };
    card.onclick = e => {
      const u = e.target.closest('[data-unadd]'); if (u) { d.add = d.add.filter(k => k !== u.dataset.unadd); draw(); return; }
      const h = e.target.closest('[data-hide]'); if (h) { const k = h.dataset.hide; d.hide = d.hide.includes(k) ? d.hide.filter(x => x !== k) : [...d.hide, k]; draw(); }
    };
    $('#ap-off').onchange = e => { d.off = e.target.checked; draw(); };
    $('#ap-save').onclick = async () => {
      try { const r = await api('augpick', { method: 'PUT', body: { aug: a.id, add: d.add, hide: d.hide, off: d.off } }); S.augpicks = r.augpicks; S.adraft = null; toast('Đã lưu. Web cập nhật sau 1–2 phút.'); render(); }
      catch (err) { toast(err.message, true); }
    };
    $('#ap-reset').onclick = async () => {
      try { const r = await api(`augpick?aug=${encodeURIComponent(a.id)}`, { method: 'DELETE' }); S.augpicks = r.augpicks; S.adraft = null; toast('Lõi này đã về gợi ý tự động'); render(); }
      catch (err) { toast(err.message, true); }
    };
  };
  draw();
}

// ---------- đội hình tự soạn (không có số liệu trận; hiện trên web cạnh đội hình từ số liệu)
const LK = () => ({ unitById: Object.fromEntries(S.units.map(u => [u.id, u])), traitById: Object.fromEntries((S.traits || []).map(t => [t.id, t])), itemById: Object.fromEntries((S.items || []).map(i => [i.id, i])) });
// Danh sách đội hình cho các mục Hướng dẫn / Xếp vị trí: đội hình từ số liệu + đội hình tự soạn
function rebuildComps() {
  const lk = LK();
  const ids = new Set(S.dataComps.map(c => c.id));
  const customs = Object.values(S.custom || {}).map(d => { try { return buildCustom(d, lk); } catch { return null; } }).filter(Boolean);
  for (const c of customs) if (ids.has(c.id)) c.id = `${c.id}-bien-tap`; // giống trên web: không trùng đường dẫn đội hình từ số liệu
  S.comps = [...S.dataComps.map(c => applyStyle(structuredClone(c), S.styles?.[c.key])), ...customs];
}
const ITEM_OK = it => ['completed', 'emblem', 'artifact', 'radiant'].includes(it.type) && !it.catalog;
const uIcon = u => (u?.icon ? `<img src="${esc(u.icon)}" alt="" loading="lazy">` : '');
function customView(el) {
  const C = S.custom || {};
  const list = Object.values(C).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || String(a.name).localeCompare(String(b.name), 'vi'));
  if (S.csel !== 'new' && !C[S.csel]) S.csel = list[0]?.id || 'new';
  const saved = S.csel === 'new' ? null : C[S.csel];
  const lk = LK();
  // bản đang soạn (chưa lưu)
  const d = S.cdraft && S.cdraft.for === S.csel ? S.cdraft : (S.cdraft = {
    for: S.csel, id: saved?.id || null, name: saved?.name || '', tier: saved?.tier || 'A', style: { pick: 'fast8', level: 7, ...(saved?.style || {}) },
    units: structuredClone(saved?.units || []), main: saved?.main || '',
  });
  let itemFor = null, costF = 0;
  el.innerHTML = `<div class="bd-wrap ce-wrap">
    <section class="card bd-list"><div class="toolbar"><button class="btn primary sm" id="ce-new">+ Tạo đội hình mới</button></div>
      <div class="bd-items">${list.map(x => `<button data-id="${esc(x.id)}" class="${x.id === S.csel ? 'on' : ''}"><span class="tier ${esc(x.tier)}">${esc(x.tier)}</span><b>${esc(x.name)}</b></button>`).join('') || '<p class="muted" style="padding:8px 10px;margin:0">Chưa có đội hình tự soạn.</p>'}${S.csel === 'new' ? '<button class="on"><span class="tier">+</span><b>Đội hình mới</b></button>' : ''}</div></section>
    <section class="card"><div class="card-h"><h2>${saved ? esc(saved.name) : 'Đội hình mới'}</h2>${saved ? `<span class="muted">Lưu ${ago(Date.parse(saved.updatedAt))}${saved.by ? ` · ${esc(saved.by)}` : ''}</span>` : '<span class="status warn">Chưa lưu</span>'}</div>
      <div class="card-b ce-form">
        <p class="hint">Đội hình này hiện trên web cạnh đội hình từ số liệu, có nhãn <b>Biên tập</b> và ghi rõ chưa có số liệu trận. Không có vị trí TB hay top 4 nào được tự đặt ra.</p>
        <label class="field"><span>Tên đội hình</span><input class="input" id="ce-name" maxlength="60" value="${esc(d.name)}" placeholder="Ví dụ: Jinx Reroll Phù Thuỷ"></label>
        <div class="field"><span>Hạng trên tier list</span><div class="ce-seg" id="ce-tier">${TIERS.map(t => `<button type="button" data-v="${t}" class="${d.tier === t ? 'on' : ''}"><span class="tier ${t}">${t}</span></button>`).join('')}</div></div>
        <div class="field"><span>Lối chơi</span><div class="ce-seg wrap" id="ce-pick">${STYLE_PICKS.map(([k, l]) => `<button type="button" data-v="${k}" class="${d.style.pick === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="ce-roll" id="ce-roll" ${d.style.pick === 'reroll' ? '' : 'hidden'}><small>Roll ở cấp</small><div class="ce-seg">${ROLL_LEVELS.map(l => `<button type="button" data-v="${l}" class="${+d.style.level === l ? 'on' : ''}">${l}</button>`).join('')}</div></div></div>
        <div class="field"><span>Tướng <small class="muted" id="ce-count"></small></span>
          <div class="ce-units" id="ce-units"></div>
          <div class="ce-add">
            <div class="ce-addbar"><input class="input" id="ce-uq" placeholder="Tìm tướng để thêm…" autocomplete="off"><div class="ce-seg" id="ce-cost"><button type="button" data-v="0" class="on">Tất cả</button>${[1, 2, 3, 4, 5].map(c => `<button type="button" data-v="${c}">${c}</button>`).join('')}</div></div>
            <div class="ce-pool" id="ce-pool"></div></div></div>
        <div class="field"><span>Tộc hệ <small class="muted">(tự tính từ tướng và Ấn)</small></span><div class="ce-traits" id="ce-traits"></div>
          <label class="ce-main"><small>Tộc hệ chính</small><select class="select" id="ce-main"></select></label></div>
        <div id="ce-after"></div>
      </div>
      <div class="card-f"><button class="btn link danger" id="ce-del" ${saved ? '' : 'disabled'}>Xoá đội hình</button><span style="flex:1"></span>${saved ? `<a class="btn" href="/comps/${esc(saved.id)}/" target="_blank" rel="noopener">Xem trên web</a>` : ''}<button class="btn primary" id="ce-save">Lưu</button></div></section></div>`;
  const U = lk.unitById, IT = lk.itemById;
  const items = (S.items || []).filter(ITEM_OK).sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
  const drawUnits = () => {
    $('#ce-count').textContent = `(${d.units.length}/10 · bấm sao để chọn mốc sao, bấm ★ Chủ lực cho tướng cầm đồ chính)`;
    $('#ce-units').innerHTML = d.units.length ? d.units.map((x, k) => {
      const u = U[x.id] || { name: x.id, cost: 1 };
      return `<div class="ce-row cost-${u.cost}${x.carry ? ' carry' : ''}" data-k="${k}">
        <div class="ce-who">${uIcon(u)}<b>${esc(u.name)}</b><small>${u.cost} vàng</small><button type="button" class="ce-x" data-rm aria-label="Bỏ ${esc(u.name)}">✕</button></div>
        <div class="ce-ctl"><div class="ce-seg sm">${[1, 2, 3].map(s => `<button type="button" data-star="${s}" class="${(x.star || 2) === s ? 'on' : ''}">${s}★</button>`).join('')}</div>
          <button type="button" class="btn sm ce-carry${x.carry ? ' primary' : ''}" data-carry>${x.carry ? '★ Chủ lực' : 'Chủ lực'}</button></div>
        <div class="ce-items">${(x.items || []).map(id => `<button type="button" class="ce-it" data-it="${esc(id)}" title="Bấm để bỏ ${esc(IT[id]?.name || id)}">${IT[id]?.icon ? `<img src="${esc(IT[id].icon)}" alt="">` : ''}<span>${esc(IT[id]?.name || id)}</span></button>`).join('')}${(x.items || []).length < 3 ? `<button type="button" class="btn sm" data-additem>${itemFor === k ? 'Đóng' : '+ Trang bị'}</button>` : ''}</div>
        ${itemFor === k ? `<div class="ce-itempick"><input class="input" id="ce-iq" placeholder="Tìm trang bị, ví dụ: vô cực, giáp…" autocomplete="off"><div class="ce-itres" id="ce-itres"></div></div>` : ''}
      </div>`;
    }).join('') : '<p class="muted" style="margin:0">Chưa có tướng nào. Tìm và bấm tướng ở dưới để thêm.</p>';
    if (itemFor != null) { drawItems(); setTimeout(() => $('#ce-iq')?.focus({ preventScroll: true })); }
    drawPool(); drawTraits();
  };
  const drawItems = () => {
    const q = slugify($('#ce-iq')?.value || '');
    const have = new Set(d.units[itemFor]?.items || []);
    const res = items.filter(i => !have.has(i.id) && (!q || slugify(i.name).includes(q))).slice(0, q ? 24 : 18);
    $('#ce-itres').innerHTML = res.map(i => `<button type="button" class="ce-it" data-pick="${esc(i.id)}" title="${esc(i.name)}">${i.icon ? `<img src="${esc(i.icon)}" alt="">` : ''}<span>${esc(i.name)}</span></button>`).join('') || '<span class="muted">Không thấy trang bị nào.</span>';
  };
  const drawPool = () => {
    const q = slugify($('#ce-uq').value), have = new Set(d.units.map(x => x.id));
    const res = S.units.filter(u => u.cost && u.traits?.length && !have.has(u.id) && (!costF || u.cost === costF) && (!q || slugify(u.name).includes(q)))
      .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'vi'));
    $('#ce-pool').innerHTML = d.units.length >= 10 ? '<span class="muted">Đã đủ 10 tướng.</span>' : res.map(u => `<button type="button" class="bd-u cost-${u.cost}" data-add="${esc(u.id)}">${uIcon(u)}<span>${esc(u.name)}</span></button>`).join('') || '<span class="muted">Không thấy tướng nào.</span>';
  };
  const drawTraits = () => {
    const ts = activeTraits(d.units, U, lk.traitById, IT);
    $('#ce-traits').innerHTML = ts.length ? ts.map(t => `<span class="ce-tr s${t.style}">${t.icon ? `<img src="${esc(t.icon)}" alt="">` : ''}<b>${t.num}</b>${esc(t.name)}</span>`).join('') : '<span class="muted">Chưa kích hoạt tộc hệ nào.</span>';
    if (d.main && !ts.some(t => t.id === d.main)) d.main = '';
    $('#ce-main').innerHTML = `<option value="">Tự chọn (tộc hệ mạnh nhất)</option>${ts.map(t => `<option value="${esc(t.id)}"${d.main === t.id ? ' selected' : ''}>${esc(t.name)} (${t.num})</option>`).join('')}`;
  };
  const seg = (box, fn) => { $(box).onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; $$('button', $(box)).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }; };
  seg('#ce-tier', v => { d.tier = v; });
  seg('#ce-pick', v => { d.style.pick = v; $('#ce-roll').hidden = v !== 'reroll'; });
  seg('#ce-roll .ce-seg', v => { d.style.level = +v; });
  seg('#ce-cost', v => { costF = +v; drawPool(); });
  $('#ce-name').oninput = e => { d.name = e.target.value; };
  $('#ce-main').onchange = e => { d.main = e.target.value; };
  $('#ce-uq').oninput = drawPool;
  $('#ce-pool').onclick = e => {
    const b = e.target.closest('[data-add]'); if (!b || d.units.length >= 10) return;
    d.units.push({ id: b.dataset.add, star: 2, items: [], carry: false });
    drawUnits();
  };
  $('#ce-units').oninput = e => { if (e.target.id === 'ce-iq') drawItems(); };
  $('#ce-units').onclick = e => {
    const row = e.target.closest('.ce-row'); if (!row) return;
    const k = +row.dataset.k, x = d.units[k];
    const pick = e.target.closest('[data-pick]');
    if (pick) { if ((x.items || []).length < 3) x.items = [...(x.items || []), pick.dataset.pick]; if (x.items.length >= 3) itemFor = null; drawUnits(); return; }
    if (e.target.closest('[data-rm]')) { d.units.splice(k, 1); itemFor = null; drawUnits(); return; }
    const st = e.target.closest('[data-star]'); if (st) { x.star = +st.dataset.star; drawUnits(); return; }
    if (e.target.closest('[data-carry]')) { x.carry = !x.carry; drawUnits(); return; }
    const it = e.target.closest('[data-it]'); if (it) { x.items = x.items.filter(i => i !== it.dataset.it); drawUnits(); return; }
    if (e.target.closest('[data-additem]')) { itemFor = itemFor === k ? null : k; drawUnits(); }
  };
  const after = id => {
    $('#ce-after').innerHTML = `<div class="ce-next"><b>Đã lưu.</b> Viết thêm cho đội hình này:<div><button type="button" class="btn sm" data-go="huong-dan">Hướng dẫn chơi</button><button type="button" class="btn sm" data-go="vi-tri">Xếp vị trí</button></div></div>`;
    $('#ce-after').onclick = e => { const b = e.target.closest('[data-go]'); if (!b) return; const key = `ed|${id}`; if (b.dataset.go === 'huong-dan') S.gsel = key; else S.bsel = key; S.tab = b.dataset.go; render(); window.scrollTo(0, 0); mobileFocus(); };
  };
  if (saved && S.cjust === saved.id) { after(saved.id); S.cjust = null; }
  $('#ce-save').onclick = e => busy(e.currentTarget, async () => {
    if (!d.name.trim()) return toast('Hãy đặt tên đội hình', true);
    if (d.units.length < 3) return toast('Đội hình cần ít nhất 3 tướng', true);
    try {
      const r = await api('custom', { method: 'PUT', body: { id: d.id, name: d.name, tier: d.tier, style: d.style, units: d.units, main: d.main || null } });
      S.custom = r.custom; S.csel = r.id; S.cdraft = null; S.cjust = r.id; rebuildComps();
      toast('Đã lưu. Web hiện đội hình này sau 1–2 phút.'); render();
    } catch (err) { toast(err.message, true); }
  });
  $('#ce-del').onclick = async () => {
    if (!saved || !confirm(`Xoá đội hình "${saved.name}"? Hướng dẫn và cách xếp của đội hình này cũng bị xoá.`)) return;
    try { const r = await api(`custom?id=${encodeURIComponent(saved.id)}`, { method: 'DELETE' }); S.custom = r.custom; S.cdraft = null; S.csel = null; delete S.guides[`ed|${saved.id}`]; delete S.boards[`ed|${saved.id}`]; rebuildComps(); toast('Đã xoá'); render(); }
    catch (err) { toast(err.message, true); }
  };
  $('#ce-new').onclick = () => { S.csel = 'new'; S.cdraft = null; render(); mobileFocus(); };
  $$('.bd-items button[data-id]', el).forEach(b => b.onclick = () => { S.csel = b.dataset.id; S.cdraft = null; render(); mobileFocus(); });
  drawUnits();
}

// Lối chơi sửa tay cho đội hình từ số liệu (mục Hướng dẫn đội hình): thắng phần tự tính, có nút về tự động
function styleSection(c) {
  if (c.editor) return `<div class="field ce-style"><span>Lối chơi</span><p class="hint" style="margin:0">Đội hình tự soạn: sửa lối chơi, cấp roll và sao ở mục <b>Đội hình tự soạn</b>.</p></div>`;
  const ov = S.styles?.[c.key];
  const raw = S.dataComps.find(x => x.key === c.key) || c;
  const auto = raw.style || {};
  const cur = { pick: ov?.pick || (auto.type === 'reroll' ? 'reroll' : auto.type === 'fast9' ? 'fast9' : auto.type === 'fast8' ? 'fast8' : 'standard'), level: ov?.level || auto.roll || Math.min(auto.mode || 7, 8) };
  const stars = { ...(ov?.stars || {}) };
  return `<div class="field ce-style" id="st-box"><span>Lối chơi ${ov ? '<span class="status good">Đã sửa tay</span>' : '<span class="status">Tự tính</span>'}</span>
    <small>Tự tính từ số liệu: <b>${esc(auto.label || '–')}</b>${auto.avgLevel ? ` · cấp TB ${auto.avgLevel}` : ''}. Chọn khác nếu số liệu đoán sai, bấm Lưu lối chơi.</small>
    <div class="ce-seg wrap" id="st-pick">${STYLE_PICKS.map(([k, l]) => `<button type="button" data-v="${k}" class="${cur.pick === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="ce-roll" id="st-roll" ${cur.pick === 'reroll' ? '' : 'hidden'}><small>Roll ở cấp</small><div class="ce-seg">${ROLL_LEVELS.map(l => `<button type="button" data-v="${l}" class="${+cur.level === l ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <small style="margin-top:6px">Mốc sao từng tướng (để trống = theo số liệu):</small>
    <div class="st-stars" id="st-stars">${raw.units.map(u => { const s = stars[u.id]; return `<div class="st-u cost-${u.cost}">${uIcon(u)}<b>${esc(u.name)}</b><div class="ce-seg sm" data-u="${esc(u.id)}"><button type="button" data-s="" class="${s ? '' : 'on'}" title="Theo số liệu: ${u.star || 2}★">Tự</button>${[1, 2, 3].map(n => `<button type="button" data-s="${n}" class="${s === n ? 'on' : ''}">${n}★</button>`).join('')}</div></div>`; }).join('')}</div>
    <div class="st-acts"><button type="button" class="btn sm" id="st-reset" ${ov ? '' : 'disabled'}>Về tự động</button><button type="button" class="btn sm primary" id="st-save">Lưu lối chơi</button></div></div>`;
}
function styleWire(c) {
  if (c.editor || !$('#st-box')) return;
  const ov = S.styles?.[c.key] || {};
  const st = { pick: $('#st-pick button.on')?.dataset.v, level: +($('#st-roll button.on')?.dataset.v || 7), stars: { ...(ov.stars || {}) } };
  const seg = (box, fn) => { $(box).onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; $$('button', $(box)).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }; };
  seg('#st-pick', v => { st.pick = v; $('#st-roll').hidden = v !== 'reroll'; });
  seg('#st-roll .ce-seg', v => { st.level = +v; });
  $('#st-stars').onclick = e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    const box = b.closest('[data-u]'); $$('button', box).forEach(x => x.classList.toggle('on', x === b));
    if (b.dataset.s) st.stars[box.dataset.u] = +b.dataset.s; else delete st.stars[box.dataset.u];
  };
  $('#st-save').onclick = e => busy(e.currentTarget, async () => {
    try { const r = await api('style', { method: 'PUT', body: { key: c.key, pick: st.pick, level: st.level, stars: st.stars } }); S.styles = r.styles; rebuildComps(); toast('Đã lưu lối chơi. Web cập nhật sau 1–2 phút.'); render(); }
    catch (err) { toast(err.message, true); }
  });
  $('#st-reset').onclick = e => busy(e.currentTarget, async () => {
    if (!confirm('Bỏ lối chơi sửa tay, dùng lại lối chơi tự tính từ số liệu?')) return;
    try { const r = await api(`style?key=${encodeURIComponent(c.key)}`, { method: 'DELETE' }); S.styles = r.styles; rebuildComps(); toast('Đã về lối chơi tự tính'); render(); }
    catch (err) { toast(err.message, true); }
  });
}

function boardsView(el) {
  if (!S.comps.length) { el.innerHTML = '<section class="card"><div class="empty">Chưa có đội hình nào trong số liệu.</div></section>'; return; }
  const B = S.boards || {};
  if (!S.comps.some(c => c.key === S.bsel)) S.bsel = S.comps[0].key;
  const c = S.comps.find(x => x.key === S.bsel);
  const saved = B[c.key];
  let cells = {}, stars = {}, pick = null, selCell = null;
  if (saved) { for (const [i, id] of Object.entries(saved.cells || {})) cells[+i] = id; for (const [i, n] of Object.entries(saved.stars || {})) stars[+i] = n; }
  const others = S.units.filter(u => !c.units.some(x => x.id === u.id) && u.cost).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'vi'));
  el.innerHTML = `<div class="bd-wrap">
    <section class="card bd-list"><div class="toolbar"><input class="input" id="bq" placeholder="Lọc đội hình"></div>
      <div class="bd-items">${S.comps.map(x => `<button data-k="${esc(x.key)}" data-n="${esc(slugify(x.name))}" class="${x.key === c.key ? 'on' : ''}">${x.tier ? `<span class="tier ${esc(x.tier)}">${esc(x.tier)}</span>` : ''}<b>${esc(x.name)}</b>${x.editor ? '<span class="status">Tự soạn</span>' : ''}${B[x.key] ? '<span class="status good">Đã xếp</span>' : ''}</button>`).join('')}</div></section>
    <section class="card"><div class="card-h"><h2>${esc(c.name)}</h2>${saved ? `<span class="muted">Lưu ${ago(Date.parse(saved.updatedAt))}</span>` : '<span class="status warn">Chưa xếp</span>'}</div>
      <div class="card-b">
        <p class="hint">Bấm một tướng rồi bấm ô trên bàn cờ để đặt. Bấm tướng đã đặt để chọn, rồi bấm ô khác để đổi chỗ. Hàng trên cùng là hàng trước (gần đối thủ).</p>
        <div class="bd-units" id="bd-units"></div>
        <label class="field bd-more"><span>Thêm tướng khác</span><select class="select" id="bd-other"><option value="">Chọn tướng…</option>${others.map(u => `<option value="${esc(u.id)}">${u.cost} vàng · ${esc(u.name)}</option>`).join('')}</select></label>
        <div class="bd-board"><span class="bd-lbl">Hàng trước</span><div id="bd-board"></div><span class="bd-lbl">Hàng sau</span></div>
        <div id="bd-sel" class="bd-sel"></div>
        <label class="field"><span>Ghi chú cách xếp</span><textarea class="textarea" id="bd-note" maxlength="400" rows="2" placeholder="Ví dụ: chủ lực ở góc sau, đỡ đòn lệch về phía đối thủ có sát thủ.">${esc(saved?.note || '')}</textarea></label>
      </div>
      <div class="card-f"><button class="btn link danger" id="bd-del" ${saved ? '' : 'disabled'}>Xoá cách xếp</button><span style="flex:1"></span><button class="btn" id="bd-auto">Xếp gợi ý</button><button class="btn" id="bd-clear">Xoá bàn cờ</button><button class="btn primary" id="bd-save">Lưu</button></div></section></div>`;
  let extra = [];
  const draw = () => {
    const placed = new Set(Object.values(cells));
    const pool = [...c.units, ...extra.map(id => unitOf(c, id))];
    $('#bd-units').innerHTML = pool.map(u => `<button type="button" class="bd-u cost-${u.cost}${pick === u.id ? ' pick' : ''}${placed.has(u.id) ? ' used' : ''}" data-u="${esc(u.id)}" title="${esc(u.name)}">${u.icon ? `<img src="${esc(u.icon)}" alt="">` : ''}<span>${esc(u.name)}</span></button>`).join('');
    let h = '<div class="hexboard edit">';
    for (let r = 0; r < BROWS; r++) {
      h += `<div class="hex-row${r % 2 ? ' odd' : ''}">`;
      for (let col = 0; col < BCOLS; col++) {
        const i = r * BCOLS + col, id = cells[i], u = id && unitOf(c, id);
        h += `<div class="hex${u ? ` has cost-${u.cost}` : ''}${selCell === i ? ' sel' : ''}" data-i="${i}"><span class="hex-in">${u ? (u.icon ? `<img src="${esc(u.icon)}" alt="">` : '') + `<em>${esc(u.name.slice(0, 2))}</em>` : ''}</span>${u && (stars[i] || 1) > 1 ? `<span class="hex-star">${'★'.repeat(stars[i])}</span>` : ''}${u ? `<span class="hex-name">${esc(u.name)}</span>` : ''}</div>`;
      }
      h += '</div>';
    }
    $('#bd-board').innerHTML = h + '</div>';
    const sb = $('#bd-sel');
    if (selCell != null && cells[selCell]) {
      const u = unitOf(c, cells[selCell]);
      sb.innerHTML = `<b>${esc(u.name)}</b>${[1, 2, 3].map(s => `<button type="button" class="btn sm${(stars[selCell] || 1) === s ? ' primary' : ''}" data-star="${s}">${'★'.repeat(s)}</button>`).join('')}<button type="button" class="btn sm link danger" data-rm>Bỏ khỏi bàn</button>`;
    } else sb.innerHTML = pick ? `<span class="muted">Bấm một ô để đặt ${esc(unitOf(c, pick).name)}.</span>` : '';
  };
  const defStar = id => unitOf(c, id).star || 2;
  $('#bd-units').onclick = e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const id = b.dataset.u;
    if (selCell != null && !cells[selCell]) { for (const k of Object.keys(cells)) if (cells[k] === id) { delete cells[k]; delete stars[k]; } cells[selCell] = id; stars[selCell] = defStar(id); selCell = null; pick = null; }
    else { pick = pick === id ? null : id; selCell = null; }
    draw();
  };
  $('#bd-board').onclick = e => {
    const hx = e.target.closest('.hex'); if (!hx) return;
    const i = +hx.dataset.i;
    if (pick) { for (const k of Object.keys(cells)) if (cells[k] === pick) { delete cells[k]; delete stars[k]; } cells[i] = pick; stars[i] = defStar(pick); pick = null; selCell = null; }
    else if (selCell != null && cells[selCell] && selCell !== i) {
      [cells[i], cells[selCell]] = [cells[selCell], cells[i]]; [stars[i], stars[selCell]] = [stars[selCell], stars[i]];
      for (const k of [i, selCell]) if (!cells[k]) { delete cells[k]; delete stars[k]; }
      selCell = null;
    } else selCell = selCell === i ? null : i;
    draw();
  };
  $('#bd-sel').onclick = e => {
    const s = e.target.closest('[data-star]'), rm = e.target.closest('[data-rm]');
    if (selCell == null) return;
    if (s) stars[selCell] = +s.dataset.star;
    if (rm) { delete cells[selCell]; delete stars[selCell]; selCell = null; }
    draw();
  };
  $('#bd-other').onchange = e => { const id = e.target.value; if (id && !extra.includes(id)) extra.push(id); pick = id || null; e.target.value = ''; draw(); };
  $('#bd-clear').onclick = () => { cells = {}; stars = {}; selCell = null; pick = null; draw(); };
  $('#bd-auto').onclick = () => {
    // gợi ý: tướng đánh xa (tầm ≥ 3) ở hai hàng sau, còn lại ở hàng trước, ưu tiên giữa bàn
    cells = {}; stars = {};
    const ORDER = [3, 2, 4, 1, 5, 0, 6];
    const free = rows => { for (const r of rows) for (const col of ORDER) { const i = r * BCOLS + col; if (!cells[i]) return i; } return null; };
    for (const u of [...c.units].sort((a, b) => (b.carry - a.carry) || (b.cost - a.cost))) {
      const ranged = (S.units.find(x => x.id === u.id)?.stats?.range || 1) >= 3;
      const i = free(ranged ? [3, 2, 1, 0] : [0, 1, 2, 3]);
      if (i != null) { cells[i] = u.id; stars[i] = u.star || 2; }
    }
    selCell = null; pick = null; draw();
  };
  $('#bd-save').onclick = e => busy(e.currentTarget, async () => {
    if (!Object.keys(cells).length) return toast('Chưa đặt tướng nào lên bàn cờ', true);
    try {
      const r = await api('board', { method: 'PUT', body: { key: c.key, cells, stars, note: $('#bd-note').value } });
      S.boards = r.boards; toast('Đã lưu. Trang đội hình hiện cách xếp sau 1–2 phút.'); render();
    } catch (err) { toast(err.message, true); }
  });
  $('#bd-del').onclick = async () => {
    if (!confirm(`Xoá cách xếp của "${c.name}"?`)) return;
    try { const r = await api(`board?key=${encodeURIComponent(c.key)}`, { method: 'DELETE' }); S.boards = r.boards; toast('Đã xoá'); render(); } catch (err) { toast(err.message, true); }
  };
  $$('.bd-items button', el).forEach(b => b.onclick = () => { S.bsel = b.dataset.k; render(); mobileFocus(); });
  $('#bq').oninput = ev => { const q = slugify(ev.target.value); $$('.bd-items button', el).forEach(b => { b.hidden = !!q && !b.dataset.n.includes(q); }); };
  draw();
}

// ---------- tỉ lệ cửa hàng
async function odds(el) {
  const cur = S.site.odds || await getJson('/data/odds.json', null);
  el.innerHTML = `<form class="card" id="f-odds">
    <div class="card-h"><h2>Bảng tỉ lệ</h2><label class="check"><input type="checkbox" name="useFile" ${S.site.odds ? '' : 'checked'}> Dùng bảng mặc định (content/odds.json)</label></div>
    <div class="card-b"><div class="field"><span>Số bản mỗi tướng trong bể</span><div class="row5">${[1, 2, 3, 4, 5].map(c => `<label class="field"><small>${c} vàng</small><input class="input" type="number" min="1" max="99" name="pool${c}" value="${cur?.pool?.[c] ?? ''}"></label>`).join('')}</div></div></div>
    <div class="scroll"><table class="tbl odds"><thead><tr><th>Cấp</th>${[1, 2, 3, 4, 5].map(c => `<th class="num">${c} vàng (%)</th>`).join('')}<th class="num">Tổng</th></tr></thead><tbody>
    ${[2, 3, 4, 5, 6, 7, 8, 9, 10].map(lv => `<tr><td><b>${lv}</b></td>${[0, 1, 2, 3, 4].map(i => `<td class="num"><input class="input num" type="number" min="0" max="100" step="0.5" name="s${lv}_${i}" value="${cur?.shop?.[lv]?.[i] ?? 0}"></td>`).join('')}<td class="num sum"></td></tr>`).join('')}
    </tbody></table></div>
    <div class="card-b"><div class="field"><span>Kinh nghiệm cần để lên cấp</span><div class="row5" style="grid-template-columns:repeat(8,minmax(0,1fr))">${[3, 4, 5, 6, 7, 8, 9, 10].map(l => `<label class="field"><small>Lên ${l}</small><input class="input" type="number" min="0" max="200" name="xp${l}" value="${cur?.xp?.[l] ?? ({ 3: 2, 4: 6, 5: 10, 6: 20, 7: 36, 8: 60, 9: 76, 10: 84 })[l]}"></label>`).join('')}</div></div></div>
    <div class="card-f"><span class="hint">Mỗi cấp cộng lại phải bằng 100. Sửa khi Riot đổi tỉ lệ ở mùa mới.</span><button class="btn primary">Lưu</button></div></form>`;
  const f = $('#f-odds');
  const sums = () => $$('tbody tr', f).forEach(tr => { const s = $$('input', tr).reduce((a, i) => a + (+i.value || 0), 0); const td = $('.sum', tr); td.textContent = s; td.className = `num sum ${Math.abs(s - 100) > 0.5 ? 'bad' : 'good'}`; });
  const toggle = () => $$('input[type=number]', f).forEach(i => { i.disabled = f.useFile.checked; });
  f.oninput = sums; f.useFile.onchange = toggle; sums(); toggle();
  f.onsubmit = e => {
    e.preventDefault();
    busy($('button.primary', f), async () => {
      if (f.useFile.checked) { try { await saveSite({ odds: null }); } catch (err) { toast(err.message, true); } return; }
      const pool = {}, shop = {};
      for (let c = 1; c <= 5; c++) pool[c] = +f[`pool${c}`].value;
      for (let lv = 2; lv <= 10; lv++) shop[lv] = [0, 1, 2, 3, 4].map(i => +f[`s${lv}_${i}`].value || 0);
      const xp = {}; for (let l = 3; l <= 10; l++) xp[l] = +f[`xp${l}`].value || 0;
      try { await saveSite({ odds: { pool, shop, xp, note: cur?.note } }); } catch (err) { toast(err.message, true); }
    });
  };
}

start();

// ==========================================================
// THỐNG KÊ TRUY CẬP
// ==========================================================
const RANGES = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày'], ['30d', '30 ngày'], ['90d', '90 ngày']];
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const PAGE_NAMES = { '/': 'Trang chủ', '/comps/': 'Danh sách đội hình', '/units/': 'Danh sách tướng', '/items/': 'Trang bị', '/traits/': 'Tộc hệ', '/augments/': 'Lõi nâng cấp',
  '/team-builder/': 'Team Builder', '/table/': 'Bảng tỷ lệ', '/ai-len-ai-xuong/': 'Ai lên, ai xuống', '/so-sanh-server/': 'VN vs Hàn', '/luyen-tap/': 'Góc luyện tập',
  '/may-tinh-roll/': 'Máy tính roll', '/tao-tier-list/': 'Tạo tier list', '/mo-khoa-tuong/': 'Mở khoá tướng', '/gop-y/': 'Góp ý / Báo lỗi', '/bang-xep-hang/': 'Bảng xếp hạng' };
function pageName(p) {
  if (PAGE_NAMES[p]) return PAGE_NAMES[p];
  const [a, b] = p.split('/').filter(Boolean);
  if (a === 'comps' && b) return `Đội hình: ${S.comps.find(c => String(c.id) === b)?.name || b}`;
  if (a === 'units' && b) return `Tướng: ${S.units.find(u => u.slug === b)?.name || b}`;
  if (a === 'items' && b) return `Trang bị: ${b}`;
  if (a === 'traits' && b) return `Tộc hệ: ${b}`;
  if (a === 'augments' && b) return `Lõi: ${(S.augments || []).find(x => x.slug === b)?.name || b}`;
  if (a === 'category' && b) return `Chuyên mục: ${b}`;
  const post = S.posts.find(x => x.slug === a);
  return post ? post.title : p;
}
let dn = null;
const countryName = cc => { try { dn ||= new Intl.DisplayNames(['vi'], { type: 'region' }); return dn.of(cc) || cc; } catch { return cc; } };
const dur = sec => { sec = Math.round(sec || 0); return sec < 60 ? `${sec} giây` : sec < 3600 ? `${Math.floor(sec / 60)} phút ${String(sec % 60).padStart(2, '0')} giây` : `${Math.floor(sec / 3600)} giờ ${Math.round((sec % 3600) / 60)} phút`; };
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '0%');
function delta(now, prev) {
  if (!prev) return now ? '<span class="dl up">mới</span>' : '';
  const d = Math.round(((now - prev) / prev) * 100);
  return `<span class="dl ${d > 0 ? 'up' : d < 0 ? 'down' : ''}" title="So với kỳ trước (${nf(prev)})">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}%</span>`;
}
// danh sách có thanh tỉ lệ: rows = [[nhãn, số, số người?], …]
function barList(rows, { label = x => esc(x), total = null, more = 8, cols = ['Lượt xem'], href = null } = {}) {
  if (!rows?.length) return '<div class="empty sm">Chưa có số liệu.</div>';
  const max = Math.max(...rows.map(r => r[1]), 1), sum = total ?? rows.reduce((a, r) => a + r[1], 0);
  const li = (r, i) => `<li${i >= more ? ' class="xtra" hidden' : ''}><span class="bl-bar" style="width:${(r[1] / max) * 100}%"></span>
    <span class="bl-l">${href ? `<a href="${esc(href(r[0]))}" target="_blank" rel="noopener">${label(r[0])}</a>` : label(r[0])}</span>
    <span class="bl-n">${nf(r[1])}${r.length > 2 ? `<small>${nf(r[2])} người</small>` : `<small>${pct(r[1], sum)}</small>`}</span></li>`;
  return `<ul class="bl">${rows.map(li).join('')}</ul>${rows.length > more ? `<button class="btn link bl-more" type="button">Xem thêm ${rows.length - more}</button>` : ''}`;
}
function chartSvg(series, unit, cw = 640) {
  const W = Math.max(300, Math.round(cw)), H = W < 560 ? 190 : 240, P = { l: 34, r: 8, t: 10, b: 24 };
  const n = series.length, maxV = Math.max(4, ...series.map(s => s.v));
  const step = Math.pow(10, Math.floor(Math.log10(maxV))) / (maxV / Math.pow(10, Math.floor(Math.log10(maxV))) > 5 ? 0.5 : maxV / Math.pow(10, Math.floor(Math.log10(maxV))) > 2 ? 1 : 2);
  const top = Math.ceil(maxV / step) * step;
  const x = i => P.l + ((W - P.l - P.r) / n) * (i + 0.5), bw = Math.max(2, ((W - P.l - P.r) / n) * 0.62), y = v => H - P.b - (v / top) * (H - P.t - P.b);
  const grid = []; for (let v = 0; v <= top; v += step) grid.push(`<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${P.l - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : v}</text>`);
  const lab = s => { const d = new Date(s.t + 7 * 3600e3); return unit === 'hour' ? `${d.getUTCHours()}h` : `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
  const every = Math.ceil(n / (unit === 'hour' ? 8 : 7));
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s.u).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ lượt xem">${grid.join('')}
    ${series.map((s, i) => `<rect class="bar" data-i="${i}" x="${(x(i) - bw / 2).toFixed(1)}" y="${y(s.v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, H - P.b - y(s.v)).toFixed(1)}" rx="2"/>`).join('')}
    <path d="${line}" class="ln"/>${series.map((s, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(s.u).toFixed(1)}" r="2.6" class="dot"/>`).join('')}
    ${series.map((s, i) => (i % every === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" class="ax" text-anchor="middle">${lab(s)}</text>` : '')).join('')}
    ${series.map((s, i) => `<rect class="hit" data-i="${i}" x="${(x(i) - (W - P.l - P.r) / n / 2).toFixed(1)}" y="${P.t}" width="${((W - P.l - P.r) / n).toFixed(1)}" height="${H - P.t - P.b}"/>`).join('')}</svg>`;
}
function miniBars(arr, labels) {
  const max = Math.max(1, ...arr);
  return `<div class="mb">${arr.map((v, i) => `<div class="mb-c" title="${labels[i]}: ${nf(v)} lượt"><i style="height:${Math.max(2, (v / max) * 100)}%"></i><span>${labels[i]}</span></div>`).join('')}</div>`;
}
async function statsView(el) {
  head({ title: VIEWS['thong-ke'][0], desc: VIEWS['thong-ke'][1], acts: `<div class="seg range">${RANGES.map(([k, t]) => `<button data-r="${k}" class="${S.range === k ? 'on' : ''}">${t}</button>`).join('')}</div>` });
  $$('.range button').forEach(b => b.onclick = () => { S.range = b.dataset.r; statsView(el); });
  el.innerHTML = '<section class="card"><div class="empty">Đang tải số liệu…</div></section>';
  let d;
  try { d = await api(`stats?range=${S.range}`); } catch (err) { el.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
  if (d.off) { el.innerHTML = `<div class="alert warn"><b>Chưa bật đếm lượt xem.</b><span>Kho số liệu (Durable Object "SiteData") chưa có trên Cloudflare. Nó tự được tạo khi web được đẩy lên bằng bản code mới; chờ bản dựng chạy xong rồi tải lại trang này.</span></div>`; return; }
  const t = d.total, rangeName = RANGES.find(r => r[0] === S.range)?.[1] || '';
  const pages = d.pages || [], only = re => pages.filter(([p]) => re.test(p));
  const comps = only(/^\/comps\/[^/]+\/$/), units = only(/^\/units\/[^/]+\/$/);
  const postRows = pages.filter(([p]) => S.posts.some(x => `/${x.slug}/` === p));
  const totalV = t.views;
  el.innerHTML = `
    ${t.views ? '' : `<div class="alert"><b>Chưa có lượt xem nào trong ${esc(rangeName.toLowerCase())}.</b><span>Lượt xem bắt đầu được đếm từ khi bản cập nhật này lên web. Bot và trình duyệt bật "Do Not Track" không được tính.</span></div>`}
    <section class="card"><dl class="stats kpi">
      <div><dt>Đang xem <span class="live-dot"></span></dt><dd>${nf(d.live)}<small>5 phút qua</small></dd></div>
      <div><dt>Lượt xem trang</dt><dd>${nf(t.views)} ${delta(t.views, t.prevViews)}</dd></div>
      <div><dt>Người xem</dt><dd>${nf(t.visitors)} ${delta(t.visitors, t.prevVisitors)}</dd></div>
      <div><dt>Lượt ghé (phiên)</dt><dd>${nf(t.sessions)}<small>${t.sessions ? (t.views / t.sessions).toFixed(1) : 0} trang/lượt</small></dd></div>
      <div><dt>Xem mỗi trang</dt><dd>${dur(t.avgDur)}</dd></div>
      <div><dt>Mỗi lượt ghé</dt><dd>${dur(t.sesDur)}</dd></div>
      <div><dt>Xem 1 trang rồi đi</dt><dd>${Math.round(t.bounce * 100)}%</dd></div>
      <div><dt>Người mới / quay lại</dt><dd>${nf(t.newV)}<small>/ ${nf(t.retV)}</small></dd></div>
    </dl></section>
    <section class="card"><div class="card-h"><h2>Lượt xem theo ${d.unit === 'hour' ? 'giờ' : 'ngày'}</h2><span class="legend"><i class="lg-bar"></i>Lượt xem <i class="lg-ln"></i>Người xem</span></div>
      <div class="card-b chart-wrap">${chartSvg(d.series, d.unit, el.clientWidth - (innerWidth > 760 ? 34 : 30))}<p class="chart-cap muted" id="cap">Chạm vào cột để xem số liệu từng ${d.unit === 'hour' ? 'giờ' : 'ngày'}.</p></div></section>
    <section class="card dcs" id="dc-st"><div class="card-h"><h2>${DC_ST_ICON}Lượt bấm tham gia Discord</h2><span class="muted">Chỉ đếm lượt bấm nút trên web</span></div><div class="card-b"><div class="empty sm">Đang tải…</div></div></section>
    <div class="st-grid">
      <section class="card"><div class="card-h"><h2>Giờ trong ngày</h2><span class="muted">Giờ Việt Nam</span></div><div class="card-b">${miniBars(d.hours, d.hours.map((_, i) => `${i}h`))}</div></section>
      <section class="card"><div class="card-h"><h2>Ngày trong tuần</h2></div><div class="card-b">${miniBars([1, 2, 3, 4, 5, 6, 0].map(i => d.wdays[i]), [1, 2, 3, 4, 5, 6, 0].map(i => WD[i]))}</div></section>
    </div>
    <div class="st-grid">
      <section class="card"><div class="card-h"><h2>Trang được xem nhiều</h2></div><div class="card-b">${barList(pages, { label: pageName, href: p => p, total: totalV })}</div></section>
      <section class="card"><div class="card-h"><h2>Đội hình được xem nhiều</h2></div><div class="card-b">${barList(comps, { label: p => esc(pageName(p).replace(/^Đội hình: /, '')), href: p => p, total: totalV })}</div></section>
      <section class="card"><div class="card-h"><h2>Tướng được xem nhiều</h2></div><div class="card-b">${barList(units, { label: p => esc(pageName(p).replace(/^Tướng: /, '')), href: p => p, total: totalV })}</div></section>
      <section class="card"><div class="card-h"><h2>Bài viết được đọc nhiều</h2></div><div class="card-b">${barList(postRows, { label: p => esc(pageName(p)), href: p => p, total: totalV })}</div></section>
      <section class="card"><div class="card-h"><h2>Trang vào đầu tiên</h2><span class="muted">Trang mở ra khi bắt đầu lượt ghé</span></div><div class="card-b">${barList(d.entry, { label: p => esc(pageName(p)) })}</div></section>
      <section class="card"><div class="card-h"><h2>Đến từ đâu</h2><span class="muted">Google, Facebook, gõ thẳng địa chỉ…</span></div><div class="card-b">${barList(d.src)}</div></section>
      <section class="card"><div class="card-h"><h2>Trang web dẫn tới</h2></div><div class="card-b">${barList(d.ref)}</div></section>
      <section class="card"><div class="card-h"><h2>Quốc gia</h2></div><div class="card-b">${barList(d.country, { label: cc => esc(countryName(cc)) })}</div></section>
      <section class="card"><div class="card-h"><h2>Thành phố</h2><span class="muted">Ước lượng theo mạng, có thể lệch</span></div><div class="card-b">${barList(d.city, { label: k => { const [c, cc] = k.split('|'); return `${esc(c)}${cc && cc !== 'VN' ? ` <span class="muted">${esc(cc)}</span>` : ''}`; } })}</div></section>
      <section class="card"><div class="card-h"><h2>Thiết bị</h2></div><div class="card-b">${barList(d.dev)}</div></section>
      <section class="card"><div class="card-h"><h2>Trình duyệt</h2></div><div class="card-b">${barList(d.br)}</div></section>
      <section class="card"><div class="card-h"><h2>Hệ điều hành</h2></div><div class="card-b">${barList(d.os)}</div></section>
      <section class="card"><div class="card-h"><h2>Độ rộng màn hình</h2></div><div class="card-b">${barList(d.scr)}</div></section>
      <section class="card"><div class="card-h"><h2>Ngôn ngữ trình duyệt</h2></div><div class="card-b">${barList(d.lang)}</div></section>
    </div>
    <section class="card" id="recent"><div class="card-h"><h2>Lịch sử mới xem</h2><span class="muted" id="rc-sub">Từng lượt xem, mới nhất trước. Bấm mã người xem để xem người đó đã xem gì.</span></div><div id="rc-body"><div class="empty sm">Đang tải…</div></div></section>
    <div class="alert good"><b>Không đếm máy của admin</b><span>Máy đã đăng nhập trang quản trị (như máy này) không được tính vào số liệu, kể cả sau khi đăng xuất. Người xem được nhận ra bằng một mã ngẫu nhiên lưu trên máy họ, nên đổi wifi sang 4G/5G vẫn tính là một người.</span></div>
    <div class="alert"><b>Từ khoá tìm kiếm</b><span>Google không cho web biết người xem đã gõ từ khoá gì. Xem từ khoá ở Google Search Console (hướng dẫn trong SEO-GOOGLE.md).${t.capped ? ' Khoảng thời gian này có quá nhiều lượt xem, chỉ 500.000 lượt đầu được tính.' : ''}</span></div>`;
  recentView($('#recent', el));
  dcStatsCard($('#dc-st', el));
  $$('.bl-more', el).forEach(b => b.onclick = () => { $$('.xtra', b.previousElementSibling).forEach(x => { x.hidden = false; }); b.remove(); });
  const cap = $('#cap');
  const show = i => {
    const s = d.series[i]; if (!s) return;
    const dd = new Date(s.t + 7 * 3600e3);
    const when = d.unit === 'hour' ? `${dd.getUTCHours()}:00–${dd.getUTCHours() + 1}:00 ngày ${dd.getUTCDate()}/${dd.getUTCMonth() + 1}` : `${WD[dd.getUTCDay()]} ${dd.getUTCDate()}/${dd.getUTCMonth() + 1}`;
    cap.innerHTML = `<b>${when}</b>: ${nf(s.v)} lượt xem · ${nf(s.u)} người xem`;
    $$('.chart .bar', el).forEach(r => r.classList.toggle('on', +r.dataset.i === i));
  };
  $$('.chart .hit', el).forEach(r => { r.onclick = () => show(+r.dataset.i); r.onmouseenter = () => show(+r.dataset.i); });
}

// Lượt bấm tham gia Discord ở 3 chỗ trên web. Chỉ biết người xem đã bấm nút mời, không biết họ có vào server thật không.
const DC_ST_ICON = '<svg class="dcs-ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>';
const DC_SPOTS = [['pop', 'Cửa sổ thông báo', 'Nút "Vào Discord ngay"'], ['band', 'Khung trang chủ', 'Nút "Tham gia miễn phí"'], ['head', 'Nút đầu trang', 'Nút Discord cạnh quả chuông']];
async function dcStatsCard(box) {
  if (!box) return;
  const b = $('.card-b', box);
  let d;
  try { d = await api(`stats/discord?range=${S.range}`); } catch (err) { b.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
  if (d.off) { box.remove(); return; }
  const pct = (a, n) => (n ? `${(Math.round((a / n) * 1000) / 10).toLocaleString('vi-VN')}%` : '–');
  const hasLink = DC_INVITE.test(S.site.social?.discord || ''), livePop = (d.popups || []).some(p => p.status === 'live');
  const total = ['pop', 'band', 'head'].reduce((a, k) => a + (d[k].go || 0), 0);
  const notes = [];
  if (!hasLink) notes.push('Chưa có link mời Discord ở Chân trang &amp; mùa, nên khung trang chủ và nút đầu trang đang ẩn.');
  if (!livePop) notes.push(d.popups?.length ? 'Cửa sổ Discord đang tắt.' : 'Chưa có cửa sổ Discord. Tạo ở Thông báo › Cửa sổ lớn › mẫu "Server Discord".');
  const mx = Math.max(1, ...d.series.map(x => x.pop + x.band + x.head));
  const lbl = t => { const dd = new Date(t + 7 * 3600e3); return d.unit === 'hour' ? `${dd.getUTCHours()}h` : `${dd.getUTCDate()}/${dd.getUTCMonth() + 1}`; };
  const every = Math.ceil(d.series.length / (innerWidth < 600 ? 7 : 15));
  b.innerHTML = `
    <dl class="stats kpi dcs-kpi">
      <div><dt>Người bấm</dt><dd>${nf(d.clickers)}<small>người khác nhau</small></dd></div>
      <div><dt>Lượt bấm</dt><dd>${nf(total)}<small>cả 3 chỗ</small></dd></div>
    </dl>
    <div class="dcs-spots">${DC_SPOTS.map(([k, t, sub]) => { const x = d[k]; return `<div class="dcs-spot ${k}"><b><i></i>${t}</b><small class="muted">${esc(sub)}</small>
      <dl><div><dt>Người thấy</dt><dd>${nf(x.people)}</dd></div><div><dt>Lượt bấm</dt><dd>${nf(x.go)}</dd></div><div><dt>Người bấm</dt><dd>${nf(x.goPeople)}</dd></div><div><dt>Tỉ lệ bấm</dt><dd>${pct(x.goPeople, x.people)}</dd></div></dl>
      ${k === 'pop' && (x.x || x.later || x.out || x.never) ? `<p class="muted dcs-more">Đóng ✕ ${nf(x.x)} · Để sau ${nf(x.later)} · Bấm ra ngoài ${nf(x.out)} · Không hiện lại ${nf(x.never)}</p>` : ''}</div>`; }).join('')}</div>
    <div class="dcs-chart" role="img" aria-label="Lượt bấm theo ${d.unit === 'hour' ? 'giờ' : 'ngày'}">${d.series.map((x, i) => { const n = x.pop + x.band + x.head; return `<div class="dcs-col" title="${lbl(x.t)}: ${n} lượt bấm (cửa sổ ${x.pop}, khung ${x.band}, nút ${x.head})"><span class="dcs-stack" style="height:${(n / mx) * 100}%">${['head', 'band', 'pop'].map(k => (x[k] ? `<i class="${k}" style="flex:${x[k]}"></i>` : '')).join('')}</span><small>${i % every ? '' : lbl(x.t)}</small></div>`; }).join('')}</div>
    <p class="legend dcs-legend"><i class="pop"></i>Cửa sổ<i class="band"></i>Khung trang chủ<i class="head"></i>Nút đầu trang</p>
    ${notes.length ? `<p class="dcs-note warn">${notes.join(' ')}</p>` : ''}
    <p class="dcs-note muted">"Người thấy" đếm mỗi người một lần mỗi ngày. Tỉ lệ bấm = người bấm / người thấy. Web chỉ biết ai đã bấm nút mời, không biết họ có vào server thật hay không; số thành viên thật xem trong Discord. Máy admin không được tính.</p>`;
}

// ==========================================================
// GÓP Ý & BÁO CÁO
// ==========================================================
const FB_KINDS = { 'gop-y': 'Góp ý', 'loi-so-lieu': 'Lỗi số liệu', 'loi-trang': 'Lỗi trang web', 'noi-dung': 'Báo cáo nội dung', khac: 'Khác' };
const FB_ST = [['moi', 'Mới', 'warn'], ['dang-xem', 'Đang xem', ''], ['da-xu-ly', 'Đã xử lý', 'good']];
const stPill = st => { const x = FB_ST.find(s => s[0] === st) || FB_ST[0]; return `<span class="pill ${x[2]}">${x[1]}</span>`; };
const when = ts => new Date(ts).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
function fbSetup(info) {
  if (info.mail && info.turnstile) return '';
  const steps = [];
  if (!info.turnstile) steps.push(`<li><b>Ô kiểm tra người thật (Cloudflare Turnstile)</b>: hiện web đang dùng câu hỏi cộng số thay thế. Vào Cloudflare › <b>Turnstile</b> › Add widget, tên miền <code>metacovn.com</code>, chế độ Managed. Chép <b>Site Key</b> và <b>Secret Key</b> vào Workers › metacovn › Settings › Variables and Secrets, đặt tên <code>TURNSTILE_SITE_KEY</code> và <code>TURNSTILE_SECRET</code> (chọn loại Secret).</li>`);
  if (!info.mail) steps.push(`<li><b>Gửi email trả lời từ đây (Resend)</b>: tạo tài khoản ở resend.com, thêm tên miền <code>metacovn.com</code> rồi bấm thêm bản ghi DNS vào Cloudflare cho tới khi Resend báo Verified. Tạo API key, rồi thêm vào Variables and Secrets: <code>RESEND_API_KEY</code> (Secret) và <code>MAIL_FROM</code>, ví dụ <code>MetaCoVN &lt;hotro@metacovn.com&gt;</code>. Muốn nhận email báo khi có thư mới thì thêm <code>MAIL_NOTIFY</code> là email của bạn. Chưa cài thì vẫn trả lời được bằng nút "Mở Gmail".</li>`);
  return `<details class="card setup"><summary class="card-h"><h2>Còn ${steps.length} bước cài đặt</h2><span class="muted">Bấm để xem</span></summary><div class="card-b"><ol class="steps">${steps.join('')}</ol><p class="muted">Không dán khoá vào đâu khác ngoài Cloudflare. Cài xong không cần đẩy code lại; thư mới sẽ dùng ngay.</p></div></details>`;
}
async function feedbackView(el) {
  if (S.fbOpen) return fbDetail(el, S.fbOpen);
  head({ title: VIEWS['gop-y'][0], desc: VIEWS['gop-y'][1], acts: `<a class="btn" href="/gop-y/" target="_blank" rel="noopener">${ico('ext')}Xem trang góp ý</a>` });
  el.innerHTML = '<section class="card"><div class="empty">Đang tải…</div></section>';
  let d;
  try { d = await api(`feedback?status=${S.fbStatus}`); } catch (err) { el.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
  if (d.off) { el.innerHTML = '<div class="alert warn"><b>Hộp thư chưa bật.</b><span>Kho dữ liệu trên Cloudflare chưa được tạo. Chờ bản dựng mới chạy xong rồi tải lại trang.</span></div>'; return; }
  const c = d.counts || {}, all = Object.values(c).reduce((a, b) => a + b, 0);
  S.extras.fbNew = c.moi || 0;
  el.innerHTML = `${fbSetup(d)}
    <div class="seg fb-tabs">${[...FB_ST.map(([k, t]) => [k, t, c[k] || 0]), ['all', 'Tất cả', all]].map(([k, t, n]) => `<button data-s="${k}" class="${S.fbStatus === k ? 'on' : ''}">${t}<b>${n}</b></button>`).join('')}</div>
    <section class="card">${d.items.length ? `<ul class="fb-list">${d.items.map(f => `<li><button class="fb-item" data-id="${f.id}">
      <span class="fb-top"><b>${esc(f.name)}</b><span class="muted">${esc(when(f.ts))}</span></span>
      <span class="fb-tags">${stPill(f.status)}<span class="pill">${esc(FB_KINDS[f.kind] || f.kind)}</span>${f.hasImg ? '<span class="pill">Có ảnh</span>' : ''}${f.replies ? `<span class="pill good">Đã trả lời ${f.replies}</span>` : ''}</span>
      <span class="fb-msg">${esc(f.msg)}</span>
      <span class="muted fb-mail">${esc(f.email)}${f.note ? ' · có ghi chú' : ''}</span></button></li>`).join('')}</ul>`
    : `<div class="empty">${S.fbStatus === 'moi' ? 'Không có thư mới. ' : ''}Chưa có thư nào ở mục này.</div>`}</section>`;
  $$('.fb-tabs button', el).forEach(b => b.onclick = () => { S.fbStatus = b.dataset.s; feedbackView(el); });
  $$('.fb-item', el).forEach(b => b.onclick = () => { S.fbOpen = +b.dataset.id; feedbackView(el); window.scrollTo(0, 0); });
  fbBadge();
}
function fbBadge() {
  const n = S.extras.fbNew || 0;
  const cnt = $('.adm-nav button[data-t="gop-y"] .count'); if (cnt) cnt.textContent = n ? `${n} mới` : '';
  const tb = $('.adm-tabbar button[data-t="gop-y"]'); if (!tb) return;
  let dot = $('.tb-dot', tb); if (!n) { dot?.remove(); return; }
  if (!dot) { dot = document.createElement('i'); dot.className = 'tb-dot'; tb.append(dot); }
  dot.textContent = n > 9 ? '9+' : n;
}
async function fbDetail(el, id) {
  const back = () => { S.fbOpen = null; feedbackView(el); window.scrollTo(0, 0); };
  head({ title: 'Góp ý & báo cáo', crumb: `<a href="#" id="fb-back">Hộp thư</a> / Thư #${id}`, acts: `<button class="btn" id="fb-back2">${ico('back')}Quay lại</button>` });
  $('#fb-back').onclick = e => { e.preventDefault(); back(); }; $('#fb-back2').onclick = back;
  el.innerHTML = '<section class="card"><div class="empty">Đang tải…</div></section>';
  let f, info = S.extras;
  try { ({ item: f } = await api(`feedback/${id}`)); } catch (err) { el.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
  // mở thư mới thì tự chuyển sang "Đang xem"
  if (f.status === 'moi') { try { f = (await api(`feedback/${id}`, { method: 'PUT', body: { status: 'dang-xem' } })).item; S.extras.fbNew = Math.max(0, (S.extras.fbNew || 1) - 1); fbBadge(); } catch { /* bỏ qua */ } }
  const site = S.meta.siteName || 'MetaCoVN';
  const subj = `Về ${(FB_KINDS[f.kind] || 'góp ý').toLowerCase()} của bạn trên ${site}`;
  const greet = `Chào ${f.name},\n\nCảm ơn bạn đã gửi thư cho ${site}.\n\n\n\n${S.me?.name || site}\n${site}`;
  const safeLink = /^https?:\/\//i.test(f.page || '') ? f.page : (f.page || '').startsWith('/') ? f.page : '';
  const draw = () => {
    el.innerHTML = `<section class="card fb-detail"><div class="card-h"><div class="fb-who"><h2>${esc(f.name)}</h2><span class="muted">${esc(f.email)}</span></div><div class="fb-tags">${stPill(f.status)}<span class="pill">${esc(FB_KINDS[f.kind] || f.kind)}</span></div></div>
      <div class="card-b stack">
        <div class="fb-body">${esc(f.msg)}</div>
        ${f.page ? `<p class="fb-meta"><span>Trang liên quan:</span> ${safeLink ? `<a href="${esc(safeLink)}" target="_blank" rel="noopener noreferrer">${esc(f.page)}</a>` : esc(f.page)}</p>` : ''}
        ${f.hasImg ? `<a class="fb-img" href="/api/admin/feedback/${id}/img" target="_blank" rel="noopener"><img src="/api/admin/feedback/${id}/img" alt="Ảnh người gửi đính kèm" loading="lazy"></a>` : ''}
        <p class="fb-meta muted">Gửi lúc ${esc(when(f.ts))} · ${esc(f.dev || '')}${f.city || f.country ? ` · ${esc([f.city, f.country && countryName(f.country)].filter(Boolean).join(', '))}` : ''}</p>
      </div></section>
    <section class="card"><div class="card-h"><h2>Trạng thái & ghi chú</h2><span class="muted">Chỉ người quản trị thấy</span></div><div class="card-b stack">
      <div class="seg fb-st">${FB_ST.map(([k, t]) => `<button data-s="${k}" class="${f.status === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <label class="field"><span>Ghi chú nội bộ</span><textarea class="textarea" id="fb-note" rows="3" maxlength="2000" placeholder="Ví dụ: đã sửa lỗi ở bản 19.2">${esc(f.note || '')}</textarea></label>
      <div><button class="btn" id="fb-save-note">Lưu ghi chú</button></div>
    </div></section>
    <section class="card"><div class="card-h"><h2>Trả lời ${esc(f.email)}</h2><span class="muted">${info.mail ? 'Gửi thẳng từ đây qua email của web' : 'Chưa cài gửi email: mở Gmail để gửi'}</span></div><div class="card-b stack">
      <label class="field"><span>Tiêu đề</span><input class="input" id="rp-sub" maxlength="160" value="${esc(subj)}"></label>
      <label class="field"><span>Nội dung</span><textarea class="textarea" id="rp-body" rows="9" maxlength="5000">${esc(greet)}</textarea><small>Thư gửi đi sẽ kèm lại nội dung người này đã gửi ở cuối.</small></label>
      <div class="fb-acts">${info.mail ? `<button class="btn primary" id="rp-send">${ico('mail')}Gửi email</button>` : `<a class="btn primary" id="rp-gmail" target="_blank" rel="noopener">${ico('mail')}Mở Gmail để gửi</a><button class="btn" id="rp-manual">Đánh dấu đã trả lời</button>`}</div>
      ${info.mail ? '' : '<p class="muted" style="margin:0;font-size:12.5px">Gửi xong trong Gmail thì bấm "Đánh dấu đã trả lời" để lưu lại nội dung đã trả lời.</p>'}
    </div></section>
    ${f.replies?.length ? `<section class="card"><div class="card-h"><h2>Đã trả lời</h2></div><ul class="fb-replies">${f.replies.slice().reverse().map(r => `<li><div class="muted">${esc(when(r.ts))} · ${esc(r.by || '')} · ${r.via === 'email' ? 'gửi từ trang này' : 'gửi bằng Gmail'}</div><b>${esc(r.subject)}</b><div class="fb-body">${esc(r.body)}</div></li>`).join('')}</ul></section>` : ''}
    <div class="fb-del"><button class="btn link danger" id="fb-del">Xoá thư này</button></div>`;
    $$('.fb-st button', el).forEach(b => b.onclick = () => busy(b, async () => {
      try { f = (await api(`feedback/${id}`, { method: 'PUT', body: { status: b.dataset.s } })).item; toast('Đã đổi trạng thái'); draw(); } catch (err) { toast(err.message, true); }
    }));
    $('#fb-save-note').onclick = e => busy(e.currentTarget, async () => {
      try { f = (await api(`feedback/${id}`, { method: 'PUT', body: { note: $('#fb-note').value } })).item; toast('Đã lưu ghi chú'); } catch (err) { toast(err.message, true); }
    });
    const reply = async (btn, mode) => busy(btn, async () => {
      const subject = $('#rp-sub').value.trim(), body = $('#rp-body').value.trim();
      if (body.length < 5) return toast('Nội dung trả lời còn trống', true);
      if (mode === 'send' && !confirm(`Gửi email này tới ${f.email}?`)) return;
      try { f = (await api(`feedback/${id}/reply`, { method: 'POST', body: { subject, body, mode } })).item; toast(mode === 'send' ? `Đã gửi email tới ${f.email}` : 'Đã lưu là đã trả lời'); draw(); }
      catch (err) { toast(err.message, true); }
    });
    if ($('#rp-send')) $('#rp-send').onclick = e => reply(e.currentTarget, 'send');
    if ($('#rp-gmail')) {
      const upd = () => {
        const quoted = `${$('#rp-body').value}\n\n---\nNội dung bạn đã gửi:\n${f.msg.split('\n').map(l => '> ' + l).join('\n')}`;
        $('#rp-gmail').href = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(f.email)}&su=${encodeURIComponent($('#rp-sub').value)}&body=${encodeURIComponent(quoted.slice(0, 1800))}`;
      };
      upd(); $('#rp-sub').oninput = upd; $('#rp-body').oninput = upd;
      $('#rp-manual').onclick = e => reply(e.currentTarget, 'manual');
    }
    $('#fb-del').onclick = e => busy(e.currentTarget, async () => {
      if (!confirm('Xoá hẳn thư này? Không khôi phục được.')) return;
      try { await api(`feedback/${id}`, { method: 'DELETE' }); toast('Đã xoá'); back(); } catch (err) { toast(err.message, true); }
    });
  };
  draw();
}


// ---------- lịch sử mới xem (trong trang Thống kê)
const vLabel = vh => `#${String(vh || '').slice(0, 4).toUpperCase()}`;
const hhmmVN = ts => new Date(ts).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
const dayVN = ts => new Date(ts).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' });
async function recentView(card, vh = '') {
  const body = $('#rc-body', card), sub = $('#rc-sub', card);
  const st = { before: 0, vh, lastDay: '' };
  sub.innerHTML = vh ? `Người xem <b>${esc(vLabel(vh))}</b>: mọi lượt xem, mới nhất trước. <button class="btn link" id="rc-all" type="button">Xem tất cả người xem</button>` : 'Từng lượt xem, mới nhất trước. Bấm mã người xem để xem người đó đã xem gì.';
  if (vh) $('#rc-all', card).onclick = () => recentView(card, '');
  body.innerHTML = '<ul class="rc"></ul><div class="rc-foot"></div>';
  const list = $('.rc', body), foot = $('.rc-foot', body);
  const load = async () => {
    foot.innerHTML = '<div class="empty sm">Đang tải…</div>';
    let d;
    try { d = await api(`stats/recent?before=${st.before}${st.vh ? `&vh=${st.vh}` : ''}`); } catch (err) { foot.innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; return; }
    if (d.off) { foot.innerHTML = ''; return; }
    if (!d.items.length && !st.before) { foot.innerHTML = '<div class="empty sm">Chưa có lượt xem nào.</div>'; return; }
    let html = '';
    for (const r of d.items) {
      const day = dayVN(r.ts);
      if (day !== st.lastDay) { st.lastDay = day; html += `<li class="rc-day">${day === dayVN(Date.now()) ? 'Hôm nay' : day === dayVN(Date.now() - 864e5) ? 'Hôm qua' : `Ngày ${day}`}</li>`; }
      const v = d.viewers[r.vh] || {};
      const place = [r.city, r.country && r.country !== 'VN' ? countryName(r.country) : ''].filter(Boolean).join(', ') || (r.country ? countryName(r.country) : '');
      const device = [r.dev, r.br, r.os].filter(Boolean).join(' · ');
      html += `<li class="rc-row"><span class="rc-t">${hhmmVN(r.ts)}</span><div class="rc-m">
        <a class="rc-p" href="${esc(r.path)}" target="_blank" rel="noopener">${esc(pageName(r.path))}</a>
        <div class="rc-tags">${st.vh ? '' : `<button type="button" class="rc-v" data-vh="${esc(r.vh)}" title="Xem mọi lượt của người này">${esc(vLabel(r.vh))}${v.n > 1 ? ` · ${v.n} lượt` : ''}</button>`}<span class="pill ${r.ret ? '' : 'good'}">${r.ret ? 'Quay lại' : 'Mới'}</span>${r.ent ? `<span class="pill">Vào từ ${esc(r.src || 'gõ thẳng')}</span>` : ''}</div>
        <div class="rc-d muted">${[place, device, r.dur ? `xem ${dur(r.dur)}` : ''].filter(Boolean).map(esc).join(' · ')}</div>
      </div></li>`;
    }
    list.insertAdjacentHTML('beforeend', html);
    if (d.items.length) st.before = d.items[d.items.length - 1].ts;
    foot.innerHTML = d.more ? '<button class="btn rc-more" type="button">Xem thêm</button>' : '<div class="empty sm">Hết.</div>';
    if (d.more) $('.rc-more', foot).onclick = load;
    $$('.rc-v', list).forEach(b => { b.onclick = () => { recentView(card, b.dataset.vh); card.scrollIntoView({ block: 'start' }); }; });
  };
  await load();
}
