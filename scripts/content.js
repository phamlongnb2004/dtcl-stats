// Biên dịch bài viết Markdown trong content/posts và content/pages → public/data/posts.json
// Đầu mỗi file có khối thông tin:
// ---
// title: Thông Tin Bản Cập Nhật DTCL 16.1
// date: 2026-12-08
// category: Cập Nhật            (bài viết)  |  group: Hệ Thống  (trang trong "Bảng Tỷ Lệ")
// cover: /assets/covers/16-1.jpg  (tuỳ chọn)
// excerpt: Tóm tắt ngắn            (tuỳ chọn)
// ---
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../lib/env.js';
import { slugify } from '../lib/util.js';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function inline(s) {
  return esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function markdown(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [], toc = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)$/))) {
      const lv = m[1].length, text = m[2].trim(), id = slugify(text);
      if (lv <= 3) toc.push({ level: lv, text, id });
      out.push(`<h${lv} id="${id}">${inline(text)}</h${lv}>`); i++; continue;
    }
    if (/^\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(/^\|?\s*:?-{2,}/.test(rows[1] || '') ? 2 : 1).map(cells);
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(l) || /^\s*\d+\.\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l), items = [];
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+\.\s+/.test(lines[i]))) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${inline(q.join(' '))}</blockquote>`); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|\||>|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return { html: out.join('\n'), toc };
}

function readDir(dir, type) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const fm = {};
    let body = src;
    const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (m) {
      body = src.slice(m[0].length);
      for (const line of m[1].split(/\r?\n/)) { const k = line.match(/^(\w+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim(); }
    }
    const { html, toc } = markdown(body);
    const text = body.replace(/[#*>|`[\]()!-]/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      type, slug: fm.slug || slugify(f.replace(/\.md$/, '')), title: fm.title || f, date: fm.date || null,
      category: fm.category || (type === 'post' ? 'Tin Tức' : null), group: fm.group || null, icon: fm.icon || null,
      cover: fm.cover || null, excerpt: fm.excerpt || text.slice(0, 160), html, toc,
    };
  });
}

const posts = readDir(path.join(paths.content, 'posts'), 'post').sort((a, b) => String(b.date).localeCompare(String(a.date)));
const pages = readDir(path.join(paths.content, 'pages'), 'page');
fs.writeFileSync(path.join(paths.out, 'posts.json'), JSON.stringify({ posts, pages }));
console.log(`Nội dung: ${posts.length} bài viết, ${pages.length} trang`);
