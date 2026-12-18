// API cho số liệu người xem và hộp thư góp ý (gọi từ handleApi trong admin-core.js).
//   POST /api/hit                 công khai: ghi một lượt xem { p: đường dẫn, r: trang giới thiệu, u: utm_source, w: rộng màn hình, l: ngôn ngữ, ret, ent }
//   POST /api/hit/leave           công khai: thời gian xem trang { id, d: giây }
//   GET  /api/feedback/config     công khai: cách kiểm tra người thật (Cloudflare Turnstile, hoặc câu hỏi cộng số khi chưa cài)
//   POST /api/feedback            công khai: gửi góp ý / báo lỗi
//   GET  /api/admin/stats?range=today|yesterday|7d|30d|90d
//   GET  /api/admin/stats/recent?before=ts&vh=   lịch sử mới xem (40 lượt một trang)
//   POST /api/hit/nt              công khai: người xem bấm gì trên cửa sổ thông báo { n: mã thông báo, e: show|go|x|later|out|never }
//   GET  /api/admin/stats/notices số liệu từng cửa sổ thông báo
//   GET  /api/admin/feedback?status=moi|dang-xem|da-xu-ly|all
//   GET|PUT|DELETE /api/admin/feedback/:id      PUT { status, note }
//   GET  /api/admin/feedback/:id/img
//   POST /api/admin/feedback/:id/reply          { subject, body, mode: send|manual }
// cfg.data.call(tên hàm, ...đối số) chạy hàm của SiteData (lib/site-data.js) trong Durable Object / SQLite trên máy.
import { vnDay, isBot, parseUA, sourceOf, visitorHash } from './site-data.js';
import { hmac, b64u, readSession } from './admin-auth.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers },
});
const str = (v, max) => (v == null ? '' : String(v)).slice(0, max).trim();
export const FB_KINDS = { 'gop-y': 'Góp ý', 'loi-so-lieu': 'Báo lỗi số liệu', 'loi-trang': 'Báo lỗi trang web', 'noi-dung': 'Báo cáo nội dung', khac: 'Khác' };
export const FB_STATUS = { moi: 'Mới', 'dang-xem': 'Đang xem', 'da-xu-ly': 'Đã xử lý' };
const EMAIL = /^[^\s@<>"',;]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i;
const VN = 7 * 3600000, DAY = 86400000;
const NT_EV = ['show', 'go', 'x', 'later', 'out', 'never'];
const DC_SPOTS = ['band', 'head'], DC_EV = ['view', 'go'];

// Mã người xem: ưu tiên mã ngẫu nhiên lưu trên máy họ (localStorage, gửi kèm lượt xem) nên đổi wifi/4G/5G vẫn là một người;
// trình duyệt chặn bộ nhớ thì mới dùng mã băm IP + trình duyệt (đổi mỗi ngày). Mã gốc không được lưu, chỉ lưu mã băm.
const VID = /^[a-f0-9]{16,32}$/;
const viewerKey = (salt, vid, ip, ua) => (VID.test(vid || '') ? visitorHash(salt, 'id', vid, '') : visitorHash(salt, vnDay(Date.now()), ip, ua));
// máy đang đăng nhập admin thì không đếm
async function isAdmin(req, cfg) { if (!cfg.sessionKey || !cfg.password) return false; try { return !!(await readSession(req, cfg)); } catch { return false; } }

// chặn gửi quá dày từ một IP ngay trong bộ nhớ (trước khi tốn lượt ghi)
const burst = new Map();
function tooFast(ip, max) {
  const now = Date.now(), k = ip || '?', e = burst.get(k);
  if (burst.size > 5000) burst.clear();
  if (!e || now - e.t > 60000) { burst.set(k, { t: now, n: 1 }); return false; }
  return ++e.n > max;
}
const sameOrigin = (req, url) => { const o = req.headers.get('Origin'); return !o || o === url.origin; };
async function body(req, max) {
  const len = +req.headers.get('Content-Length') || 0;
  if (len > max) throw new Error('Dữ liệu quá lớn');
  const t = await req.text();
  if (t.length > max) throw new Error('Dữ liệu quá lớn');
  try { return JSON.parse(t || '{}'); } catch { return {}; }
}

// câu hỏi cộng hai số (dùng khi chưa cài Turnstile): mã ký HMAC, hết hạn sau 30 phút, mỗi mã dùng 1 lần
async function makeChallenge(salt) {
  const a = 2 + Math.floor(Math.random() * 8), b = 1 + Math.floor(Math.random() * 9), exp = Date.now() + 30 * 60000;
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(9)));
  const sig = b64u(await hmac(salt, `${a + b}.${exp}.${nonce}`));
  return { text: `${a} + ${b} = ?`, token: `${exp}.${nonce}.${sig}` };
}
async function checkChallenge(salt, token, answer) {
  const [exp, nonce, sig] = String(token || '').split('.');
  if (!(+exp > Date.now()) || !nonce || !sig) return null;
  const ok = b64u(await hmac(salt, `${parseInt(answer, 10)}.${exp}.${nonce}`)) === sig;
  return ok ? nonce : null;
}
async function turnstileOk(secret, token, ip) {
  if (!token) return false;
  const f = new FormData(); f.append('secret', secret); f.append('response', String(token).slice(0, 2048)); if (ip) f.append('remoteip', ip);
  try { const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: f }); const j = await r.json(); return !!j.success; } catch { return false; }
}
// Gửi email qua Resend (https://resend.com). Cần secret RESEND_API_KEY và tên miền gửi đã xác minh.
export async function sendMail(mail, { to, subject, text, replyTo }) {
  if (!mail?.key) throw new Error('Chưa cài gửi email (RESEND_API_KEY)');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${mail.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: mail.from || 'MetaCoVN <hotro@metacovn.com>', to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch { /* bỏ qua */ } throw new Error(`Không gửi được email${m ? ': ' + m : ` (lỗi ${r.status})`}`); }
  return true;
}
const fmtVN = ts => { const d = new Date(ts + VN); return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')} ngày ${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`; };

// ---------- công khai
export async function publicSiteApi(req, url, p, cfg) {
  const method = req.method, D = cfg.data, ip = cfg.ip || '', ua = (cfg.ua || '').slice(0, 400);
  const salt = cfg.salt || 'metacovn';
  if (p === '/api/hit' && method === 'POST') {
    if (!D || !sameOrigin(req, url) || isBot(ua) || tooFast(ip, 90)) return json({ ok: false }, 202);
    const b = await body(req, 4000);
    if (await isAdmin(req, cfg)) return json({ ok: false, admin: true }, 202);
    let path = str(b.p, 200).split(/[?#]/)[0].toLowerCase();
    if (!path.startsWith('/') || path.startsWith('/admin') || path.startsWith('/api')) return json({ ok: false }, 202);
    if (!path.endsWith('/') && !/\.[a-z0-9]+$/.test(path)) path += '/';
    const now = Date.now(), id = Math.floor(Math.random() * 2 ** 52) + 1;
    const vh = await viewerKey(salt, b.v, ip, ua);
    const { src, ref } = sourceOf(str(b.r, 300), b.u, url.hostname.replace(/^www\./, ''));
    const { dev, br, os } = parseUA(ua);
    const row = { id, ts: now, vh, path, src, ref, country: str(cfg.cf?.country, 2).toUpperCase(), city: str(cfg.cf?.city, 60), dev, br, os, sw: Math.max(0, Math.min(10000, b.w | 0)), lang: str(b.l, 12).replace(/[^\w-]/g, ''), ret: !!b.ret, ent: !!b.ent };
    const job = D.call('hit', row);
    if (cfg.waitUntil) cfg.waitUntil(job); else await job;
    return json({ id: String(id) });
  }
  if (p === '/api/hit/leave' && method === 'POST') {
    if (!D || isBot(ua) || tooFast(ip, 90)) return new Response(null, { status: 204 });
    const b = await body(req, 500);
    const id = +b.id, d = +b.d;
    if (!(id > 0) || !(d >= 1)) return new Response(null, { status: 204 });
    const vh = await viewerKey(salt, b.v, ip, ua);
    const job = D.call('leave', id, d, vh);
    if (cfg.waitUntil) cfg.waitUntil(job); else await job;
    return new Response(null, { status: 204 });
  }
  if (p === '/api/hit/nt' && method === 'POST') {
    // cửa sổ thông báo: hiện / bấm nút / ✕ / để sau / bấm ra ngoài / không hiện lại. Máy admin không đếm.
    if (!D || !sameOrigin(req, url) || isBot(ua) || tooFast('nt:' + ip, 40)) return new Response(null, { status: 204 });
    const b = await body(req, 500);
    const nid = str(b.n, 20), ev = str(b.e, 8);
    if (!/^[a-f0-9]{12}$/.test(nid) || !NT_EV.includes(ev) || await isAdmin(req, cfg)) return new Response(null, { status: 204 });
    const job = viewerKey(salt, b.v, ip, ua).then(vh => D.call('ntEvent', { nid, ev, vh }));
    if (cfg.waitUntil) cfg.waitUntil(job); else await job;
    return new Response(null, { status: 204 });
  }
  if (p === '/api/hit/dc' && method === 'POST') {
    // nút mời vào Discord: khung trang chủ / nút đầu trang, thấy / bấm. Máy admin, bot và Do Not Track không đếm.
    if (!D || !sameOrigin(req, url) || isBot(ua) || tooFast('dc:' + ip, 30)) return new Response(null, { status: 204 });
    const b = await body(req, 300);
    const spot = str(b.s, 8), ev = str(b.e, 8);
    if (!DC_SPOTS.includes(spot) || !DC_EV.includes(ev) || await isAdmin(req, cfg)) return new Response(null, { status: 204 });
    const job = viewerKey(salt, b.v, ip, ua).then(vh => D.call('dcEvent', { spot, ev, vh }));
    if (cfg.waitUntil) cfg.waitUntil(job); else await job;
    return new Response(null, { status: 204 });
  }
  if (p === '/api/feedback/config' && method === 'GET') {
    if (!D) return json({ off: true });
    return json(cfg.turnstile?.site && cfg.turnstile?.secret ? { turnstile: cfg.turnstile.site } : { q: await makeChallenge(salt) });
  }
  if (p === '/api/feedback' && method === 'POST') {
    if (!D) return json({ error: 'Hộp thư góp ý chưa sẵn sàng. Bạn có thể gửi email cho chúng tôi.' }, 503);
    if (!sameOrigin(req, url)) return json({ error: 'Yêu cầu không hợp lệ' }, 403);
    if (tooFast('fb:' + ip, 6)) return json({ error: 'Bạn gửi nhanh quá, thử lại sau ít phút.' }, 429);
    let b;
    try { b = await body(req, 600_000); } catch (e) { return json({ error: 'Ảnh đính kèm quá lớn' }, 413); }
    const name = str(b.name, 80), email = str(b.email, 120).toLowerCase(), kind = FB_KINDS[b.kind] ? b.kind : 'khac';
    const msg = str(b.msg, 3000).replace(/\r/g, ''), page = str(b.page, 300);
    const bad = m => json({ error: m }, 400);
    if (b.website) return json({ ok: true }); // ô bẫy: người máy hay điền
    if (!(+b.t >= 3000)) return bad('Bạn điền nhanh quá. Đọc lại rồi bấm Gửi nhé.');
    if (name.length < 2) return bad('Vui lòng nhập tên của bạn');
    if (!EMAIL.test(email)) return bad('Email chưa đúng. Chúng tôi trả lời qua email này.');
    if (msg.length < 10) return bad('Nội dung hơi ngắn, bạn viết rõ hơn một chút nhé');
    if ((msg.match(/https?:\/\//g) || []).length > 4) return bad('Nội dung có quá nhiều link');
    if (!b.agree) return bad('Vui lòng đồng ý cho chúng tôi dùng email để trả lời');
    if (page && !/^(https?:\/\/|\/)/.test(page)) return bad('Link trang liên quan chưa đúng');
    let img = null;
    if (b.img) {
      const mm = String(b.img).match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
      if (!mm || mm[2].length > 560_000) return bad('Ảnh chụp màn hình không hợp lệ hoặc quá lớn');
      img = b.img;
    }
    // kiểm tra người thật
    if (cfg.turnstile?.site && cfg.turnstile?.secret) {
      if (!(await turnstileOk(cfg.turnstile.secret, b.ts, ip))) return bad('Chưa qua bước kiểm tra người thật. Bấm lại vào ô kiểm tra rồi gửi.');
    } else {
      const nonce = await checkChallenge(salt, b.qt, b.qa);
      if (!nonce || !(await D.call('once', `q:${nonce}`, 3600))) return json({ error: 'Kết quả phép cộng chưa đúng hoặc đã hết hạn. Hãy thử câu hỏi mới.', newQ: await makeChallenge(salt) }, 400);
    }
    const ih = await visitorHash(salt, 'fb', ip, '');
    if (!(await D.call('rate', `fb:${ih}`, 3, 600)) || !(await D.call('rate', `fbd:${ih}`, 8, 86400))) return json({ error: 'Bạn đã gửi nhiều lần rồi. Thử lại sau nhé.' }, 429);
    if (!(await D.call('rate', 'fb:all', 120, 3600))) return json({ error: 'Hộp thư đang quá tải, thử lại sau một lúc nhé.' }, 429);
    const id = await D.call('fbAdd', { name, email, kind, page, msg, img, ih, dev: Object.values(parseUA(ua)).join(' · '), country: str(cfg.cf?.country, 2), city: str(cfg.cf?.city, 60) });
    if (cfg.mail?.key && cfg.mail?.notify) {
      const job = sendMail(cfg.mail, { to: cfg.mail.notify, replyTo: email, subject: `[MetaCoVN] ${FB_KINDS[kind]} mới từ ${name}`,
        text: `${name} <${email}> gửi lúc ${fmtVN(Date.now())}\nLoại: ${FB_KINDS[kind]}${page ? `\nTrang: ${page}` : ''}\n\n${msg}\n\nXem và trả lời trong trang quản trị › Góp ý & báo cáo (#${id}).` }).catch(() => {});
      if (cfg.waitUntil) cfg.waitUntil(job);
    }
    return json({ ok: true });
  }
  return null;
}

// ---------- quản trị (đã đăng nhập)
function rangeOf(r) {
  const now = Date.now(), today0 = Date.parse(vnDay(now) + 'T00:00:00Z') - VN;
  let from, to = now + 1, unit = 'day';
  if (r === 'today') { from = today0; unit = 'hour'; to = today0 + DAY; }
  else if (r === 'yesterday') { from = today0 - DAY; to = today0; unit = 'hour'; }
  else { const n = { '7d': 7, '30d': 30, '90d': 90 }[r] || 7; from = today0 - (n - 1) * DAY; }
  return { from, to, unit };
}
export async function adminSiteApi(req, url, p, cfg, { me, can, deny, audit, notices }) {
  const method = req.method, D = cfg.data;
  if (p === '/api/admin/stats' && method === 'GET') {
    if (!can('stats')) return deny();
    if (!D) return json({ off: true });
    return json(await D.call('stats', rangeOf(url.searchParams.get('range') || '7d')));
  }
  if (p === '/api/admin/stats/discord' && method === 'GET') {
    // lượt bấm tham gia Discord ở 3 chỗ trên web (cửa sổ thông báo có biểu tượng Discord, khung trang chủ, nút đầu trang)
    if (!can('stats')) return deny();
    if (!D) return json({ off: true });
    let list = [];
    try { list = (await notices?.()) || []; } catch { /* bỏ qua */ }
    const pops = list.filter(n => n.kind === 'popup' && n.icon === 'discord' && !n.pledge);
    const d = await D.call('dcStats', { ...rangeOf(url.searchParams.get('range') || '7d'), nids: pops.map(n => n.id) });
    return json({ ...d, popups: pops.map(n => ({ id: n.id, title: n.title, status: n.status })) });
  }
  if (p === '/api/admin/stats/notices' && method === 'GET') {
    if (!can('site') && !can('stats')) return deny();
    if (!D) return json({ off: true, stats: {} });
    return json({ stats: await D.call('ntStats', null) });
  }
  if (p === '/api/admin/stats/recent' && method === 'GET') {
    if (!can('stats')) return deny();
    if (!D) return json({ off: true, items: [] });
    const vh = url.searchParams.get('vh') || '';
    return json(await D.call('recent', { before: +url.searchParams.get('before') || 0, vh: /^[a-f0-9]{8,32}$/.test(vh) ? vh : '', limit: 40 }));
  }
  if (p === '/api/admin/feedback' && method === 'GET') {
    if (!can('feedback')) return deny();
    if (!D) return json({ off: true, items: [], counts: {} });
    return json({ ...(await D.call('fbList', { status: url.searchParams.get('status') || '' })), mail: !!cfg.mail?.key, turnstile: !!(cfg.turnstile?.site && cfg.turnstile?.secret) });
  }
  const fm = p.match(/^\/api\/admin\/feedback\/(\d{1,9})(\/img|\/reply)?$/);
  if (fm) {
    if (!can('feedback')) return deny();
    if (!D) return json({ error: 'Chưa có kho dữ liệu' }, 503);
    const id = +fm[1];
    if (fm[2] === '/img' && method === 'GET') {
      const d = await D.call('fbImg', id); const mm = d && String(d).match(/^data:(image\/[a-z]+);base64,(.+)$/);
      if (!mm) return new Response('Không có ảnh', { status: 404 });
      const bin = atob(mm[2]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new Response(u, { headers: { 'Content-Type': mm[1], 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
    }
    if (fm[2] === '/reply' && method === 'POST') {
      const b = await req.json();
      const f = await D.call('fbGet', id); if (!f) return json({ error: 'Không tìm thấy góp ý' }, 404);
      const subject = str(b.subject, 160) || 'Phản hồi từ MetaCoVN', text = str(b.body, 5000);
      if (text.length < 5) throw new Error('Nội dung trả lời còn trống');
      const quoted = `${text}\n\n---\nNội dung bạn đã gửi lúc ${fmtVN(f.ts)}:\n${f.msg.split('\n').map(l => '> ' + l).join('\n')}`;
      let via = 'gmail';
      if (b.mode === 'send') { await sendMail(cfg.mail, { to: f.email, subject, text: quoted, replyTo: cfg.mail?.replyTo || cfg.mail?.notify }); via = 'email'; }
      const out = await D.call('fbUpdate', id, { status: 'da-xu-ly', reply: { ts: Date.now(), by: me.name, subject, body: text, via } });
      await audit(me.u, via === 'email' ? 'Trả lời góp ý qua email' : 'Ghi đã trả lời góp ý', `#${id} · ${f.email}`);
      return json({ ok: true, item: out });
    }
    if (method === 'GET') { const f = await D.call('fbGet', id); return f ? json({ item: f }) : json({ error: 'Không tìm thấy góp ý' }, 404); }
    if (method === 'PUT') {
      const b = await req.json();
      const patch = {}; if (FB_STATUS[b.status]) patch.status = b.status; if (b.note != null) patch.note = str(b.note, 2000);
      const out = await D.call('fbUpdate', id, patch); if (!out) return json({ error: 'Không tìm thấy góp ý' }, 404);
      if (patch.status) await audit(me.u, 'Đổi trạng thái góp ý', `#${id} → ${FB_STATUS[patch.status]}`);
      return json({ ok: true, item: out });
    }
    if (method === 'DELETE') { await D.call('fbDelete', id); await audit(me.u, 'Xoá góp ý', `#${id}`); return json({ ok: true }); }
  }
  return null;
}
