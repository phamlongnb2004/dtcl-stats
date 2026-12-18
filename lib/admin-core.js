// API của trang admin — dùng chung cho Cloudflare Worker (worker/index.js) và server chạy thử trên máy (server.js).
// Chỉ dùng Web API chuẩn (Request, Response, crypto.subtle) nên chạy được ở cả hai nơi.
//
// Đường dẫn:
//   GET    /api/live                 công khai: thông báo, đội hình ghim/ẩn, tỉ lệ cửa hàng, bài viết đã đăng
//   POST   /api/admin/login          { username, password, code? }  → cookie phiên (HttpOnly, 8 giờ). Có mã 2 lớp thì trả { need2fa } trước
//   GET    /api/admin/me             tài khoản đang đăng nhập + quyền
//   PUT    /api/admin/me/password    { old, password }            đổi mật khẩu (biên tập viên)
//   POST   /api/admin/me/2fa         { action: start|confirm|disable, code }  bật/tắt mã 2 lớp
//   GET    /api/admin/users          (chủ web) danh sách biên tập viên
//   PUT    /api/admin/users/:user    (chủ web) { name, perms[], password?, disabled }
//   DELETE /api/admin/users/:user    (chủ web)
//   GET    /api/admin/audit          (chủ web) nhật ký thao tác gần nhất
//   POST   /api/admin/logout
//   GET    /api/admin/state          toàn bộ cài đặt + bài viết (kể cả bản nháp)
//   PUT    /api/admin/site           { announcement, pinned[], hidden[], odds }
//   GET/PUT/DELETE /api/admin/notices  thông báo ghim / chuông / hộp nổi (KV 'notices'); PUT /api/admin/notices/auto bật tắt thông báo tự động
//   PUT    /api/admin/posts/:slug    lưu bài viết / trang (Markdown)
//   DELETE /api/admin/posts/:slug
//   PUT    /api/admin/board          { key, cells{ô: tướng}, stars{ô: sao}, note }  vị trí xếp tướng của một đội hình
//   DELETE /api/admin/board?key=…
//   PUT    /api/admin/guide          { key, name, early[], cond, unlock, prio[], prioNote, itemNote, tips }  hướng dẫn chơi một đội hình
//   DELETE /api/admin/guide?key=…
//   PUT    /api/admin/custom         { id?, name, tier, style{pick, level}, units[{id, star, items[], carry}], main }  đội hình tự soạn (không có số liệu)
//   DELETE /api/admin/custom?id=…    xoá đội hình tự soạn (kèm hướng dẫn, vị trí, lối chơi của nó)
//   PUT    /api/admin/augpick        { aug, add[compKey], hide[compKey], off }  gợi ý đội hình cho một lõi
//   DELETE /api/admin/augpick?aug=…  lõi đó về gợi ý tự động
//   PUT    /api/admin/style          { key, pick, level, stars{tướng: sao} }  sửa tay lối chơi của một đội hình (thắng phần tự tính)
//   DELETE /api/admin/style?key=…    về lại lối chơi tự tính
//
// Bảo mật: tài khoản chủ web nằm trong Cloudflare secret (ADMIN_USERNAME, ADMIN_PASSWORD); biên tập viên lưu mật khẩu dạng băm.
// Cookie phiên ký HMAC bằng ADMIN_SESSION_KEY + mật khẩu chủ web; mỗi tài khoản có số phiên bản — đổi mật khẩu/khoá tài khoản là phiên cũ hết hạn.
// Sai 8 lần trong 15 phút theo IP, hoặc 10 lần trong 30 phút theo tài khoản → khoá đăng nhập. Ghi dữ liệu phải kèm header X-Admin và cùng nguồn.
// Mọi thao tác ghi được lưu vào nhật ký (ai, lúc nào, làm gì, IP).
// Trang admin chỉ sửa được nội dung; không sửa được dòng miễn trừ trách nhiệm của Riot (nằm cố định ở chân trang).
import { markdown, plainText, slugify } from '../public/assets/md.js';
import { PERMS, OWNER_PERMS, hashPassword, checkPasswordPolicy, safeEqual, newTotpSecret, verifyTotp, totpUri, makeSession, readSession, sessionCookie, SESSION_HOURS } from './admin-auth.js';
import { publicSiteApi, adminSiteApi } from './site-api.js';
import { STYLE_PICKS, ROLL_LEVELS, TIERS } from '../public/assets/comp-edit.js';
import { discordStatus, saveDiscordConfig, testWebhook } from './discord.js';

const MAX_FAILS = 8, LOCK_SECONDS = 900, USER_FAILS = 10, USER_LOCK = 1800;
const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers },
});
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;

