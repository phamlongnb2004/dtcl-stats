// Tài khoản quản trị: chủ web + biên tập viên, mật khẩu băm PBKDF2, mã 2 lớp (Google Authenticator), phiên ký HMAC.
// Chỉ dùng Web Crypto chuẩn nên chạy được cả trên Cloudflare Worker lẫn Node (server chạy thử).
//
// Chủ web (owner): tên đăng nhập + mật khẩu nằm trong Cloudflare secret (ADMIN_USERNAME, ADMIN_PASSWORD),
//   đặt bằng 7-CAI-DAT-TRANG-ADMIN.bat — không nằm trong KV hay mã nguồn.
// Biên tập viên (editor): chủ web tạo trong trang admin › Tài khoản; mật khẩu chỉ lưu dạng băm (PBKDF2-SHA256, 100.000 vòng, muối riêng).
// Quyền: comps = Hướng dẫn đội hình + Xếp vị trí; posts = Bài viết & trang; site = Thông báo, ghim/ẩn đội hình, tỉ lệ cửa hàng.
const enc = new TextEncoder();
export const PERMS = { comps: 'Hướng dẫn đội hình & xếp vị trí', posts: 'Bài viết & trang', site: 'Thông báo, ghim/ẩn đội hình, tỉ lệ cửa hàng', stats: 'Xem thống kê truy cập', feedback: 'Đọc và trả lời góp ý, báo cáo' };
export const OWNER_PERMS = [...Object.keys(PERMS), 'users', 'audit'];
const ITER = 100_000; // giới hạn tối đa của PBKDF2 trên Cloudflare Workers

export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));

export async function hmac(key, msg, hash = 'SHA-256') {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, typeof msg === 'string' ? enc.encode(msg) : msg));
}
// so sánh không lộ thời gian
export async function safeEqual(a, b, key) {
  const [x, y] = await Promise.all([hmac(key, String(a)), hmac(key, String(b))]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// ---------- mật khẩu
export async function hashPassword(pw, salt = null, iter = ITER) {
  const s = salt ? unb64u(salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: s, iterations: iter }, key, 256);
  return { salt: b64u(s), hash: b64u(bits), iter };
}
export function checkPasswordPolicy(pw, username = '') {
  if (typeof pw !== 'string' || pw.length < 10) return 'Mật khẩu cần ít nhất 10 ký tự';
  if (pw.length > 200) return 'Mật khẩu quá dài';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số';
  if (username && pw.toLowerCase().includes(username.toLowerCase())) return 'Mật khẩu không được chứa tên đăng nhập';
  return null;
}

// ---------- mã 2 lớp (TOTP, 6 số, 30 giây — Google Authenticator, Authy, Microsoft Authenticator…)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32bytes(s) {
  let bits = '';
  for (const ch of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}
async function totpAt(secret, counter) {
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const h = await hmac(b32bytes(secret), msg, 'SHA-1');
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}
// trả về số bước thời gian khớp (để chặn dùng lại cùng một mã), hoặc null
export async function verifyTotp(secret, code, now = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return null;
  const step = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) if ((await totpAt(secret, step + d)) === c) return step + d;
  return null;
}
export const totpUri = (secret, user, issuer) => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(user)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;

// ---------- phiên đăng nhập (cookie HttpOnly): { u: tên, v: phiên bản tài khoản, exp }
export const SESSION_HOURS = 8;
const signingKey = cfg => `${cfg.sessionKey}\u0000${cfg.password}`;
export async function makeSession(cfg, u, v) {
  const payload = b64u(enc.encode(JSON.stringify({ u, v, exp: Date.now() + SESSION_HOURS * 3600e3 })));
  return `${payload}.${b64u(await hmac(signingKey(cfg), payload))}`;
}
export async function readSession(req, cfg) {
  const m = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)mcv_admin=([^;]+)/);
  if (!m) return null;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig || !(await safeEqual(sig, b64u(await hmac(signingKey(cfg), payload)), cfg.sessionKey))) return null;
  try { const s = JSON.parse(new TextDecoder().decode(unb64u(payload))); return s.exp > Date.now() ? s : null; } catch { return null; }
}
export function sessionCookie(req, value, maxAge) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `mcv_admin=${value}; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
