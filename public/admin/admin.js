// Trang quản trị MetaCoVN. File này công khai nhưng KHÔNG chứa mật khẩu hay khoá nào:
// đăng nhập được kiểm tra ở máy chủ (Cloudflare Worker), phiên đăng nhập là cookie HttpOnly mà JS không đọc được.
import { markdown, slugify } from '/assets/md.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => (+n || 0).toLocaleString('vi-VN');
const app = $('#app');
// Ảnh lỗi thì bỏ đi (không dùng onerror="" trong HTML vì trang admin chặn mọi script viết thẳng trong trang)
document.addEventListener('error', e => { if (e.target?.tagName === 'IMG' && app.contains(e.target)) e.target.remove(); }, true);
const S = { me: null, permNames: {}, site: null, posts: [], comps: [], units: [], boards: {}, guides: {}, gsel: null, bsel: null, meta: {}, tab: 'tong-quan', edit: null, mdView: 'split' };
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
    const [st, comps, meta, units, augments] = await Promise.all([api('state'), getJson('/data/comps.json', []), getJson('/data/meta.json', {}), getJson('/data/units.json', []), getJson('/data/augments.json', [])]);
    Object.assign(S, { me: st.me, permNames: st.permNames || {}, site: st.site, posts: st.posts, boards: st.boards || {}, guides: st.guides || {}, comps, meta, units, augments });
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
  ['Biên tập đội hình', [['huong-dan', 'Hướng dẫn đội hình', 'doc'], ['vi-tri', 'Xếp vị trí', 'hex']]],
  ['Nội dung', [['thong-bao', 'Thông báo', 'bell'], ['chan-trang', 'Chân trang & mùa', 'globe'], ['bai-viet', 'Bài viết & trang', 'doc']]],
  ['Số liệu', [['doi-hinh', 'Ghim / ẩn đội hình', 'grid'], ['ti-le', 'Tỉ lệ cửa hàng', 'dice']]],
  ['Tài khoản', [['tai-khoan', 'Tài khoản của tôi', 'user'], ['bien-tap-vien', 'Biên tập viên', 'users'], ['nhat-ky', 'Nhật ký thao tác', 'list']]],
];
// mục nào cần quyền gì (chủ web có tất cả)
// Thanh mục chính dưới đáy màn hình điện thoại
const TABBAR = [['tong-quan', 'Tổng quan', 'home'], ['huong-dan', 'Hướng dẫn', 'doc'], ['vi-tri', 'Vị trí', 'hex'], ['bai-viet', 'Bài viết', 'list']];
const NEED = { 'chan-trang': 'site', 'huong-dan': 'comps', 'vi-tri': 'comps', 'thong-bao': 'site', 'bai-viet': 'posts', 'doi-hinh': 'site', 'ti-le': 'site', 'bien-tap-vien': 'users', 'nhat-ky': 'audit' };
const allowed = k => !NEED[k] || (S.me?.perms || []).includes(NEED[k]);
const VIEWS = {
  'tong-quan': ['Tổng quan', 'Tình trạng số liệu đang hiện trên web.', overview],
  'thong-bao': ['Thông báo', 'Dải chữ ngắn ở đầu mọi trang.', notice],
  'chan-trang': ['Chân trang & mùa', 'Tên mùa ở banner trang chủ và link mạng xã hội ở chân trang.', footerView],
  'bai-viet': ['Bài viết & trang', 'Bài soạn ở đây hiện trên web sau 1–2 phút, không cần đẩy code lại.', posts],
  'doi-hinh': ['Đội hình', 'Ghim đội hình lên mục Đề cử hoặc ẩn đội hình có số liệu lỗi. Số liệu không bị sửa.', comps],
  'vi-tri': ['Xếp vị trí', 'Cách xếp tướng trên bàn cờ cho từng đội hình. Riot không có dữ liệu vị trí nên phần này nhập tay.', boardsView],
  'huong-dan': ['Hướng dẫn đội hình', 'Tên hiển thị, tướng đầu trận, điều kiện chơi, mẹo mở khoá, nâng cấp ưu tiên, lõi nên chọn, ghi chú trang bị, mẹo bổ sung — hiện ở trang chi tiết đội hình.', guidesView],
  'tai-khoan': ['Tài khoản của tôi', 'Đổi mật khẩu và bật mã xác thực 2 lớp để bảo vệ tài khoản.', myAccount],
  'bien-tap-vien': ['Biên tập viên', 'Tạo tài khoản cho người viết hướng dẫn đội hình, bài viết… và chọn họ được làm gì.', usersView],
  'nhat-ky': ['Nhật ký thao tác', '300 thao tác gần nhất: ai làm gì, lúc nào, từ IP nào.', auditView],
  'ti-le': ['Tỉ lệ cửa hàng', 'Dùng cho trang Máy Tính Roll (tỉ lệ ra tướng và vàng lên cấp).', odds],
};
function counts() {
  return { 'huong-dan': Object.keys(S.guides || {}).length || '', 'vi-tri': Object.keys(S.boards || {}).length || '', 'bai-viet': S.posts.length || '', 'doi-hinh': (S.site.pinned || []).length ? `${S.site.pinned.length} ghim` : '' };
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
    <nav class="adm-tabbar" aria-label="Mục chính">${TABBAR.filter(([k]) => allowed(k)).map(([k, l, i]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${ico(i)}<span>${l}</span></button>`).join('')}<button id="tb-more" class="${TABBAR.some(([k]) => k === S.tab) ? '' : 'on'}">${ico('menu')}<span>Thêm</span></button></nav>`;
  $$('.adm-nav button, .adm-tabbar button[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; S.edit = null; app.classList.remove('nav-open'); render(); window.scrollTo(0, 0); });
  $('#tb-more').onclick = () => app.classList.add('nav-open');
  $('#scrim').onclick = () => app.classList.remove('nav-open');
  $('#logout').onclick = async () => { try { await api('logout', { method: 'POST' }); } catch { /* bỏ qua */ } loginView('Đã đăng xuất.'); };
  const [title, desc, fn] = VIEWS[S.tab];
  head({ title, desc });
  fn($('#view'));
}
function head({ title, desc = '', crumb = '', acts = '' }) {
  $('#head').innerHTML = `<button class="adm-menu" id="menu" aria-label="Mở menu">${ico('menu')}</button>
    <div>${crumb ? `<div class="crumb">${crumb}</div>` : ''}<h1>${esc(title)}</h1>${desc ? `<p>${esc(desc)}</p>` : ''}</div><div class="acts">${acts}</div>`;
  $('#menu').onclick = () => app.classList.toggle('nav-open');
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

// ---------- tổng quan
function ago(ts) {
  if (!ts) return '–';
  const m = Math.round((Date.now() - ts) / 60000);
  return m < 60 ? `${m} phút trước` : m < 48 * 60 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`;
}
function overview(el) {
  const m = S.meta, age = m.updatedAt ? (Date.now() - m.updatedAt) / 3600e3 : null;
  const health = m.demo ? ['bad', 'Dữ liệu giả lập', 'Web đang hiện số liệu mẫu. Chạy 3-LAY-SO-LIEU-THAT.bat trên máy có Riot API key để lấy số liệu thật.']
    : age == null ? ['bad', 'Chưa có số liệu', 'Chưa có lần cập nhật nào.']
      : age > 13 ? ['warn', 'Số liệu cũ', `Lần cập nhật cuối ${ago(m.updatedAt)}. Kiểm tra máy tính chạy cập nhật tự động mỗi 6 giờ.`]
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
  el.innerHTML = `<div class="alert ${health[0]}"><span class="status ${health[0]}">${health[1]}</span><span>${esc(health[2])}</span></div>
    <section class="card"><dl class="stats">
      <div><dt>Mùa</dt><dd>${esc(m.set ?? '–')}</dd></div>
      <div><dt>Bản cập nhật</dt><dd>${esc(m.patchLabel || m.patch || '–')}</dd></div>
      <div><dt>Trận đã tính</dt><dd>${nf(m.matches)}<small>${nf(m.boards)} đội</small></dd></div>
      <div><dt>Đội hình</dt><dd>${nf(S.comps.length)}</dd></div>
    </dl></section>
    <section class="card"><div class="card-h"><h2>Chi tiết</h2><span class="muted">Số liệu do máy tính của bạn đẩy lên, trang này chỉ xem</span></div>
      <table class="kv">${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table></section>
    <p class="muted" style="font-size:12.5px;margin:0">Dòng miễn trừ trách nhiệm của Riot Games luôn hiện ở chân mọi trang và không sửa được từ đây.</p>`;
}

// ---------- thông báo
function notice(el) {
  const a = S.site.announcement;
  el.innerHTML = `<form class="card" id="f-notice">
    <div class="card-h"><h2>Dải thông báo</h2><span class="muted" id="cnt"></span></div>
    <div class="card-b form">
      <label class="check"><input type="checkbox" name="useEnv" ${a == null ? 'checked' : ''}> Dùng nội dung trong file .env (ANNOUNCEMENT)</label>
      <label class="field"><span>Nội dung</span><textarea class="textarea" name="text" maxlength="500" rows="3" ${a == null ? 'disabled' : ''}>${esc(a || '')}</textarea><small>Tối đa 500 ký tự. Để trống thì không hiện dải thông báo.</small></label>
      <div class="field"><span>Xem trước</span><div class="preview-bar" id="pv"></div></div>
    </div>
    <div class="card-f"><button class="btn primary">Lưu</button></div></form>`;
  const f = $('#f-notice');
  const upd = () => { $('#cnt').textContent = `${f.text.value.length}/500`; $('#pv').textContent = f.useEnv.checked ? '(lấy từ .env)' : (f.text.value.trim() || '(không hiện)'); };
  f.useEnv.onchange = () => { f.text.disabled = f.useEnv.checked; upd(); };
  f.text.oninput = upd; upd();
  f.onsubmit = e => { e.preventDefault(); busy($('button.primary', f), async () => { try { await saveSite({ announcement: f.useEnv.checked ? null : f.text.value }); } catch (err) { toast(err.message, true); } }); };
}

// ---------- chân trang & tên mùa
function footerView(el) {
  const so = S.site.social || {};
  const NETS = [['facebook', 'Facebook', 'https://facebook.com/…'], ['tiktok', 'TikTok', 'https://tiktok.com/@…'], ['youtube', 'YouTube', 'https://youtube.com/@…'], ['discord', 'Discord', 'https://discord.gg/…'], ['zalo', 'Zalo', 'https://zalo.me/…']];
  el.innerHTML = `<form class="card" id="f-foot"><div class="card-h"><h2>Banner mùa</h2></div><div class="card-b form">
      <label class="field"><span>Tên mùa</span><input class="input" name="seasonName" maxlength="60" value="${esc(S.site.seasonName || '')}" placeholder="${esc(S.meta.seasonName || 'Ví dụ: Nhạc Hội Muôn Màu')}"><small>Để trống thì dùng tên có sẵn theo số mùa (${esc(S.meta.seasonName || 'chưa có')}).</small></label></div>
    <div class="card-h"><h2>Mạng xã hội ở chân trang</h2></div><div class="card-b form">
      ${NETS.map(([k, l, ph]) => `<label class="field"><span>${l}</span><input class="input" name="${k}" maxlength="200" value="${esc(so[k] || '')}" placeholder="${ph}"></label>`).join('')}
      <small class="muted">Để trống mạng nào thì không hiện biểu tượng đó. Email liên hệ lấy từ .env (CONTACT_EMAIL).</small></div>
    <div class="card-f"><button class="btn primary">Lưu</button></div></form>`;
  const f = $('#f-foot');
  f.onsubmit = e => { e.preventDefault(); busy($('button.primary', f), async () => {
    const social = Object.fromEntries(NETS.map(([k]) => [k, f[k].value.trim()]).filter(([, v]) => v));
    const bad = Object.keys(social).find(k => !/^https:\/\//.test(social[k]));
    if (bad) return toast(`Link ${bad} phải bắt đầu bằng https://`, true);
    try { await saveSite({ social, seasonName: f.seasonName.value.trim() || null }); const dropped = Object.keys(social).filter(k => !(S.site.social || {})[k]); if (dropped.length) toast(`Link ${dropped.join(', ')} không đúng địa chỉ của mạng đó nên chưa lưu`, true); } catch (err) { toast(err.message, true); }
  }); };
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
        <td class="num">${(+c.avg).toFixed(2)}</td><td class="num">${c.top4 != null ? `${(+c.top4).toFixed(1)}%` : '–'}</td><td class="num">${nf(c.games)}</td>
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
  const top = [...S.comps].filter(c => c.tier === 'S' || c.tier === 'A').sort((a, b) => a.avg - b.avg).slice(0, 8);
  const L = [];
  L.push(`Tổng kết meta **bản ${patch}** từ ${nf(meta.boards || 0)} đội hình đã phân tích${m && !m.none ? `, so với bản ${m.from}` : ''}. Số liệu tự động, chỉ mang tính tham khảo.`, '');
  L.push('## Đội hình mạnh nhất', '', '| Đội hình | Hạng | Vị trí TB | Top 4 | Tỉ lệ chọn |', '|---|---|---|---|---|');
  for (const c of top) L.push(`| [${c.name}](/comps/${c.id}/) | ${c.tier} | ${f2(c.avg)} | ${(+c.top4).toFixed(1)}% | ${(+c.pick).toFixed(2)}% |`);
  L.push('', '_Viết vài câu nhận xét vì sao các đội hình này mạnh._', '');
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
  } else L.push('_Chưa đủ trận bản trước để so sánh lên, xuống._');
  const p = newPost('post');
  return { ...p, title: `Tổng kết meta DTCL bản ${patch}: đội hình mạnh nhất, ai lên ai xuống`, slug: slugify(`tong-ket-meta-ban-${patch}`), category: 'Cập Nhật', body: L.join('\n') };
}
function posts(el) {
  if (S.edit) return editor(el, S.edit);
  head({ ...{ title: VIEWS['bai-viet'][0], desc: VIEWS['bai-viet'][1] }, acts: '<button class="btn" id="patch-draft" title="Tự soạn bản nháp từ số liệu bản mới nhất">Nháp tổng kết bản mới</button><button class="btn" id="new-page">Trang hướng dẫn mới</button><button class="btn primary" id="new-post">Bài viết mới</button>' });
  const list = [...S.posts].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  el.innerHTML = `<section class="card">
    ${list.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Tiêu đề</th><th>Loại</th><th>Ngày</th><th>Trạng thái</th><th></th></tr></thead><tbody>
    ${list.map(p => `<tr><td><b>${esc(p.title)}</b><a class="sub mono" href="/${esc(p.slug)}/" target="_blank" rel="noopener">/${esc(p.slug)}/</a></td>
      <td>${p.type === 'post' ? `Bài viết <span class="sub">${esc(p.category || '')}</span>` : `Trang <span class="sub">${esc(p.group || '')}</span>`}</td><td>${esc(p.date)}</td>
      <td>${p.published ? '<span class="status good">Đã đăng</span>' : '<span class="status warn">Bản nháp</span>'}</td>
      <td class="acts"><button class="btn link" data-edit="${esc(p.slug)}">Sửa</button><button class="btn link danger" data-del="${esc(p.slug)}">Xoá</button></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Chưa có bài nào soạn từ trang này.</div>'}
    <div class="card-f"><span class="hint">Bài trong thư mục content/ trên máy vẫn hiện như cũ. Bài soạn ở đây có cùng đường dẫn sẽ thay bài đó.</span></div></section>`;
  $('#new-post').onclick = () => { S.edit = newPost('post'); render(); };
  $('#new-page').onclick = () => { S.edit = newPost('page'); render(); };
  $('#patch-draft').onclick = async () => {
    try { const d = await patchDraft(); if (S.posts.some(x => x.slug === d.slug)) d.slug += '-' + Date.now().toString(36).slice(-4); S.edit = d; render(); toast('Đã soạn bản nháp, hãy đọc lại và thêm nhận xét trước khi đăng'); } catch (err) { toast('Không soạn được: ' + err.message, true); }
  };
  $$('[data-edit]', el).forEach(b => b.onclick = () => { S.edit = { ...S.posts.find(p => p.slug === b.dataset.edit) }; render(); });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const p = S.posts.find(x => x.slug === b.dataset.del);
    if (!confirm(`Xoá "${p.title}"? Không khôi phục được.`)) return;
    try { await api(`posts/${p.slug}`, { method: 'DELETE' }); S.posts = S.posts.filter(x => x.slug !== p.slug); toast('Đã xoá'); render(); } catch (err) { toast(err.message, true); }
  });
}
function editor(el, p) {
  const kind = p.type === 'post' ? 'bài viết' : 'trang';
  head({ title: p.isNew ? `Soạn ${kind} mới` : `Sửa ${kind}`, crumb: 'Bài viết & trang', acts: '<button type="button" class="btn" id="back">Về danh sách</button>' });
  el.innerHTML = `<form id="f-post" class="editor">
    <div class="main">
      <input class="title-input" name="title" maxlength="160" required placeholder="Tiêu đề" value="${esc(p.title)}">
      <section class="card">
        <div class="card-h"><h2>Nội dung</h2><div class="seg" id="seg">${[['edit', 'Soạn'], ['split', 'Song song'], ['prev', 'Xem trước']].map(([k, l]) => `<button type="button" data-v="${k}" class="${S.mdView === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="md-wrap" id="mdw"><div class="md-edit"><textarea name="body" spellcheck="false" placeholder="Viết bằng Markdown">${esc(p.body || '')}</textarea></div><div class="md-prev content" id="preview"></div></div>
        <div class="md-help"><code>## Tiêu đề</code> <code>**đậm**</code> <code>*nghiêng*</code> <code>- danh sách</code> <code>| bảng |</code> <code>&gt; trích dẫn</code> <code>[chữ](https://…)</code> <code>![mô tả](https://…)</code>. Không dùng logo Riot; hình trong game theo chính sách Legal Jibber Jabber.</div>
      </section>
      <section class="card"><div class="card-h"><h2>Hiển thị</h2></div><div class="card-b form">
        <label class="field"><span>Tóm tắt</span><textarea class="textarea" name="excerpt" maxlength="300" rows="2">${esc(p.excerpt && !p.isNew ? p.excerpt : '')}</textarea><small>Hiện ở danh sách bài và kết quả Google. Để trống thì lấy đoạn đầu bài.</small></label>
        <div class="field"><span>Ảnh bìa</span>
          <div class="cover-box" id="cover-box">${p.cover ? `<img src="${esc(p.cover)}" alt="">` : '<span class="muted">Chưa có ảnh bìa — web sẽ tự lấy ảnh Linh Thú.</span>'}</div>
          <div class="cover-acts"><label class="btn" id="cover-pick">Tải ảnh từ máy<input type="file" id="cover-file" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="btn link danger" id="cover-clear"${p.cover ? '' : ' hidden'}>Bỏ ảnh bìa</button></div>
          <input class="input" name="cover" maxlength="300" value="${esc(p.cover || '')}" placeholder="Hoặc dán link ảnh: https://…" style="margin-top:8px">
          <small>Ảnh tự cắt theo khung 1200×630 (tỉ lệ ảnh chia sẻ Facebook/Zalo) và nén nhỏ. Nên chọn ảnh ngang, chủ thể ở giữa. Không dùng logo Riot.</small></div>
      </div></section>
    </div>
    <div class="side">
      <section class="card"><div class="card-h"><h2>Đăng bài</h2>${p.published ? '<span class="status good">Đã đăng</span>' : '<span class="status warn">Bản nháp</span>'}</div>
        <div class="card-b form">
          <label class="check"><input type="checkbox" name="published" ${p.published ? 'checked' : ''}> Hiện công khai trên web</label>
          <label class="field"><span>Ngày</span><input class="input" name="date" type="date" value="${esc(p.date)}"></label>
        </div>
        <div class="card-f"><button class="btn primary">Lưu</button></div></section>
      <section class="card"><div class="card-h"><h2>Thông tin</h2></div><div class="card-b form">
        <label class="field"><span>Đường dẫn</span><input class="input mono" name="slug" maxlength="120" pattern="[a-z0-9\\-]*" value="${esc(p.slug)}" placeholder="vi-du-ban-cap-nhat"><small>Để trống thì tạo từ tiêu đề.</small></label>
        ${p.type === 'post' ? `<label class="field"><span>Tác giả</span><input class="input" name="author" maxlength="80" value="${esc(p.author || '')}" placeholder="${esc(S.meta.author || 'Phạm Thành Long')}"><small>Để trống thì dùng tên mặc định.</small></label>` : ''}
        ${p.type === 'post' ? `<label class="field"><span>Chuyên mục</span><select class="select" name="category">${['Tin Tức', 'Cập Nhật', 'Hướng Dẫn', ...(p.category && !['Tin Tức', 'Cập Nhật', 'Hướng Dẫn'].includes(p.category) ? [p.category] : [])].map(c => `<option ${c === (p.category || 'Tin Tức') ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`
    : `<label class="field"><span>Nhóm</span><input class="input" name="group" maxlength="60" value="${esc(p.group || '')}"><small>Hiện trong menu Bảng Tỷ Lệ.</small></label>`}
      </div></section>
    </div></form>`;
  const f = $('#f-post');
  const prev = () => { $('#preview').innerHTML = markdown(f.body.value).html || '<p class="muted">Chưa có nội dung.</p>'; };
  const view = () => { $('#mdw').className = `md-wrap${S.mdView === 'edit' ? ' only-edit' : S.mdView === 'prev' ? ' only-prev' : ''}`; $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.mdView)); };
  $$('#seg button').forEach(b => b.onclick = () => { S.mdView = b.dataset.v; view(); });
  f.body.oninput = prev; prev(); view();
  f.title.oninput = () => { if (p.isNew && !f.slug.dataset.touched) f.slug.value = slugify(f.title.value); };
  f.slug.oninput = () => { f.slug.dataset.touched = 1; };
  $('#back').onclick = () => { S.edit = null; render(); };
  // Ảnh bìa: cắt giữa về 1200x630, nén WebP trong trình duyệt rồi tải lên
  const coverShow = url => {
    $('#cover-box').innerHTML = url ? `<img src="${esc(url)}" alt="">` : '<span class="muted">Chưa có ảnh bìa — web sẽ tự lấy ảnh Linh Thú.</span>';
    $('#cover-clear').hidden = !url;
  };
  f.cover.oninput = () => coverShow(/^(https:\/\/|\/(?!\/))/.test(f.cover.value.trim()) ? f.cover.value.trim() : '');
  $('#cover-clear').onclick = () => { f.cover.value = ''; coverShow(''); };
  $('#cover-file').onchange = async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return toast('Ảnh lớn quá 15 MB', true);
    const pick = $('#cover-pick'); pick.classList.add('busy');
    try {
      const src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Không đọc được tệp')); r.readAsDataURL(file); });
      const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Tệp không phải ảnh')); i.src = src; });
      const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H;
      const k = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      let data = '';
      for (const q of [0.85, 0.75, 0.62, 0.5]) { data = c.toDataURL('image/webp', q); if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', q); if (data.length * 0.75 < 650 * 1024) break; }
      const r = await api('upload', { method: 'POST', body: { data } });
      f.cover.value = r.url; coverShow(r.url);
      toast(`Đã tải ảnh bìa (${Math.round(data.length * 0.75 / 1024)} KB). Bấm Lưu để áp dụng.`);
    } catch (err) { toast(err.message, true); }
    finally { pick.classList.remove('busy'); }
  };
  f.onsubmit = e => {
    e.preventDefault();
    busy($('button.primary', f), async () => {
      const data = Object.fromEntries(new FormData(f)); data.published = f.published.checked; data.type = p.type;
      const slug = slugify(data.slug || data.title);
      if (!slug) return toast('Thiếu đường dẫn', true);
      try {
        const r = await api(`posts/${p.isNew ? slug : p.slug}`, { method: 'PUT', body: { ...data, slug } });
        S.posts = [r.post, ...S.posts.filter(x => x.slug !== p.slug && x.slug !== r.post.slug)];
        S.edit = null; toast(r.post.published ? 'Đã đăng. Web hiện bài sau 1–2 phút.' : 'Đã lưu bản nháp.'); render();
      } catch (err) { toast(err.message, true); }
    });
  };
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
  const heroes = [...c.units].sort((a, b) => (b.carry - a.carry) || (b.cost - a.cost)).map(u => heroOf(u.id)).filter(Boolean).slice(0, 2);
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
  const core = heroOf(carry?.id) || heroes[0] || null;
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
      <div class="bd-items">${S.comps.map(x => `<button data-k="${esc(x.key)}" data-n="${esc(slugify((G[x.key]?.name || '') + ' ' + x.name))}" class="${x.key === c.key ? 'on' : ''}">${x.tier ? `<span class="tier ${esc(x.tier)}">${esc(x.tier)}</span>` : ''}<b>${esc(G[x.key]?.name || x.name)}</b>${G[x.key] ? '<span class="status good">Đã viết</span>' : ''}</button>`).join('')}</div></section>
    <section class="card"><div class="card-h"><h2>${esc(c.name)}</h2>${G[c.key] ? `<span class="muted">Lưu ${ago(Date.parse(G[c.key].updatedAt))}</span>` : '<span class="status warn">Chưa viết</span>'}</div>
      <div class="card-b gd-form">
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
  const heroSugs = [...new Set(c.units.map(u => heroOf(u.id)).filter(Boolean))];
  const drawCore = () => {
    const a = coreAug && AUG[coreAug];
    $('#g-core').innerHTML = coreAug ? `<button type="button" class="bd-u pick" data-core-rm title="Bấm để bỏ">${augIc(a)}<span>★ ${esc(a?.name || coreAug)} ✕</span></button>`
      : (heroSugs.length ? `<span class="muted">Gợi ý lõi riêng của tướng trong đội:</span>${heroSugs.map(x => `<button type="button" class="bd-u" data-core="${esc(x.id)}" title="${esc(x.desc || '')}">${augIc(x)}<span>${esc(x.name)}</span></button>`).join('')}` : '<span class="muted">Không phải đội hình đánh theo lõi.</span>');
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
  $$('.bd-items button', el).forEach(b => b.onclick = () => { S.gsel = b.dataset.k; render(); mobileFocus(); });
  $('#gq').oninput = ev => { const q = slugify(ev.target.value); $$('.bd-items button', el).forEach(b => { b.hidden = !!q && !b.dataset.n.includes(q); }); };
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
      <div class="bd-items">${S.comps.map(x => `<button data-k="${esc(x.key)}" data-n="${esc(slugify(x.name))}" class="${x.key === c.key ? 'on' : ''}">${x.tier ? `<span class="tier ${esc(x.tier)}">${esc(x.tier)}</span>` : ''}<b>${esc(x.name)}</b>${B[x.key] ? '<span class="status good">Đã xếp</span>' : ''}</button>`).join('')}</div></section>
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
