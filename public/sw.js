// Service worker của MetaCoVN: mở nhanh và vẫn xem được khi mạng yếu.
// - Trang, app.js, style.css, số liệu: lấy mạng trước (luôn mới nhất), mất mạng mới dùng bản đã lưu.
// - Ảnh từ Riot (Data Dragon): lưu lại dùng lâu, tối đa 400 ảnh.
// - Không đụng tới trang admin và API admin.
const VERSION = 'mcv-1';
const PAGES = `${VERSION}-pages`, IMGS = `${VERSION}-img`;
const SHELL = ['/', '/assets/style.css', '/assets/app.js', '/assets/md.js', '/assets/seo-text.js', '/assets/share.js', '/assets/brand/logo-ngang.png', '/assets/brand/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(PAGES).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, fallbackUrl) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: req.mode === 'navigate' })) || (fallbackUrl && await cache.match(fallbackUrl)) || Response.error();
  }
}
async function imageCache(req) {
  const cache = await caches.open(IMGS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    cache.put(req, res.clone());
    cache.keys().then(keys => { if (keys.length > 400) keys.slice(0, keys.length - 400).forEach(k => cache.delete(k)); });
  }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin')) return;
    if (req.mode === 'navigate') return e.respondWith(networkFirst(req, '/'));
    if (/^\/(assets|data)\//.test(url.pathname) || url.pathname === '/api/live' || url.pathname.startsWith('/api/img/')) return e.respondWith(networkFirst(req));
    return;
  }
  if (url.hostname === 'ddragon.leagueoflegends.com' && req.destination === 'image') e.respondWith(imageCache(req));
});
