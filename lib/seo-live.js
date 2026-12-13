// Đội hình tự soạn trong admin (lưu ở KV) cho Google: thêm vào sitemap.xml và in sẵn tiêu đề, mô tả, canonical
// cho trang /comps/<id>/ — tạo/sửa/xoá đội trong admin là sitemap tự đổi theo, không cần build lại.
// Dùng trong worker/index.js; tách riêng để thử được bằng Node.
import { seoText } from '../public/assets/seo-text.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Giống app.js: id trùng đội từ số liệu thì thêm "-bien-tap"; cần ít nhất 3 tướng còn trong mùa; đội bị ẩn thì bỏ
export function customRoutes({ custom = {}, hidden = [], guides = {} } = {}, lite = {}) {
  const dataIds = new Set(lite.ids || []), names = lite.units || {}, hide = new Set(hidden);
  const out = [];
  for (const def of Object.values(custom)) {
    if (!def?.id || !/^[a-z0-9-]{2,60}$/.test(def.id)) continue;
    const units = (def.units || []).map(u => names[u?.id]).filter(Boolean);
    if (units.length < 3) continue;
    const id = dataIds.has(def.id) ? `${def.id}-bien-tap` : def.id;
    if (hide.has(id)) continue;
    out.push({ id, name: guides[`ed|${def.id}`]?.name || def.name || id, tier: def.tier, editor: true,
      units: units.map(name => ({ name })), lastmod: /^\d{4}-\d\d-\d\d/.test(def.updatedAt || '') ? def.updatedAt.slice(0, 10) : null });
  }
  return out;
}

// Thêm đội tự soạn vào cuối sitemap.xml tĩnh (đội đã có sẵn trong sitemap thì giữ nguyên)
export function sitemapWithCustom(xml, routes) {
  const site = (String(xml).match(/<loc>(https?:\/\/[^<\/]+)/) || [])[1];
  if (!site || !routes.length) return xml;
  const have = new Set([...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
  const today = new Date().toISOString().slice(0, 10);
  const add = routes.map(r => `${site}/comps/${r.id}/`).map((loc, i) => have.has(esc(loc)) ? '' : `  <url><loc>${esc(loc)}</loc><lastmod>${routes[i].lastmod || today}</lastmod></url>\n`).join('');
  return add ? String(xml).replace('</urlset>', `${add}</urlset>`) : xml;
}

// Lấy trang /comps/ tĩnh làm khung, thay tiêu đề, mô tả, canonical và phần chữ in sẵn bằng của đội này
export function customCompPage(html, meta, c) {
  const S = seoText(meta).comp(c);
  const site = (String(html).match(/<link rel="canonical" href="(https?:\/\/[^"\/]+)/) || [])[1];
  if (!site) return null;
  const url = `${site}/comps/${c.id}/`;
  return String(html)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(S.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(S.desc)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(S.title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(S.desc)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${esc(url)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${esc(url)}">`)
    .replace(/<div class="prerender">[\s\S]*?<p class="loading">/, () =>
      `<div class="prerender"><h1>${esc(S.h1)}</h1><p>${esc(S.desc)}</p><p>${esc(c.units.map(u => u.name).join(', '))}</p><p class="loading">`);
}