// ---------- ảnh (ảnh bìa bài viết): lưu trong KV dạng base64, phát ra ở /api/img/<id>
const IMG_MAX = 700 * 1024; // byte sau khi giải mã; admin tự nén về 1200x630 WebP nên thường chỉ 60–200 KB
const IMG_TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
const b64ToBytes = b64 => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
function sniffImage(u) {
  if (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
  if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return 'image/png';
  if (u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50) return 'image/webp';
  return null;
}
const randomId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');


// ---------- thông báo (thanh ghim / chuông / hộp nổi)
const NOTICE_ICONS = ['zalo', 'facebook', 'tiktok', 'youtube', 'discord', 'news', 'gift', 'tool', 'trophy'];
const NOTICE_KINDS = ['bar', 'bell', 'popup'], NOTICE_TONES = ['gold', 'blue', 'green', 'red', 'discord'];
// Link mẫu trong các mẫu có sẵn ở admin: không cho đăng khi chưa thay bằng link thật (lưu nháp vẫn được)
const NOTICE_SAMPLE = /zalo\.me\/g\/ma-nhom-cua-ban|facebook\.com\/ten-fanpage|tiktok\.com\/@ten-kenh|forms\.gle\/ma-form|discord\.gg\/ma-moi/i;
const DISCORD_INVITE = /^https:\/\/(www\.)?(discord\.gg\/[\w-]{2,40}|discord\.com\/invite\/[\w-]{2,40})\/?$/;
const NOTICE_PAGES = ['home', 'comps', 'units', 'items', 'augments', 'traits', 'posts', 'tools'];
const NOTICE_AUTO = { data: true, posts: true };
function cleanNotice(b, prev) {
  const big = b.kind === 'popup';
  const text = str(b.text, big ? 600 : 300);
  if (!text) throw new Error('Nội dung thông báo đang trống');
  const img = big ? str(b.img, 200) : '';
  if (img && !/^\/api\/img\/[\w-]+\.(webp|jpg|png)$/.test(img)) throw new Error('Ảnh thông báo không đúng');
  const href = str(b.href, 300);
  if (href && !/^(\/[^\s]*|https:\/\/[^\s]+)$/.test(href)) throw new Error('Link phải bắt đầu bằng / (trang trong web) hoặc https://');
  const live = b.status !== 'draft' && b.status !== 'off';
  if (live && NOTICE_SAMPLE.test(href)) throw new Error('Ô "Dẫn tới" vẫn là link mẫu. Dán link thật của bạn rồi đăng (hoặc bấm Lưu nháp).');
  if (live && big && b.icon === 'discord' && !DISCORD_INVITE.test(href)) throw new Error('Cửa sổ Discord cần link mời thật, dạng https://discord.gg/… (Discord › server › Mời mọi người › Sao chép link, nên chọn "Không bao giờ hết hạn").');
  const t = v => { const n = Date.parse(v); return Number.isFinite(n) ? n : null; };
  const start = t(b.start), end = b.end == null || b.end === '' ? null : t(b.end);
  if (b.end && end == null) throw new Error('Ngày gỡ không đúng');
  if (end != null && end <= (start || Date.now())) throw new Error('Ngày gỡ phải sau lúc bắt đầu');
  return {
    id: prev?.id || randomId().slice(0, 12),
    kind: NOTICE_KINDS.includes(b.kind) ? b.kind : 'bar',
    tone: NOTICE_TONES.includes(b.tone) ? b.tone : 'gold',
    text, btn: href ? str(b.btn, 40) : '', href,
    title: big ? str(b.title, 90) : '', img,
    freq: big && ['once', 'day', 'visit'].includes(b.freq) ? b.freq : 'once',
    icon: big && NOTICE_ICONS.includes(b.icon) ? b.icon : '',
    pledge: big && b.pledge?.on ? cleanPledge(b.pledge, prev?.pledge, !!(href && str(b.btn, 40))) : null,
    start, end,
    pages: (Array.isArray(b.pages) ? b.pages : []).filter(x => NOTICE_PAGES.includes(x)),
    closable: b.closable !== false,
    status: b.status === 'draft' ? 'draft' : b.status === 'off' ? 'off' : 'live',
    createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now(),
  };
}
// Cam kết ủng hộ từ thiện theo lượt (chỉ cửa sổ lớn). Tiền do chủ web tự bỏ ra; web chỉ đếm và hiện tiến độ.
// source 'auto' = đếm số người (mã người xem) bấm nút chính kể từ lúc bật; 'manual' = chủ web nhập số thật (người theo dõi, thành viên nhóm…).
function cleanPledge(p, prev, hasBtn) {
  const int = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : NaN; };
  const per = int(p.per); if (!(per >= 100 && per <= 1e8)) throw new Error('Số tiền mỗi lượt phải từ 100đ trở lên');
  const goal = int(p.goal); if (!(goal >= 1 && goal <= 1e7)) throw new Error('Mục tiêu phải là số lớn hơn 0');
  const cause = str(p.cause, 120); if (!cause) throw new Error('Ghi rõ tiền ủng hộ cho ai (ví dụ: Mặt trận Tổ quốc Việt Nam)');
  const pay = str(p.pay, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(pay) || !Number.isFinite(Date.parse(pay))) throw new Error('Chọn ngày chuyển tiền');
  const source = p.source === 'manual' ? 'manual' : 'auto';
  if (source === 'auto' && !hasBtn) throw new Error('Tự đếm lượt bấm cần có nút chính: điền "Chữ trên nút" và "Dẫn tới"');
  const unit = str(p.unit, 40); if (source === 'manual' && !unit) throw new Error('Ghi đếm cái gì, ví dụ: người vào nhóm Zalo');
  const manual = source === 'manual' ? Math.max(0, Math.min(1e9, int(p.manual) || 0)) : (prev?.manual || 0);
  const proof = str(p.proof, 300); if (proof && !/^https:\/\/[^\s]+$/.test(proof)) throw new Error('Link chứng từ phải bắt đầu bằng https://');
  // ảnh chứng từ chuyển khoản tải lên ở admin (cùng kho ảnh với ảnh bìa)
  const imgs = [...new Set((Array.isArray(p.imgs) ? p.imgs : []).map(x => str(x, 200)))];
  if (imgs.some(x => !/^\/api\/img\/[\w-]+\.(webp|jpg|png)$/.test(x))) throw new Error('Ảnh chứng từ không đúng');
  if (imgs.length > 12) throw new Error('Tối đa 12 ảnh chứng từ');
  return { per, goal, cause, pay, source, unit, manual, manualAt: source === 'manual' && (manual !== prev?.manual || !prev?.manualAt) ? Date.now() : (prev?.manualAt || null), proof, imgs, since: prev?.since || Date.now() };
}
// số người đã bấm nút chính (mỗi mã người xem 1 lần, máy admin không tính) cho các cam kết đang tự đếm
async function pledgeCounts(list, cfg) {
  const out = {}, ps = list.filter(n => n.kind === 'popup' && n.pledge?.source === 'auto');
  if (!ps.length || !cfg?.data) return out;
  await Promise.all(ps.map(async n => { try { out[n.id] = await cfg.data.call('ntGoCount', n.id, n.pledge.since || 0); } catch { /* bỏ qua */ } }));
  return out;
}
const pubPledge = (n, counts) => { const p = n.pledge; if (!p) return null; const manual = p.source === 'manual';
  return { per: p.per, goal: p.goal, cause: p.cause, pay: p.pay, source: p.source, unit: manual ? p.unit : '', proof: p.proof || '', imgs: p.imgs || [], count: manual ? p.manual : (counts[n.id] ?? null), at: manual ? p.manualAt : null }; };
const isLive = (n, now = Date.now()) => n.status === 'live' && (!n.start || n.start <= now) && (n.end == null || n.end > now);
const liveNotices = (list, now = Date.now(), counts = {}) => list.filter(n => isLive(n, now))
  .map(n => { const { id, kind, tone, text, btn, href, title, img, freq, icon, pages, closable, start, createdAt } = n;
    return { id, kind, tone, text, btn, href, ...(kind === 'popup' ? { title, img, freq: freq || 'once', icon: icon || '', ...(n.pledge ? { pledge: pubPledge(n, counts) } : {}) } : {}), pages, closable, at: start || createdAt }; });

