// Server chạy thử trên máy: node server.js → http://localhost:3000
// Phục vụ thư mục public/ và giả lập API trang admin (/api/*) giống Cloudflare Worker.
// Trang admin khi chạy thử: đặt ADMIN_PASSWORD=... trong .env, mở http://localhost:3000/admin/
// (nội dung lưu ở data/admin-store.json — chỉ trên máy bạn, không đưa lên mạng)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import nodeCrypto from 'node:crypto';
import { paths, config } from './lib/env.js';

if (!globalThis.crypto?.subtle) globalThis.crypto = nodeCrypto.webcrypto; // Node 18
const { handleApi } = await import('./lib/admin-core.js');

const PORT = +(process.env.PORT || 3000);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };

// kho dữ liệu admin giả lập bằng file
const STORE_FILE = path.join(paths.data, 'admin-store.json');
const readStore = () => { try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { return {}; } };
const fileStore = {
  async get(k) { const e = readStore()[k]; return e && (!e.exp || e.exp > Date.now()) ? e.v : null; },
  async put(k, v, o) { const s = readStore(); s[k] = { v, exp: o?.expirationTtl ? Date.now() + o.expirationTtl * 1000 : null }; fs.writeFileSync(STORE_FILE, JSON.stringify(s)); },
  async delete(k) { const s = readStore(); delete s[k]; fs.writeFileSync(STORE_FILE, JSON.stringify(s)); },
};
// số liệu người xem + góp ý khi chạy thử: SQLite trong data/site-data.sqlite (cần Node 22.5+)
let siteData = null;
try {
  const { DatabaseSync } = await import('node:sqlite');
  const { SiteData } = await import('./lib/site-data.js');
  const db = new DatabaseSync(path.join(paths.data, 'site-data.sqlite'));
  const core = new SiteData((q, ...p) => { const st = db.prepare(q); return /^\s*(SELECT|INSERT[\s\S]*RETURNING)/i.test(q) ? st.all(...p) : (st.run(...p), []); });
  siteData = { call: async (m, ...a) => core[m](...a) };
} catch (e) { console.log('(Không bật được số liệu người xem khi chạy thử: ' + e.message + ')'); }
const SESSION_KEY = nodeCrypto.randomBytes(32).toString('hex'); // mỗi lần chạy server là một khoá mới

async function api(req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const r = await handleApi(request, fileStore, {
    password: config.adminPassword, sessionKey: config.adminPassword ? SESSION_KEY : '', ip: req.socket.remoteAddress, ownerUser: process.env.ADMIN_USERNAME || 'admin', issuer: 'MetaCoVN Admin (thử)',
    setupHint: 'Chạy thử trên máy: thêm dòng ADMIN_PASSWORD=mat-khau-cua-ban vào file .env rồi chạy lại server.',
    data: siteData, ua: req.headers['user-agent'] || '', cf: { country: req.headers['x-test-country'] || 'VN', city: req.headers['x-test-city'] || 'Hà Nội' }, salt: 'local',
    turnstile: { site: process.env.TURNSTILE_SITE_KEY, secret: process.env.TURNSTILE_SECRET },
    mail: { key: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM, notify: process.env.MAIL_NOTIFY, replyTo: process.env.MAIL_REPLY_TO },
  });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url.startsWith('/api/')) return api(req, res).catch(e => { res.writeHead(500); res.end(String(e.message)); });
  let file = path.normalize(path.join(paths.public, url));
  if (!file.startsWith(paths.public)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory() && fs.existsSync(path.join(file, 'index.html'))) file = path.join(file, 'index.html');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // đường dẫn trang (/units/jax/) → trả index.html để app tự định tuyến
    if (path.extname(url)) { res.writeHead(404); return res.end('Not found'); }
    file = path.join(paths.public, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Mở http://localhost:${PORT}${config.adminPassword ? `  ·  trang admin: http://localhost:${PORT}/admin/` : ''}`));
