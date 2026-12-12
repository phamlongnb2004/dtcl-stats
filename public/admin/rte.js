// Trình soạn trực quan cho bài viết: chuyển nội dung đang soạn (HTML) về Markdown để lưu.
// Chỉ sinh đúng phần Markdown mà /assets/md.js hiểu (tiêu đề, đoạn, danh sách, bảng, trích dẫn, đậm, nghiêng, code, link, ảnh),
// nên bài cũ vẫn lưu dạng Markdown như trước và mở ra sửa lại không bị đổi.
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'PRE', 'HR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'FIGURE', 'FIGCAPTION', 'ASIDE', 'MAIN', 'NAV', 'DL', 'DT', 'DD']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'META', 'LINK', 'TITLE', 'HEAD']);
const isBlock = n => n.nodeType === 1 && BLOCK.has(n.tagName);
const hasBlock = n => [...n.childNodes].some(isBlock);

// chỉ nhận link http(s), đường dẫn trong web, # và mailto — giống md.js
export function cleanUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^(www\.|[a-z0-9-]+\.[a-z]{2,}(\/|$))/i.test(u)) u = 'https://' + u;
  if (!/^(https?:\/\/|\/(?!\/)|#|mailto:)/i.test(u)) return '';
  return u.replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}
const wrap = (s, m) => { const x = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return x[2] ? `${x[1]}${m}${x[2]}${m}${x[3]}` : s; };

function inl(node, ctx = {}) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/[\s ]+/g, ' '); continue; }
    if (n.nodeType !== 1 || SKIP.has(n.tagName)) continue;
    const t = n.tagName;
    if (t === 'BR') { out += ' '; continue; }
    if (t === 'IMG') {
      const src = cleanUrl(n.getAttribute('src'));
      if (src && !/^data:/i.test(src)) out += `![${(n.getAttribute('alt') || '').replace(/[[\]\n]/g, '').trim()}](${src})`;
      continue;
    }
    const bold = t === 'STRONG' || t === 'B' || /font-weight:\s*(bold|[6-9]00)/i.test(n.getAttribute('style') || '');
    const ital = t === 'EM' || t === 'I' || /font-style:\s*italic/i.test(n.getAttribute('style') || '');
    if (t === 'A') {
      const href = cleanUrl(n.getAttribute('href')), txt = inl(n, { ...ctx, link: true });
      out += href && txt.trim() && !ctx.link ? wrapLink(txt, href) : txt;
      continue;
    }
    if (t === 'CODE' && !ctx.code) { out += wrap(inl(n, { ...ctx, code: true }).replace(/`/g, ''), '`'); continue; }
    if (bold && !ctx.b && !ctx.i && !ctx.code) { out += wrap(inl(n, { ...ctx, b: true }).replace(/\*/g, ''), '**'); continue; }
    if (ital && !ctx.b && !ctx.i && !ctx.code) { out += wrap(inl(n, { ...ctx, i: true }).replace(/\*/g, ''), '*'); continue; }
    const inner = inl(n, ctx);
    out += isBlock(n) ? ` ${inner} ` : inner;
  }
  return out;
}
function wrapLink(txt, href) {
  const x = txt.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return `${x[1]}[${x[2].replace(/[[\]]/g, '')}](${href})${x[3]}`;
}
const line = s => s.replace(/\s+/g, ' ').trim();
// một dòng đoạn văn bắt đầu bằng # | > - 1. sẽ bị md.js hiểu nhầm thành tiêu đề/bảng/danh sách: chèn một ký tự rỗng vô hình phía trước
const para = s => (/^(#{1,4}\s|\||>|[-*]\s|\d+\.\s)/.test(s) ? '\u200b' + s : s);

function blocks(root, out) {
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const box = root.ownerDocument.createElement('p');
    run.forEach(n => box.append(n.cloneNode(true)));
    run = [];
    paragraph(box, out);
  };
  for (const n of [...root.childNodes]) {
    if (n.nodeType === 1 && SKIP.has(n.tagName)) continue;
    if (n.nodeType === 1 && n.tagName === 'BR') { flush(); continue; }
    if (!isBlock(n)) { if (n.nodeType === 3 || n.nodeType === 1) run.push(n); continue; }
    flush();
    block(n, out);
  }
  flush();
}
function paragraph(n, out) {
  if (hasBlock(n)) return blocks(n, out);
  // xuống dòng trong đoạn (Shift+Enter) thành đoạn mới, vì Markdown của web gộp các dòng liền nhau
  let seg = [];
  const push = () => {
    const box = n.ownerDocument.createElement('p'); seg.forEach(x => box.append(x.cloneNode(true))); seg = [];
    const s = line(inl(box)); if (s) out.push(para(s));
  };
  for (const c of n.childNodes) { if (c.nodeType === 1 && c.tagName === 'BR') push(); else seg.push(c); }
  push();
}
function block(n, out) {
  const t = n.tagName;
  if (/^H[1-6]$/.test(t)) {
    const s = line(inl(n)); if (!s) return;
    const lv = Math.min(4, Math.max(2, +t[1]));
    out.push('#'.repeat(lv) + ' ' + s); return;
  }
  if (t === 'UL' || t === 'OL') {
    const items = [];
    const walk = (list, ordered) => {
      for (const li of list.children) {
        if (li.tagName === 'UL' || li.tagName === 'OL') { walk(li, li.tagName === 'OL'); continue; }
        const own = li.cloneNode(true); own.querySelectorAll('ul,ol').forEach(x => x.remove());
        const s = line(inl(own)); if (s) items.push({ s, ordered });
        li.querySelectorAll(':scope > ul, :scope > ol').forEach(x => walk(x, x.tagName === 'OL'));
      }
    };
    walk(n, t === 'OL');
    if (!items.length) return;
    let k = 0;
    out.push(items.map(x => (items[0].ordered ? `${++k}. ` : '- ') + x.s).join('\n')); return;
  }
  if (t === 'BLOCKQUOTE') { const s = line(inl(n)); if (s) out.push('> ' + s); return; }
  if (t === 'TABLE') return table(n, out);
  if (t === 'HR') return;
  if (t === 'PRE') { n.textContent.split('\n').map(line).filter(Boolean).forEach(s => out.push(para(s))); return; }
  if (t === 'LI' || t === 'DT' || t === 'DD' || t === 'TR' || t === 'TD' || t === 'TH' || t === 'FIGCAPTION') return paragraph(n, out);
  if (t === 'THEAD' || t === 'TBODY' || t === 'TFOOT') return blocks(n, out);
  // div, section, p, figure…
  paragraph(n, out);
}
function table(n, out) {
  const rows = [...n.querySelectorAll('tr')].filter(r => r.closest('table') === n)
    .map(r => [...r.children].filter(c => c.tagName === 'TD' || c.tagName === 'TH').map(c => line(inl(c)).replace(/\|/g, '/')));
  const w = Math.max(0, ...rows.map(r => r.length));
  if (!w || !rows.length) return;
  const fmt = r => '| ' + Array.from({ length: w }, (_, i) => r[i] || '').join(' | ') + ' |';
  if (rows.length === 1 && rows[0].every(c => !c)) return;
  out.push([fmt(rows[0]), '|' + Array(w).fill('---').join('|') + '|', ...rows.slice(1).map(fmt)].join('\n'));
}

// HTML (một phần tử DOM) → Markdown
export function htmlToMd(root) {
  const out = [];
  blocks(root, out);
  return out.join('\n\n').trim();
}
// chuỗi HTML (ví dụ khi dán) → Markdown
export function htmlStringToMd(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return htmlToMd(doc.body);
}