// ---------- dữ liệu
const DEFAULT_SITE = { announcement: null, pinned: [], hidden: [], odds: null, social: {}, seasonName: null, updatedAt: null };
// Link mạng xã hội ở chân trang: chỉ nhận https, đúng tên miền của từng mạng
const SOCIAL = { facebook: /^https:\/\/(www\.|m\.)?(facebook|fb)\.com\//, tiktok: /^https:\/\/(www\.)?tiktok\.com\//, youtube: /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//, discord: /^https:\/\/(www\.)?(discord\.gg|discord\.com)\//, zalo: /^https:\/\/(www\.)?zalo\.me\// };
function cleanSocial(v) { const o = {}; for (const [k, re] of Object.entries(SOCIAL)) { const u = str(v?.[k], 200); if (u && re.test(u)) o[k] = u; } return o; }
async function readJson(store, key, fb) { try { const v = await store.get(key); return v ? JSON.parse(v) : fb; } catch { return fb; } }
const str = (v, max) => (v == null ? '' : String(v)).slice(0, max).trim();
const ids = (v, max) => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, 80)).filter(x => /^[\w-]+$/.test(x)))].slice(0, max);

function cleanOdds(o) {
  if (o == null || o === '') return null;
  if (typeof o !== 'object') throw new Error('Tỉ lệ cửa hàng phải là JSON');
  const pool = {}, shop = {};
  for (let c = 1; c <= 5; c++) {
    const n = Math.round(+o.pool?.[c]);
    if (!(n >= 1 && n <= 99)) throw new Error(`Số bản tướng ${c} vàng phải từ 1 đến 99`);
    pool[c] = n;
  }
  for (const [lv, arr] of Object.entries(o.shop || {})) {
    const L = +lv;
    if (!(L >= 1 && L <= 11) || !Array.isArray(arr) || arr.length !== 5) throw new Error(`Tỉ lệ cấp ${lv} phải có đúng 5 số`);
    const v = arr.map(Number);
    const sum = v.reduce((a, b) => a + b, 0);
    if (v.some(x => !(x >= 0 && x <= 100)) || Math.abs(sum - 100) > 0.5) throw new Error(`Tỉ lệ cấp ${lv} phải cộng lại bằng 100`);
    shop[L] = v;
  }
  if (!Object.keys(shop).length) throw new Error('Thiếu bảng tỉ lệ theo cấp');
  let xp;
  if (o.xp && typeof o.xp === 'object') {
    xp = {};
    for (const [lv, n] of Object.entries(o.xp)) { const L = +lv, v = Math.round(+n); if (!(L >= 2 && L <= 11) || !(v >= 0 && v <= 200)) throw new Error(`Kinh nghiệm lên cấp ${lv} không hợp lệ`); xp[L] = v; }
  }
  return { pool, shop, xp, slots: 5, rollCost: 2, note: str(o.note, 300) || undefined };
}

function cleanPost(body, slugFromUrl) {
  const type = body.type === 'page' ? 'page' : 'post';
  const title = str(body.title, 160);
  if (!title) throw new Error('Thiếu tiêu đề');
  const slug = slugify(str(body.slug, 120)) || slugFromUrl || slugify(title);
  if (!/^[a-z0-9-]{2,120}$/.test(slug)) throw new Error('Đường dẫn chỉ gồm chữ thường không dấu, số và dấu -');
  const md = str(body.body, 100_000);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  const cover = str(body.cover, 300);
  const { html, toc } = markdown(md);
  return {
    type, slug, title, date, body: md, published: !!body.published,
    category: type === 'post' ? (str(body.category, 60) || 'Tin Tức') : null,
    author: str(body.author, 80) || null,
    group: type === 'page' ? (str(body.group, 60) || null) : null,
    cover: /^(https:\/\/|\/(?!\/))/.test(cover) ? cover : null,
    excerpt: str(body.excerpt, 300) || plainText(md).slice(0, 160),
    html, toc, admin: true, updatedAt: new Date().toISOString(),
  };
}
// Bàn cờ 4 hàng × 7 ô (ô 0–27). key = khoá đội hình "tướng chủ lực|tộc hệ chính" trong comps.json
const BOARD_KEY = /^[\w.-]{1,80}\|[\w.-]{1,80}$/;
function cleanBoard(b) {
  const key = str(b.key, 170);
  if (!BOARD_KEY.test(key)) throw new Error('Mã đội hình không hợp lệ');
  const cells = {}, stars = {};
  for (const [i, id] of Object.entries(b.cells || {})) {
    const n = +i, uid = str(id, 80);
    if (!(Number.isInteger(n) && n >= 0 && n < 28) || !/^[\w.-]+$/.test(uid)) continue;
    cells[n] = uid;
    const st = Math.round(+(b.stars || {})[i]);
    if (st >= 1 && st <= 3) stars[n] = st;
  }
  if (!Object.keys(cells).length) throw new Error('Chưa xếp tướng nào');
  return { key, value: { cells, stars, note: str(b.note, 400) || '', updatedAt: new Date().toISOString() } };
}

// Hướng dẫn đội hình (giống bài viết tay bên metatft.gg): tên hiển thị, tướng đầu trận, điều kiện chơi,
// mẹo mở khoá, nâng cấp ưu tiên, ghi chú trang bị, mẹo bổ sung. Chữ viết dạng Markdown đơn giản.
const PRIO = ['kinh-te', 'trang-bi', 'combat'];
function cleanGuide(b) {
  const key = str(b.key, 170);
  if (!BOARD_KEY.test(key)) throw new Error('Mã đội hình không hợp lệ');
  const text = v => { const md = str(v, 3000); return md ? { md, html: markdown(md).html } : null; };
  const value = {
    name: str(b.name, 80) || null,
    early: ids(b.early, 8),
    cond: text(b.cond), unlock: text(b.unlock), prioNote: text(b.prioNote), itemNote: text(b.itemNote), tips: text(b.tips),
    augs: ids(b.augs, 8), augNote: text(b.augNote),
    coreAug: /^[\w-]{3,80}$/.test(str(b.coreAug, 80)) ? str(b.coreAug, 80) : null,
    prio: [...new Set((Array.isArray(b.prio) ? b.prio : []).filter(x => PRIO.includes(x)))].slice(0, 3),
    updatedAt: new Date().toISOString(),
  };
  const filled = value.name || value.coreAug || value.early.length || value.prio.length || value.augs.length || ['cond', 'unlock', 'prioNote', 'itemNote', 'tips', 'augNote'].some(k => value[k]);
  if (!filled) throw new Error('Chưa nhập nội dung nào');
  return { key, value };
}

