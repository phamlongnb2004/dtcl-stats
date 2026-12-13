// Tạo phần SEO cho web tĩnh (chạy tự động sau "npm run content", tức là cả lúc demo, update và đẩy lên Cloudflare):
//   public/index.html            trang chủ có tiêu đề, mô tả, Open Graph đúng tên web (SITE_NAME)
//   public/<đường-dẫn>/index.html  mỗi trang đội hình / tướng / trang bị / tộc hệ / bài viết có sẵn tiêu đề + mô tả riêng
//                                (Google, Facebook, Zalo đọc được ngay cả khi không chạy JavaScript)
//   public/sitemap.xml, public/robots.txt   (cần SITE_URL trong .env)
//   public/riot.txt              chuỗi xác minh Riot (RIOT_VERIFICATION trong .env)
// Mẫu HTML gốc nằm ở templates/index.html — sửa giao diện khung trang ở đó, không sửa public/index.html.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ROOT, config, paths } from '../lib/env.js';

const DISCLAIMER = name => `${name} isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.`;
const MANIFEST = path.join(paths.data, 'seo-files.json');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(path.join(paths.out, f), 'utf8')); } catch { return fb; } };

export async function buildSeo() {
  const { seoText } = await import(pathToFileURL(path.join(paths.public, 'assets', 'seo-text.js')).href);
  const tplFile = path.join(ROOT, 'templates', 'index.html');
  if (!fs.existsSync(tplFile)) return console.log('SEO: thiếu templates/index.html, bỏ qua');
  const tpl = fs.readFileSync(tplFile, 'utf8');
  // tên web, khẩu hiệu, thông báo luôn lấy theo .env (đổi tên không cần chạy lại thống kê)
  const meta = { ...readJson('meta.json', {}), siteName: config.siteName, tagline: config.siteTagline, announcement: config.announcement, contactEmail: config.contactEmail, author: config.authorName };
  if (fs.existsSync(path.join(paths.out, 'meta.json'))) fs.writeFileSync(path.join(paths.out, 'meta.json'), JSON.stringify(meta));
  const comps = readJson('comps.json', []), units = readJson('units.json', []), items = readJson('items.json', []);
  const traits = readJson('traits.json', []), posts = readJson('posts.json', { posts: [], pages: [] });
  const augments = readJson('augments.json', []);
  const unlocks = readJson('unlocks.json', null);
  const S = seoText(meta);
  const site = config.siteUrl;

  // dọn các trang tạo lần trước (đề phòng tướng/đội hình đã bị đổi tên)
  try { for (const f of JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))) fs.rmSync(path.join(paths.public, f), { force: true }); } catch { /* lần đầu */ }

  const routes = [];
  const add = (url, t, body = '') => routes.push({ url, ...t, body });
  const list = (arr, href, label) => `<ul>${arr.map(x => `<li><a href="${href(x)}">${esc(label(x))}</a></li>`).join('')}</ul>`;

  add('/', S.home(), list(comps.slice(0, 20), c => `/comps/${c.id}/`, c => `${c.tier || ''} · ${c.name}`));
  add('/comps/', S.comps(), list(comps, c => `/comps/${c.id}/`, c => `${c.tier || ''} · ${c.name}`));
  for (const c of comps) add(`/comps/${c.id}/`, S.comp(c), `<p>${esc(c.units.map(u => u.name).join(', '))}</p>`);
  // Đội hình lõi riêng của tướng (content/hero-comps.json) — cùng cách đặt đường dẫn như app.js.
  // Đội tự soạn trong admin thì Worker tự thêm vào sitemap.xml và tự in tiêu đề (đổi trong admin không cần build lại).
  const admin = (() => { try { return JSON.parse(fs.readFileSync(path.join(paths.data, 'admin-posts.json'), 'utf8')); } catch { return {}; } })();
  const guides = admin.guides || {}, hidden = new Set(admin.hidden || []);
  const heroFile = readJson('hero-comps.json', null);
  const unitName = Object.fromEntries(units.map(u => [u.id, u.name]));
  const usedIds = new Set(comps.map(c => c.id)), heroIds = [];
  for (const c of Object.values(admin.custom || {})) if (c?.id) usedIds.add(usedIds.has(c.id) ? `${c.id}-bien-tap` : c.id);
  for (const a of augments) {
    const m = String(a.id).match(/^DA_([A-Za-z]+\d+)_HeroAugment$/i);
    const h = m && heroFile?.comps?.[`da_${m[1].toLowerCase()}`];
    if (!h?.id || Object.values(guides).some(g => g?.coreAug === a.id)) continue;
    const names = (h.units || []).map(u => unitName[u.id]).filter(Boolean);
    if (names.length < 3) continue;
    const id = usedIds.has(h.id) ? `${h.id}-loi` : h.id;
    usedIds.add(id);
    if (hidden.has(id)) continue;
    heroIds.push(id);
    const c = { id, name: guides[`hero|${a.id}`]?.name || h.name, tier: h.tier, editor: true, units: names.map(name => ({ name })) };
    routes.push({ url: `/comps/${id}/`, ...S.comp(c), body: `<p>${esc(names.join(', '))}</p>`, lastmod: heroFile.updated || null });
  }
  add('/units/', S.units(), list(units, u => `/units/${u.slug}/`, u => `${u.tier || ''} · ${u.name}`));
  for (const u of units) add(`/units/${u.slug}/`, S.unit(u), `<p>${esc((u.traits || []).map(t => t.name).join(', '))}</p>`);
  add('/items/', S.items(), list(items, i => `/items/${i.slug}/`, i => i.name));
  for (const i of items) add(`/items/${i.slug}/`, S.item(i), i.desc ? `<p>${esc(i.desc)}</p>` : '');
  add('/traits/', S.traits(), list(traits, t => `/traits/${t.slug}/`, t => t.name));
  for (const t of traits) add(`/traits/${t.slug}/`, S.trait(t), t.desc ? `<p>${esc(t.desc)}</p>` : '');
  add('/augments/', S.augments(!!augments[0]?.catalog), list(augments, a => `/augments/${a.slug}/`, a => (a.catalog ? a.name : `${a.tier || ''} · ${a.name}`)));
  for (const a of augments) add(`/augments/${a.slug}/`, S.augment(a), a.desc ? `<p>${esc(a.desc)}</p>` : '');
  add('/team-builder/', S.teamBuilder());
  add('/table/', S.table());
  add('/ai-len-ai-xuong/', S.movers());
  add('/so-sanh-server/', S.regions());
  add('/luyen-tap/', S.practice());
  add('/may-tinh-roll/', S.rollTools());
  add('/tao-tier-list/', S.tierMaker());
  add('/gop-y/', S.feedback());
  // Mở khoá tướng: in sẵn điều kiện từng tướng thành chữ để Google đọc được
  if (unlocks?.champions?.length) add('/mo-khoa-tuong/', S.unlocks(unlocks),
    `<ol>${(unlocks.rules || []).map(r => `<li>${esc(r)}</li>`).join('')}</ol><ul>${unlocks.champions.map(c => `<li><b>${esc(c.name)}</b> (${c.cost} vàng${c.level ? `, cấp ${c.level}+` : ''}): ${esc(c.text)}</li>`).join('')}</ul>`);
  if (meta.hasLeaderboard) add('/bang-xep-hang/', S.leaderboard());
  for (const p of [...(posts.posts || []), ...(posts.pages || [])]) {
    // Bài viết có tác giả, ngày đăng cho Google (Article); trang thông tin thì không
    const ld = p.type === 'post' ? { '@context': 'https://schema.org', '@type': 'Article', headline: p.title, inLanguage: 'vi',
      author: { '@type': 'Person', name: p.author || config.authorName }, publisher: { '@type': 'Organization', name: config.siteName },
      ...(p.date ? { datePublished: p.date } : {}), ...(site ? { mainEntityOfPage: `${site}/${p.slug}/` } : {}) } : null;
    routes.push({ url: `/${p.slug}/`, ...S.post(p), body: `${p.type === 'post' ? `<p>${esc(p.author || config.authorName)}${p.date ? ` · ${esc(p.date)}` : ''}</p>` : ''}${(p.html || '').replace(/<p>\[\[doi-hinh:([\w-]+)\]\]<\/p>/g, (_, id) => { const c = comps.find(x => x.id === id); return c ? `<p><a href="/comps/${c.id}/">${esc(c.name)}</a></p>` : ''; })
      .replace(/<p>\[\[toc-he:([\w-]+)\]\]<\/p>/g, (_, id) => { const us = units.filter(u => (u.traits || []).some(x => x.id === id)).sort((a, b) => a.cost - b.cost); return us.length ? `<ul>${us.map(u => `<li><a href="/units/${u.slug || u.id}/">${esc(u.name)}</a> (${u.cost} vàng)</li>`).join('')}</ul>` : ''; })
      .replace(/<p>\[\[doi-hinh-toc:([\w-]+)\]\]<\/p>/g, (_, id) => comps.filter(c => c.games >= 30 && (c.traits || []).some(x => x.id === id)).sort((a, b) => a.avg - b.avg).slice(0, 2).map(c => `<p><a href="/comps/${c.id}/">${esc(c.name)}</a></p>`).join(''))}`, ld });
  }
  const cats = [...new Set((posts.posts || []).map(p => p.category).filter(Boolean))];
  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  for (const c of cats) add(`/category/${slug(c)}/`, S.category(c));

  const jsonld = site ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: config.siteName, url: `${site}/`, inLanguage: 'vi' })}</script>` : '';
  const written = [];
  for (const r of routes) {
    const extra = site ? [`<link rel="canonical" href="${esc(site + r.url)}">`, `<meta property="og:url" content="${esc(site + r.url)}">`, `<meta property="og:image" content="${esc(site)}/assets/og.png">`].join('\n  ') : '';
    const html = tpl
      .replaceAll('{{TITLE}}', esc(r.title)).replaceAll('{{DESC}}', esc(r.desc))
      .replaceAll('{{SITE_NAME}}', esc(config.siteName)).replaceAll('{{TAGLINE}}', esc(config.siteTagline))
      .replace('{{HEAD_EXTRA}}', extra).replace('{{JSONLD}}', () => r.url === '/' ? jsonld : r.ld ? `<script type="application/ld+json">${JSON.stringify(r.ld).replace(/</g, '\\u003c')}</script>` : '')
      .replace('{{DISCLAIMER}}', esc(DISCLAIMER(config.siteName)))
      .replace('{{CONTACT}}', config.contactEmail ? `Liên hệ: <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a> · <a href="/lien-he/">Trang liên hệ</a>` : '<a href="/lien-he/">Liên hệ</a>')
      .replace('{{PRERENDER}}', () => `<div class="prerender"><h1>${esc(r.h1)}</h1>${r.desc ? `<p>${esc(r.desc)}</p>` : ''}${r.body}<p class="loading">Đang tải dữ liệu…</p></div>`);
    const rel = r.url === '/' ? 'index.html' : path.join(r.url.replace(/^\/|\/$/g, ''), 'index.html');
    const file = path.join(paths.public, rel);
    if (!path.resolve(file).startsWith(paths.public)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    if (rel !== 'index.html') written.push(rel);
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(written));
  // Cho Worker: in tiêu đề và đưa vào sitemap.xml các đội tự soạn trong admin mà không cần build lại
  fs.writeFileSync(path.join(paths.out, 'seo-comps.json'), JSON.stringify({ ids: comps.map(c => c.id), hero: heroIds, units: unitName }));
  // xoá thư mục rỗng còn sót
  for (const d of ['comps', 'units', 'items', 'traits', 'category', 'augments', 'team-builder', 'mo-khoa-tuong']) {
    const dir = path.join(paths.public, d);
    if (!fs.existsSync(dir)) continue;
    for (const sub of fs.readdirSync(dir)) { const p = path.join(dir, sub); if (fs.statSync(p).isDirectory() && !fs.readdirSync(p).length) fs.rmdirSync(p); }
  }

  fs.writeFileSync(path.join(paths.public, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ''}`);
  const sm = path.join(paths.public, 'sitemap.xml');
  if (site) {
    const today = new Date(meta.updatedAt || Date.now()).toISOString().slice(0, 10);
    fs.writeFileSync(sm, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map(r => `  <url><loc>${esc(site + r.url)}</loc><lastmod>${/^\d{4}-\d\d-\d\d/.test(r.lastmod || '') ? r.lastmod.slice(0, 10) : today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  } else fs.rmSync(sm, { force: true });
  const riot = path.join(paths.public, 'riot.txt');
  if (config.riotVerification) fs.writeFileSync(riot, config.riotVerification); else fs.rmSync(riot, { force: true });

  console.log(`SEO: ${routes.length} trang${site ? ', sitemap.xml' : ' (chưa có SITE_URL nên chưa tạo sitemap.xml)'}${config.riotVerification ? ', riot.txt' : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildSeo();
