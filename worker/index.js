// Cloudflare Worker: phục vụ web tĩnh trong public/ và API nhỏ cho trang admin (/api/*).
// Các trang và dữ liệu thống kê vẫn là file tĩnh (miễn phí, không tính vào giới hạn Worker); chỉ /api/* chạy qua đây.
// Cần (do 7-CAI-DAT-TRANG-ADMIN.bat cài): KV "ADMIN_KV", secret ADMIN_USERNAME, ADMIN_PASSWORD và ADMIN_SESSION_KEY.
// Số liệu người xem + góp ý: Durable Object "SiteData" (SQLite, gói Free). Khoá gửi email / kiểm tra người thật là secret (xem GOP-Y-VA-THONG-KE.md).
import { DurableObject } from 'cloudflare:workers';
import { handleApi } from '../lib/admin-core.js';
import { SiteData as Core } from '../lib/site-data.js';

export class SiteData extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.core = new Core((q, ...p) => sql.exec(q, ...p).toArray());
  }
  call(m, args) {
    if (typeof this.core[m] !== 'function' || m === 'constructor' || m === 'init') throw new Error('Không có lệnh này');
    return this.core[m](...(args || []));
  }
}
function dataStub(env) {
  if (!env.SITE_DATA) return null;
  const stub = env.SITE_DATA.get(env.SITE_DATA.idFromName('metacovn'));
  return { call: (m, ...a) => stub.call(m, a) };
}

const HINT = 'Trang admin chưa được cài. Trên máy tính, bấm 7-CAI-DAT-TRANG-ADMIN.bat rồi tải lại trang này.';
let liveCache = null; // giữ /api/live trong bộ nhớ 30 giây để đỡ tốn lượt đọc KV (gói Free: 100.000 lượt/ngày)

function kvStore(kv) {
  if (!kv) return null;
  return {
    get: k => kv.get(k),
    put: (k, v, o) => { liveCache = null; return kv.put(k, v, o?.expirationTtl ? { expirationTtl: Math.max(60, o.expirationTtl) } : undefined); },
    delete: k => kv.delete(k),
  };
}

// Trang admin: chặn nhúng vào trang khác, chỉ chạy script của chính web, không lưu cache, không cho Google lập chỉ mục
const ADMIN_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store',
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res);
      for (const [k, v] of Object.entries(ADMIN_HEADERS)) out.headers.set(k, v);
      return out;
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname === '/api/live' && request.method === 'GET' && liveCache && liveCache.until > Date.now()) return new Response(liveCache.body, { headers: liveCache.headers });
    // Ảnh bìa: giữ ở bộ nhớ đệm của Cloudflare để không phải đọc KV mỗi lượt xem
    const isImg = request.method === 'GET' && url.pathname.startsWith('/api/img/');
    const cache = isImg ? caches.default : null;
    if (cache) { const hit = await cache.match(request); if (hit) return hit; }
    const res = await handleApi(request, kvStore(env.ADMIN_KV), {
      password: env.ADMIN_PASSWORD, sessionKey: env.ADMIN_SESSION_KEY, ownerUser: env.ADMIN_USERNAME || 'admin', issuer: 'MetaCoVN Admin',
      ip: request.headers.get('CF-Connecting-IP'), setupHint: HINT,
      data: dataStub(env), ua: request.headers.get('User-Agent') || '', cf: { country: request.cf?.country, city: request.cf?.city },
      salt: env.ADMIN_SESSION_KEY || env.STATS_SALT || 'metacovn', waitUntil: p => ctx.waitUntil(p),
      turnstile: { site: env.TURNSTILE_SITE_KEY, secret: env.TURNSTILE_SECRET },
      mail: { key: env.RESEND_API_KEY, from: env.MAIL_FROM, notify: env.MAIL_NOTIFY, replyTo: env.MAIL_REPLY_TO },
    });
    if (cache && res.ok) { const copy = res.clone(); ctx?.waitUntil?.(cache.put(request, copy)); return res; }
    if (url.pathname === '/api/live' && request.method === 'GET' && res.ok) {
      const body = await res.text();
      liveCache = { until: Date.now() + 30_000, body, headers: [...res.headers] };
      return new Response(body, { status: 200, headers: res.headers });
    }
    return res;
  },
};