// Lối chơi: Reroll (cấp roll) / Lên cấp 7, 8, 9, 10 / Lên cấp đều. Sao: mốc sao cần đạt của từng tướng
const PICKS = new Set(STYLE_PICKS.map(x => x[0]));
const UID = /^[\w.-]{1,80}$/;
function cleanStyleObj(b) {
  const pick = str(b?.pick, 20);
  if (!PICKS.has(pick)) throw new Error('Chưa chọn lối chơi');
  const lv = Math.round(+b.level);
  return { pick, ...(pick === 'reroll' ? { level: ROLL_LEVELS.includes(lv) ? lv : 7 } : {}) };
}
function cleanStars(v) {
  const stars = {};
  for (const [id, n] of Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 15)) { const k = Math.round(+n); if (UID.test(id) && k >= 1 && k <= 3) stars[id] = k; }
  return stars;
}
// Gợi ý đội hình cho một lõi: thêm tay (add), bỏ bớt gợi ý tự động (hide), hoặc tắt hẳn tự động (off)
function cleanAugPick(b) {
  const aug = str(b?.aug, 80);
  if (!/^[\w.-]{2,80}$/.test(aug)) throw new Error('Mã lõi không hợp lệ');
  const keys = v => [...new Set((Array.isArray(v) ? v : []).map(k => str(k, 170)).filter(k => BOARD_KEY.test(k)))].slice(0, 12);
  return { aug, value: { add: keys(b.add), hide: keys(b.hide), off: !!b.off, updatedAt: new Date().toISOString() } };
}
function cleanStyle(b) {
  const key = str(b.key, 170);
  if (!BOARD_KEY.test(key)) throw new Error('Mã đội hình không hợp lệ');
  return { key, value: { ...cleanStyleObj(b), stars: cleanStars(b.stars), updatedAt: new Date().toISOString() } };
}
// Đội hình tự soạn: tên, hạng, lối chơi, tối đa 10 tướng (sao, tối đa 3 món đồ, chủ lực), tộc hệ chính
function cleanCustom(b, all) {
  const name = str(b.name, 60);
  if (!name) throw new Error('Thiếu tên đội hình');
  const seen = new Set();
  const units = (Array.isArray(b.units) ? b.units : []).map(x => {
    const id = str(x?.id, 80);
    if (!UID.test(id) || seen.has(id)) return null;
    seen.add(id);
    const st = Math.round(+x.star);
    const items = (Array.isArray(x.items) ? x.items : []).map(i => str(i, 80)).filter(i => UID.test(i)).slice(0, 3);
    return { id, star: st >= 1 && st <= 3 ? st : 2, items, carry: !!x.carry };
  }).filter(Boolean);
  if (units.length < 3) throw new Error('Đội hình cần ít nhất 3 tướng');
  if (units.length > 10) throw new Error('Tối đa 10 tướng');
  let id = str(b.id, 60);
  if (!/^[a-z0-9-]{2,60}$/.test(id) || !all[id]) {
    const base = (slugify(name) || 'doi-hinh').slice(0, 50);
    id = base; for (let k = 2; all[id]; k++) id = `${base}-${k}`;
  }
  const main = str(b.main, 80);
  return { id, value: {
    id, name, tier: TIERS.includes(b.tier) ? b.tier : 'B', style: cleanStyleObj(b.style), units,
    main: UID.test(main) ? main : null, createdAt: all[id]?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
  } };
}

const publicPost = p => { const { body, published, admin, updatedAt, ...rest } = p; return rest; };

// ---------- xử lý request
// store: { get(key) → string|null, put(key, value, { expirationTtl }), delete(key) }
// cfg:   { password, sessionKey, ip, setupHint }

// ---------- Tự động cập nhật: key Riot + Deploy Hook lưu trong KV, không bao giờ trả về trình duyệt
const KEY_TTL = 24 * 3600e3; // key dev của Riot hết hạn sau 24 giờ
const RIOT_KEY_RE = /^RGAPI-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOOK_RE = /^https:\/\/api\.cloudflare\.com\/client\/v4\/workers\/builds\/deploy_hooks\/[A-Za-z0-9-]{8,80}$/;

export async function autoStatus(store) {
  const [k, hook, last, crawl, log] = await Promise.all([readJson(store, 'auto:riot', null), store.get('auto:hook'), readJson(store, 'auto:last', null), readJson(store, 'auto:crawl', null), readJson(store, 'auto:crawl-log', [])]);
  const crawlLog = (Array.isArray(log) ? log : []).slice(-20).map(x => ({ at: x.at, ok: x.ok !== false, total: x.total || 0, s: Object.fromEntries(Object.entries(x.servers || {}).map(([pf, v]) => [pf, v?.saved || 0])) }));
  if (crawl?.at && !crawlLog.some(x => x.at === crawl.at)) crawlLog.push({ at: crawl.at, ok: crawl.ok !== false, total: crawl.total || 0, s: Object.fromEntries(Object.entries(crawl.servers || {}).map(([pf, v]) => [pf, v?.saved || 0])) });
  const age = k?.savedAt ? Date.now() - k.savedAt : null;
  return { hasKey: !!k?.key, keySavedAt: k?.savedAt || null, keyExpiresAt: k?.savedAt ? k.savedAt + KEY_TTL : null, keyFresh: age != null && age < KEY_TTL,
    keyTail: k?.key ? k.key.slice(-4) : null, hasHook: !!hook, last, crawl, crawlLog, every: 6 };
}

// Báo Cloudflare build lại (build sẽ tự đọc key trong KV, lấy trận, sao lưu, đẩy web)
export async function triggerBuild(store, by, { force = false } = {}) {
  const st = await autoStatus(store);
  let rec;
  if (!st.hasHook) rec = { ok: false, msg: 'Chưa có link Deploy Hook' };
  else if (!force && !st.keyFresh) rec = { ok: false, msg: st.hasKey ? 'Key Riot đã quá 24 giờ, bỏ qua để đỡ tốn phút build. Dán key mới để chạy tiếp.' : 'Chưa có key Riot' };
  else {
    try {
      const r = await fetch(await store.get('auto:hook'), { method: 'POST' });
      rec = r.ok ? { ok: true, msg: 'Đã báo Cloudflare build (khoảng 15–20 phút sau web có số liệu mới)' } : { ok: false, msg: `Cloudflare trả lỗi ${r.status}` };
    } catch (e) { rec = { ok: false, msg: 'Không gọi được Cloudflare: ' + e.message }; }
  }
  rec = { ...rec, at: Date.now(), by };
  await store.put('auto:last', JSON.stringify(rec));
  return rec;
}

