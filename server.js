// Server tĩnh để chạy thử trên máy: node server.js → http://localhost:3000
// (Khi đưa lên mạng chỉ cần upload thư mục public/ lên Cloudflare Pages / Netlify / hosting bất kỳ)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './lib/env.js';

const PORT = +(process.env.PORT || 3000);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.normalize(path.join(paths.public, url));
  if (!file.startsWith(paths.public)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // đường dẫn trang (/units/jax/) → trả index.html để app tự định tuyến
    if (path.extname(url)) { res.writeHead(404); return res.end('Not found'); }
    file = path.join(paths.public, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Mở http://localhost:${PORT}`));
