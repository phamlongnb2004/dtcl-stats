// Biên dịch bài viết Markdown trong content/posts và content/pages → public/data/posts.json
// Đầu mỗi file có khối thông tin:
// ---
// title: Thông Tin Bản Cập Nhật DTCL 16.1
// date: 2026-12-08
// category: Cập Nhật            (bài viết)  |  group: Hệ Thống  (trang trong "Bảng Tỷ Lệ")
// cover: /assets/covers/16-1.jpg  (tuỳ chọn)
// excerpt: Tóm tắt ngắn            (tuỳ chọn)
// author: Tên tác giả              (tuỳ chọn, mặc định là AUTHOR_NAME trong .env)
// ---
import fs from 'node:fs';
import path from 'node:path';
import { paths, config } from '../lib/env.js';
import { buildSeo } from './seo.js';
import { buildUnlocks } from './unlocks.js';
import { slugify } from '../lib/util.js';
import { markdown, plainText } from '../public/assets/md.js';

export { markdown };

function readDir(dir, type) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const fm = {};
    let body = src
      .replace(/\{\{SITE_NAME\}\}/g, config.siteName)
      .replace(/\{\{CONTACT_EMAIL\}\}/g, config.contactEmail ? `[${config.contactEmail}](mailto:${config.contactEmail})` : '(chưa cập nhật email liên hệ)');
    const m = body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/); // khớp trên bản đã thay {{...}} để cắt đúng độ dài
    if (m) {
      body = body.slice(m[0].length);
      for (const line of m[1].split(/\r?\n/)) { const k = line.match(/^(\w+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim(); }
    }
    const { html, toc } = markdown(body);
    const text = plainText(body);
    return {
      type, slug: fm.slug || slugify(f.replace(/\.md$/, '')), title: fm.title || f, date: fm.date || null,
      category: fm.category || (type === 'post' ? 'Tin Tức' : null), group: fm.group || null, icon: fm.icon || null,
      cover: fm.cover || null, trait: fm.trait || null, excerpt: fm.excerpt || text.slice(0, 160), html, toc,
      author: type === 'post' ? (fm.author || config.authorName) : (fm.author || null),
      minutes: Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 200)),
    };
  });
}

// Bài viết soạn trên trang admin: lấy về để tạo trang SEO + sitemap (cần SITE_URL). Không lấy được thì dùng bản đã lưu lần trước.
async function adminContent() {
  const cache = path.join(paths.data, 'admin-posts.json');
  if (config.siteUrl) {
    try {
      const r = await fetch(`${config.siteUrl}/api/live`, { signal: AbortSignal.timeout(8000) });
      const j = r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
      if (j && Array.isArray(j.posts)) { fs.writeFileSync(cache, JSON.stringify({ posts: j.posts, pages: j.pages || [], guides: j.guides || {}, custom: j.custom || {}, hidden: j.site?.hidden || [] })); return j; }
    } catch { /* mạng lỗi → dùng bản lưu */ }
  }
  try { return JSON.parse(fs.readFileSync(cache, 'utf8')); } catch { return { posts: [], pages: [] }; }
}
const merge = (base, extra) => { const m = new Map(base.map(p => [p.slug, p])); for (const p of extra || []) if (p?.slug) m.set(p.slug, p); return [...m.values()]; };
const live = await adminContent();
const posts = merge(readDir(path.join(paths.content, 'posts'), 'post'), live.posts).sort((a, b) => String(b.date).localeCompare(String(a.date)));
const pages = merge(readDir(path.join(paths.content, 'pages'), 'page'), live.pages);
fs.writeFileSync(path.join(paths.out, 'posts.json'), JSON.stringify({ posts, pages }));
// Tỉ lệ cửa hàng cho máy tính roll ở Góc luyện tập
try { fs.copyFileSync(path.join(paths.content, 'odds.json'), path.join(paths.out, 'odds.json')); } catch { /* không có file */ }
try { fs.copyFileSync(path.join(paths.content, 'hero-comps.json'), path.join(paths.out, 'hero-comps.json')); } catch { /* không có file */ }
console.log(`Nội dung: ${posts.length} bài viết, ${pages.length} trang`);
// Điều kiện mở khoá tướng (content/unlocks.json) ghép với ảnh tướng và số liệu trận → public/data/unlocks.json
buildUnlocks();
await buildSeo();