export async function handleApi(req, store, cfg) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, '');
  const method = req.method;

  if (p === '/api/live' && (method === 'GET' || method === 'HEAD')) {
    if (!store) return json({ site: DEFAULT_SITE, notices: [], noticeAuto: NOTICE_AUTO, boards: {}, guides: {}, custom: {}, styles: {}, augpicks: {}, posts: [], pages: [] }, 200, { 'Cache-Control': 'public, max-age=60' });
    const [site, posts, boards, guides, custom, styles, augpicks, notices, nauto] = await Promise.all([readJson(store, 'site', DEFAULT_SITE), readJson(store, 'posts', []), readJson(store, 'boards', {}), readJson(store, 'guides', {}), readJson(store, 'custom', {}), readJson(store, 'styles', {}), readJson(store, 'augpicks', {}), readJson(store, 'notices', []), readJson(store, 'notices:auto', NOTICE_AUTO)]);
    const pub = posts.filter(x => x.published);
    const counts = await pledgeCounts(notices.filter(n => isLive(n)), cfg);
    return json({ site: { ...DEFAULT_SITE, ...site }, notices: liveNotices(notices, Date.now(), counts), noticeAuto: { ...NOTICE_AUTO, ...nauto }, boards, guides, custom, styles, augpicks, posts: pub.filter(x => x.type === 'post').map(publicPost), pages: pub.filter(x => x.type === 'page').map(publicPost) },
      200, { 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex' });
  }

  const im = p.match(/^\/api\/img\/([a-f0-9]{24})\.(webp|jpg|png)$/);
  if (im && (method === 'GET' || method === 'HEAD')) {
    const rec = store ? await readJson(store, `img:${im[1]}`, null) : null;
    if (!rec?.d) return new Response('Không tìm thấy ảnh', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return new Response(method === 'HEAD' ? null : b64ToBytes(rec.d), { status: 200, headers: {
      'Content-Type': rec.t, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Cross-Origin-Resource-Policy': 'cross-origin',
    } });
  }

  if (p.startsWith('/api/hit') || p.startsWith('/api/feedback')) {
    try { const r = await publicSiteApi(req, url, p, cfg); if (r) return r; }
    catch (e) { return json({ error: e.message || 'Yêu cầu không hợp lệ' }, 400); }
  }

  if (!p.startsWith('/api/admin')) return json({ error: 'Không tìm thấy' }, 404);
  if (!store || !cfg.password || !cfg.sessionKey) return json({ error: cfg.setupHint || 'Trang admin chưa được cài đặt.', setup: true }, 503);

  // chặn ghi dữ liệu từ trang khác (CSRF): bắt buộc header riêng + cùng nguồn
  if (method !== 'GET') {
    const origin = req.headers.get('Origin');
    if (req.headers.get('X-Admin') !== '1' || (origin && origin !== url.origin)) return json({ error: 'Yêu cầu không hợp lệ' }, 403);
  }

  const ip = (cfg.ip || 'unknown').slice(0, 64);
  const ownerName = (cfg.ownerUser || 'admin').toLowerCase();
  const audit = async (who, action, detail = '') => {
    const log = await readJson(store, 'audit', []);
    log.unshift({ t: new Date().toISOString(), u: who, a: action, d: String(detail).slice(0, 160), ip });
    await store.put('audit', JSON.stringify(log.slice(0, 300)));
  };
  // Tài khoản: chủ web (thông tin trong secret, phần phụ trong KV "owner") hoặc biên tập viên (KV "users")
  const loadAccount = async name => {
    if (name === ownerName) {
      const o = await readJson(store, 'owner', {});
      return { u: ownerName, owner: true, role: 'owner', name: o.name || 'Chủ web', perms: OWNER_PERMS, v: o.v || 1, totp: o.totp || null, meta: o };
    }
    const users = await readJson(store, 'users', {});
    const x = users[name];
    return x ? { u: name, owner: false, role: 'editor', name: x.name || name, perms: x.perms || [], v: x.v || 1, totp: x.totp || null, disabled: !!x.disabled, rec: x, users } : null;
  };
  const saveAccountMeta = async (acc, patch) => {
    if (acc.owner) { await store.put('owner', JSON.stringify({ ...(await readJson(store, 'owner', {})), ...patch })); return; }
    const users = await readJson(store, 'users', {});
    if (!users[acc.u]) throw new Error('Tài khoản không còn tồn tại');
    users[acc.u] = { ...users[acc.u], ...patch };
    await store.put('users', JSON.stringify(users));
  };

  if (p === '/api/admin/login' && method === 'POST') {
    const ipKey = `rl:${ip}`;
    const ipFails = +(await store.get(ipKey)) || 0;
    if (ipFails >= MAX_FAILS) return json({ error: 'Đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.' }, 429);
    let b = {};
    try { b = await req.json(); } catch { /* bỏ qua */ }
    const username = str(b.username, 40).toLowerCase(), pw = String(b.password || '');
    const userKey = `rlu:${username}`;
    const userFails = +(await store.get(userKey)) || 0;
    if (userFails >= USER_FAILS) return json({ error: 'Tài khoản tạm khoá do đăng nhập sai nhiều lần. Thử lại sau 30 phút.' }, 429);
    const fail = async (msg = 'Sai tên đăng nhập hoặc mật khẩu') => {
      await store.put(ipKey, String(ipFails + 1), { expirationTtl: LOCK_SECONDS });
      if (username) await store.put(userKey, String(userFails + 1), { expirationTtl: USER_LOCK });
      return json({ error: msg }, 401);
    };
    const acc = USERNAME.test(username) || username === ownerName ? await loadAccount(username) : null;
    let ok = false;
    if (acc?.owner) ok = pw.length <= 200 && await safeEqual(pw, cfg.password, cfg.sessionKey);
    else if (acc && !acc.disabled && pw.length <= 200) ok = await safeEqual((await hashPassword(pw, acc.rec.salt, acc.rec.iter)).hash, acc.rec.hash, cfg.sessionKey);
    else await hashPassword(pw || 'x'); // tốn thời gian như nhau dù sai tên đăng nhập (không đoán được tên nào tồn tại)
    if (!ok) return fail();
    if (acc.totp) {
      if (!b.code) return json({ need2fa: true });
      const stepUsed = await verifyTotp(acc.totp, b.code);
      const lastKey = `totp:${acc.u}`;
      if (stepUsed == null || String(stepUsed) === (await store.get(lastKey))) return fail('Mã xác thực 2 lớp không đúng');
      await store.put(lastKey, String(stepUsed), { expirationTtl: 120 });
    }
    if (ipFails) await store.delete(ipKey);
    if (userFails) await store.delete(userKey);
    await saveAccountMeta(acc, { lastLogin: new Date().toISOString(), lastIp: ip });
    await audit(acc.u, 'Đăng nhập');
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(req, await makeSession(cfg, acc.u, acc.v), SESSION_HOURS * 3600) });
  }
  if (p === '/api/admin/logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });

  const sess = await readSession(req, cfg);
  const me = sess ? await loadAccount(sess.u) : null;
  if (!me || me.disabled || me.v !== sess.v) return json({ error: 'Chưa đăng nhập hoặc phiên đã hết hạn', login: true }, 401, { 'Set-Cookie': sessionCookie(req, '', 0) });
  const can = perm => me.perms.includes(perm);
  const deny = () => json({ error: 'Tài khoản của bạn không có quyền làm việc này' }, 403);
  const meInfo = () => ({ username: me.u, name: me.name, role: me.role, perms: me.perms, totp: !!me.totp, owner: me.owner });

  try {
    if (p === '/api/admin/state' && method === 'GET') {
      const [site, posts, boards, guides, custom, styles, augpicks] = await Promise.all([readJson(store, 'site', DEFAULT_SITE), readJson(store, 'posts', []), readJson(store, 'boards', {}), readJson(store, 'guides', {}), readJson(store, 'custom', {}), readJson(store, 'styles', {}), readJson(store, 'augpicks', {})]);
      let fbNew = 0;
      if (cfg.data && can('feedback')) { try { fbNew = await cfg.data.call('fbNew'); } catch { /* bỏ qua */ } }
      const extras = { data: !!cfg.data, mail: !!cfg.mail?.key, mailNotify: !!cfg.mail?.notify, turnstile: !!(cfg.turnstile?.site && cfg.turnstile?.secret), fbNew };
      return json({ me: meInfo(), permNames: PERMS, site: { ...DEFAULT_SITE, ...site }, posts: can('posts') ? posts : [], boards, guides, custom, styles, augpicks, extras });
    }
    if (p.startsWith('/api/admin/stats') || p.startsWith('/api/admin/feedback')) {
      const r = await adminSiteApi(req, url, p, cfg, { me, can, deny, audit, notices: () => readJson(store, 'notices', []) });
      if (r) return r;
    }
    if (p === '/api/admin/me' && method === 'GET') return json({ me: meInfo() });
    // Bot + webhook Discord: chỉ chủ web. Khoá chỉ gửi lên, không bao giờ trả về trình duyệt (lib/discord.js)
    if (p === '/api/admin/discord' || p === '/api/admin/discord/test') {
      if (!me.owner) return json({ error: 'Chỉ chủ web mới cài được Discord' }, 403);
      const denv = cfg.discordEnv;
      if (!denv?.ADMIN_KV) return json({ error: 'Mục Discord chỉ chạy trên Cloudflare' }, 400);
      if (p === '/api/admin/discord' && method === 'GET') return json(await discordStatus(denv));
      if (p === '/api/admin/discord' && method === 'PUT') {
        const b = await req.json();
        const r = await saveDiscordConfig(denv, b);
        await audit(me.u, b?.clear ? 'Tắt Discord (xoá khoá đã dán)' : 'Cập nhật khoá Discord', r.changed.filter(x => x !== 'clear').join(', '));
        return json({ ...r, status: await discordStatus(denv) });
      }
      if (p === '/api/admin/discord/test' && method === 'POST') {
        const r = await testWebhook(denv);
        await audit(me.u, 'Gửi tin thử Discord', r.msg);
        return r.ok ? json(r) : json({ error: r.msg }, 400);
      }
    }
    if (p === '/api/admin/auto' && method === 'GET') {
      if (!me.owner && !can('site')) return deny();
      return json(await autoStatus(store));
    }
    if (p === '/api/admin/auto' && method === 'PUT') {
      if (!me.owner && !can('site')) return deny();
      const b = await req.json();
      const key = str(b.riotKey, 80), hook = str(b.deployHook, 300);
      if (key) {
        if (!RIOT_KEY_RE.test(key)) return json({ error: 'Key Riot không đúng dạng (RGAPI-xxxxxxxx-…)' }, 400);
        // thử key với Riot trước khi lưu
        // thử bằng đúng API bước lấy trận dùng (bảng Thách Đấu VN2)
        let code = 0;
        try { code = (await fetch('https://vn2.api.riotgames.com/tft/league/v1/challenger?queue=RANKED_TFT', { headers: { 'X-Riot-Token': key } })).status; } catch { code = -1; }
        if (code === 401 || code === 403) return json({ error: `Riot từ chối key này (mã ${code}). Key dev hết hạn sau 24 giờ: vào developer.riotgames.com bấm Regenerate API Key rồi dán key mới.` }, 400);
        await store.put('auto:riot', JSON.stringify({ key, savedAt: Date.now() }));
        await audit(me.u, 'Cập nhật key Riot (tự động cập nhật)', `…${key.slice(-4)}${code === 200 ? '' : ` · chưa kiểm tra được (${code})`}`);
      }
      if (hook) {
        if (!HOOK_RE.test(hook)) return json({ error: 'Link Deploy Hook không đúng (phải bắt đầu bằng https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/)' }, 400);
        await store.put('auto:hook', hook);
        await audit(me.u, 'Cập nhật link Deploy Hook');
      }
      let run = null;
      if (key && b.runNow !== false) run = await triggerBuild(store, me.u);
      return json({ ok: true, run, status: await autoStatus(store) });
    }
    if (p === '/api/admin/auto/run' && method === 'POST') {
      if (!me.owner && !can('site')) return deny();
      const run = await triggerBuild(store, me.u, { force: true });
      await audit(me.u, 'Chạy cập nhật số liệu ngay', run.msg);
      return json({ ok: run.ok, run, status: await autoStatus(store) });
    }
    if (p === '/api/admin/me/password' && method === 'PUT') {
      if (me.owner) throw new Error('Mật khẩu chủ web đổi bằng file 7-CAI-DAT-TRANG-ADMIN.bat trên máy tính');
      const b = await req.json();
      if (!(await safeEqual((await hashPassword(String(b.old || ''), me.rec.salt, me.rec.iter)).hash, me.rec.hash, cfg.sessionKey))) throw new Error('Mật khẩu hiện tại không đúng');
      const bad = checkPasswordPolicy(b.password, me.u); if (bad) throw new Error(bad);
      await saveAccountMeta(me, { ...(await hashPassword(b.password)), v: me.v + 1, updatedAt: new Date().toISOString() });
      await audit(me.u, 'Đổi mật khẩu');
      return json({ ok: true, relogin: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (p === '/api/admin/me/2fa' && method === 'POST') {
      const b = await req.json();
      if (b.action === 'start') {
        const secret = newTotpSecret();
        await store.put(`totp-pending:${me.u}`, secret, { expirationTtl: 900 });
        return json({ secret, uri: totpUri(secret, me.u, cfg.issuer || 'MetaCoVN Admin') });
      }
      if (b.action === 'confirm') {
        const secret = await store.get(`totp-pending:${me.u}`);
        if (!secret) throw new Error('Mã thiết lập đã hết hạn, bấm bật lại');
        if ((await verifyTotp(secret, b.code)) == null) throw new Error('Mã 6 số không đúng — kiểm tra giờ trên điện thoại');
        await saveAccountMeta(me, { totp: secret, v: me.v + 1 });
        await store.delete(`totp-pending:${me.u}`);
        await audit(me.u, 'Bật xác thực 2 lớp');
        return json({ ok: true, relogin: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });
      }
      if (b.action === 'disable') {
        if (!me.totp || (await verifyTotp(me.totp, b.code)) == null) throw new Error('Mã 6 số không đúng');
        await saveAccountMeta(me, { totp: null, v: me.v + 1 });
        await audit(me.u, 'Tắt xác thực 2 lớp');
        return json({ ok: true, relogin: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });
      }
      throw new Error('Thao tác không hợp lệ');
    }
    if (p === '/api/admin/audit' && method === 'GET') {
      if (!can('audit')) return deny();
      return json({ audit: await readJson(store, 'audit', []) });
    }
    if (p === '/api/admin/users' && method === 'GET') {
      if (!can('users')) return deny();
      const users = await readJson(store, 'users', {});
      return json({ users: Object.entries(users).map(([u, x]) => ({ username: u, name: x.name, perms: x.perms || [], disabled: !!x.disabled, totp: !!x.totp, lastLogin: x.lastLogin || null, createdAt: x.createdAt })), permNames: PERMS });
    }
    const um = p.match(/^\/api\/admin\/users\/([a-z0-9._-]{3,32})$/);
    if (um && (method === 'PUT' || method === 'DELETE')) {
      if (!can('users')) return deny();
      const name = um[1];
      if (!USERNAME.test(name) || name === ownerName) throw new Error('Tên đăng nhập không hợp lệ (3–32 ký tự: chữ thường, số, . _ -)');
      const users = await readJson(store, 'users', {});
      if (method === 'DELETE') { delete users[name]; await store.put('users', JSON.stringify(users)); await audit(me.u, 'Xoá tài khoản', name); return json({ ok: true }); }
      const b = await req.json();
      const prev = users[name];
      const rec = { ...(prev || { createdAt: new Date().toISOString(), v: 1 }) };
      rec.name = str(b.name, 60) || name;
      rec.perms = [...new Set((Array.isArray(b.perms) ? b.perms : []).filter(x => x in PERMS))];
      const wasDisabled = !!rec.disabled;
      rec.disabled = !!b.disabled;
      if (b.password) {
        const bad = checkPasswordPolicy(b.password, name); if (bad) throw new Error(bad);
        Object.assign(rec, await hashPassword(b.password));
        rec.v = (rec.v || 1) + 1;
      } else if (!prev) throw new Error('Tài khoản mới cần mật khẩu');
      if (b.reset2fa) { rec.totp = null; rec.v = (rec.v || 1) + 1; }
      if (rec.disabled && !wasDisabled) rec.v = (rec.v || 1) + 1; // khoá tài khoản → đăng xuất ngay
      rec.updatedAt = new Date().toISOString();
      users[name] = rec;
      if (Object.keys(users).length > 50) throw new Error('Tối đa 50 tài khoản biên tập');
      await store.put('users', JSON.stringify(users));
      await audit(me.u, prev ? 'Sửa tài khoản' : 'Tạo tài khoản', `${name} · quyền: ${rec.perms.join(', ') || 'không'}${rec.disabled ? ' · đã khoá' : ''}${b.password ? ' · đặt mật khẩu mới' : ''}`);
      return json({ ok: true });
    }
    if (p === '/api/admin/notices' && method === 'GET') {
      if (!can('site')) return deny();
      const [notices, nauto] = await Promise.all([readJson(store, 'notices', []), readJson(store, 'notices:auto', NOTICE_AUTO)]);
      return json({ notices, auto: { ...NOTICE_AUTO, ...nauto }, counts: await pledgeCounts(notices, cfg) });
    }
    if (p === '/api/admin/notices' && method === 'PUT') {
      if (!can('site')) return deny();
      const b = await req.json();
      const list = await readJson(store, 'notices', []);
      const i = b.id ? list.findIndex(n => n.id === b.id) : -1;
      const n = cleanNotice(b, i >= 0 ? list[i] : null);
      if (i >= 0) list[i] = n; else list.unshift(n);
      if (list.length > 60) list.length = 60;
      await store.put('notices', JSON.stringify(list));
      await audit(me.u, i >= 0 ? 'Sửa thông báo' : 'Tạo thông báo', `${n.status} · ${n.text.slice(0, 60)}`);
      return json({ ok: true, notices: list });
    }
    if (p === '/api/admin/notices' && method === 'DELETE') {
      if (!can('site')) return deny();
      const id = str(url.searchParams.get('id'), 20);
      const list = (await readJson(store, 'notices', [])).filter(n => n.id !== id);
      await store.put('notices', JSON.stringify(list));
      await audit(me.u, 'Xoá thông báo', id);
      return json({ ok: true, notices: list });
    }
    if (p === '/api/admin/notices/auto' && method === 'PUT') {
      if (!can('site')) return deny();
      const b = await req.json();
      const a = Object.fromEntries(Object.keys(NOTICE_AUTO).map(k => [k, b[k] !== false]));
      await store.put('notices:auto', JSON.stringify(a));
      await audit(me.u, 'Đổi thông báo tự động', JSON.stringify(a));
      return json({ ok: true, auto: a });
    }
    if (p === '/api/admin/site' && method === 'PUT') {
      if (!can('site')) return deny();
      const b = await req.json();
      const site = {
        announcement: b.announcement == null ? null : str(b.announcement, 500),
        pinned: ids(b.pinned, 10), hidden: ids(b.hidden, 60), odds: cleanOdds(b.odds),
        social: cleanSocial(b.social), seasonName: b.seasonName ? str(b.seasonName, 60) : null, updatedAt: new Date().toISOString(),
      };
      await store.put('site', JSON.stringify(site));
      await audit(me.u, 'Sửa thông báo / ghim / tỉ lệ');
      return json({ ok: true, site });
    }
    if (p === '/api/admin/board' && (method === 'PUT' || method === 'DELETE')) {
      if (!can('comps')) return deny();
      const boards = await readJson(store, 'boards', {});
      if (method === 'DELETE') {
        const key = str(url.searchParams.get('key'), 170);
        delete boards[key];
        await store.put('boards', JSON.stringify(boards));
        await audit(me.u, 'Xoá vị trí đội hình', key);
        return json({ ok: true, boards });
      }
      const { key, value } = cleanBoard(await req.json());
      boards[key] = { ...value, by: me.name };
      await audit(me.u, 'Lưu vị trí đội hình', key);
      if (Object.keys(boards).length > 200) throw new Error('Quá nhiều bàn cờ đã lưu (tối đa 200)');
      await store.put('boards', JSON.stringify(boards));
      return json({ ok: true, boards });
    }
    if (p === '/api/admin/guide' && (method === 'PUT' || method === 'DELETE')) {
      if (!can('comps')) return deny();
      const guides = await readJson(store, 'guides', {});
      if (method === 'DELETE') {
        delete guides[str(url.searchParams.get('key'), 170)];
        await audit(me.u, 'Xoá hướng dẫn đội hình', url.searchParams.get('key'));
        await store.put('guides', JSON.stringify(guides));
        return json({ ok: true, guides });
      }
      const { key, value } = cleanGuide(await req.json());
      guides[key] = { ...value, by: me.name };
      await audit(me.u, 'Lưu hướng dẫn đội hình', `${key}${value.name ? ' · ' + value.name : ''}`);
      if (Object.keys(guides).length > 200) throw new Error('Quá nhiều hướng dẫn đã lưu (tối đa 200)');
      if (JSON.stringify(guides).length > 3_000_000) throw new Error('Tổng dung lượng hướng dẫn quá lớn');
      await store.put('guides', JSON.stringify(guides));
      return json({ ok: true, guides });
    }
    if (p === '/api/admin/style' && (method === 'PUT' || method === 'DELETE')) {
      if (!can('comps')) return deny();
      const styles = await readJson(store, 'styles', {});
      if (method === 'DELETE') {
        const key = str(url.searchParams.get('key'), 170);
        delete styles[key];
        await store.put('styles', JSON.stringify(styles));
        await audit(me.u, 'Lối chơi về tự động', key);
        return json({ ok: true, styles });
      }
      const { key, value } = cleanStyle(await req.json());
      styles[key] = { ...value, by: me.name };
      if (Object.keys(styles).length > 200) throw new Error('Quá nhiều lối chơi đã sửa (tối đa 200)');
      await store.put('styles', JSON.stringify(styles));
      await audit(me.u, 'Sửa lối chơi', `${key} · ${value.pick}${value.level ? ' cấp ' + value.level : ''}`);
      return json({ ok: true, styles });
    }
    if (p === '/api/admin/augpick' && (method === 'PUT' || method === 'DELETE')) {
      if (!can('comps')) return deny();
      const augpicks = await readJson(store, 'augpicks', {});
      if (method === 'DELETE') {
        const aug = str(url.searchParams.get('aug'), 80);
        delete augpicks[aug];
        await store.put('augpicks', JSON.stringify(augpicks));
        await audit(me.u, 'Lõi về gợi ý tự động', aug);
        return json({ ok: true, augpicks });
      }
      const { aug, value } = cleanAugPick(await req.json());
      if (!value.add.length && !value.hide.length && !value.off) delete augpicks[aug];
      else augpicks[aug] = { ...value, by: me.name };
      if (Object.keys(augpicks).length > 400) throw new Error('Quá nhiều lõi đã chỉnh (tối đa 400)');
      await store.put('augpicks', JSON.stringify(augpicks));
      await audit(me.u, 'Sửa gợi ý đội hình của lõi', `${aug} · thêm ${value.add.length}, bỏ ${value.hide.length}${value.off ? ', tắt tự động' : ''}`);
      return json({ ok: true, augpicks });
    }
    if (p === '/api/admin/custom' && (method === 'PUT' || method === 'DELETE')) {
      if (!can('comps')) return deny();
      const custom = await readJson(store, 'custom', {});
      if (method === 'DELETE') {
        const id = str(url.searchParams.get('id'), 60);
        if (!custom[id]) throw new Error('Không tìm thấy đội hình này');
        const name = custom[id].name;
        delete custom[id];
        await store.put('custom', JSON.stringify(custom));
        // bỏ luôn hướng dẫn / vị trí / lối chơi gắn với đội hình này
        const key = `ed|${id}`;
        for (const k of ['guides', 'boards', 'styles']) { const m = await readJson(store, k, {}); if (m[key]) { delete m[key]; await store.put(k, JSON.stringify(m)); } }
        await audit(me.u, 'Xoá đội hình tự soạn', `${id} · ${name}`);
        return json({ ok: true, custom });
      }
      const { id, value } = cleanCustom(await req.json(), custom);
      const isNew = !custom[id];
      custom[id] = { ...value, by: me.name };
      if (Object.keys(custom).length > 60) throw new Error('Tối đa 60 đội hình tự soạn');
      await store.put('custom', JSON.stringify(custom));
      await audit(me.u, isNew ? 'Tạo đội hình tự soạn' : 'Sửa đội hình tự soạn', `${id} · ${value.name}`);
      return json({ ok: true, id, custom });
    }
    // tải ảnh bìa: trình duyệt đã cắt/nén sẵn; ở đây kiểm tra lại đúng là ảnh và không quá lớn
    if (p === '/api/admin/upload' && method === 'POST') {
      if (!can('posts')) return deny();
      const b = await req.json();
      const mm = String(b?.data || '').match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
      if (!mm) throw new Error('Chỉ nhận ảnh WebP, JPG hoặc PNG');
      if (mm[2].length * 0.75 > IMG_MAX + 4) throw new Error('Ảnh quá lớn (tối đa 700 KB sau khi nén)');
      const bytes = b64ToBytes(mm[2]);
      const type = sniffImage(bytes);
      if (!type) throw new Error('Tệp không phải ảnh hợp lệ');
      const id = randomId();
      await store.put(`img:${id}`, JSON.stringify({ t: type, d: mm[2], by: me.u, at: new Date().toISOString() }));
      await audit(me.u, 'Tải ảnh', `${id} · ${Math.round(bytes.length / 1024)} KB`);
      return json({ ok: true, url: `/api/img/${id}.${IMG_TYPES[type]}` });
    }

    const m = p.match(/^\/api\/admin\/posts\/([a-z0-9-]{1,120})$/);
    if (m && (method === 'PUT' || method === 'DELETE')) {
      if (!can('posts')) return deny();
      const posts = await readJson(store, 'posts', []);
      const rest = posts.filter(x => x.slug !== m[1]);
      if (method === 'DELETE') { await store.put('posts', JSON.stringify(rest)); await audit(me.u, 'Xoá bài viết', m[1]); return json({ ok: true }); }
      const post = cleanPost(await req.json(), m[1]);
      if (post.slug !== m[1] && rest.some(x => x.slug === post.slug)) throw new Error('Đã có bài khác dùng đường dẫn này');
      const next = [post, ...rest.filter(x => x.slug !== post.slug)].slice(0, 300);
      if (JSON.stringify(next).length > 4_000_000) throw new Error('Tổng dung lượng bài viết quá lớn');
      await store.put('posts', JSON.stringify(next));
      await audit(me.u, 'Lưu bài viết', post.slug);
      return json({ ok: true, post });
    }
  } catch (e) {
    return json({ error: e.message || 'Lỗi dữ liệu' }, 400);
  }
  return json({ error: 'Không tìm thấy' }, 404);
}
