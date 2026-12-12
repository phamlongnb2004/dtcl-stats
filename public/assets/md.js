// Chuyển Markdown → HTML. Dùng chung cho: scripts/content.js (Node), trang admin (xem trước) và worker (lưu bài).
// Chỉ hỗ trợ phần Markdown hay dùng: tiêu đề, đoạn văn, danh sách, bảng, trích dẫn, đậm/nghiêng, code, link, ảnh.
// Mọi chữ đều được escape; link/ảnh chỉ nhận http(s), đường dẫn trong web, # và mailto.
export function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = u => (/^(https?:\/\/|\/(?!\/)|#|mailto:)/i.test(u) ? u : '#');
function inline(s) {
  return esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${safeUrl(src)}" alt="${alt}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const u = safeUrl(href), ext = /^https?:/i.test(u);
      return `<a href="${u}"${ext ? ' rel="noopener nofollow" target="_blank"' : ''}>${t}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function markdown(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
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
    // dòng bắt đầu bằng # nhưng không phải tiêu đề (ví dụ "#1") vẫn là đoạn văn
    while (i < lines.length && lines[i].trim() && (!para.length || !/^(#{1,4}\s|\||>|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i]))) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return { html: out.join('\n'), toc };
}
// Văn bản thuần để làm đoạn tóm tắt
export const plainText = md => String(md || '').replace(/[#*>|`[\]()!-]/g, ' ').replace(/\s+/g, ' ').trim();
