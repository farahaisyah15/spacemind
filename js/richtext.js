// Rich-text helpers: sanitise HTML, convert between plain text / HTML / Markdown.
// No dependencies. The stored format is a small, safe subset of HTML.

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'HR', 'PRE']);
const INLINE_MAP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function safeLink(href) {
  const h = String(href || '').trim();
  return /^(https?:\/\/|mailto:)/i.test(h) ? h : /^www\./i.test(h) ? 'https://' + h : '';
}

/** Clean arbitrary HTML down to the allowed subset (idempotent). */
export function sanitizeHtml(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const out = document.createElement('div');

  const walk = (src, dst) => {
    for (const n of [...src.childNodes]) {
      if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|LINK|META|SVG|FORM|INPUT|BUTTON|TEXTAREA|SELECT)$/.test(tag)) continue;
      if (INLINE_MAP[tag]) { const el = document.createElement(INLINE_MAP[tag]); walk(n, el); dst.appendChild(el); continue; }
      if (tag === 'BR') { dst.appendChild(document.createElement('br')); continue; }
      if (tag === 'HR') { dst.appendChild(document.createElement('hr')); continue; }
      if (tag === 'A') {
        const href = safeLink(n.getAttribute('href'));
        if (!href) { walk(n, dst); continue; }
        const a = document.createElement('a');
        a.setAttribute('href', href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer');
        walk(n, a); dst.appendChild(a); continue;
      }
      if (tag === 'H1' || tag === 'H2' || tag === 'H3') { const el = document.createElement(tag === 'H1' ? 'h2' : tag.toLowerCase()); walk(n, el); dst.appendChild(el); continue; }
      if (tag === 'P' || tag === 'DIV' || tag === 'BLOCKQUOTE' || tag === 'LI' || tag === 'PRE') {
        const name = tag === 'DIV' || tag === 'PRE' ? 'p' : tag.toLowerCase();
        const el = document.createElement(name);
        if (tag === 'LI' && n.getAttribute('data-c') === '1') el.setAttribute('data-c', '1');
        walk(n, el); dst.appendChild(el); continue;
      }
      if (tag === 'UL' || tag === 'OL') {
        const el = document.createElement(tag.toLowerCase());
        if (tag === 'UL' && n.classList.contains('cl')) el.className = 'cl';
        walk(n, el); dst.appendChild(el); continue;
      }
      walk(n, dst); // unknown element: keep its text/children, drop the wrapper (also strips style, class, on* attrs)
    }
  };
  walk(doc.body, out);
  // empty paragraphs/headings need a <br> or they collapse to nothing when shown
  out.querySelectorAll('p, h2, h3, blockquote').forEach((el) => { if (!el.textContent && !el.querySelector('br, hr')) el.appendChild(document.createElement('br')); });
  return out.innerHTML;
}

/** Plain text (old-style content) → HTML paragraphs. */
export function plainToHtml(text) {
  const t = String(text ?? '').replace(/\r\n?/g, '\n');
  if (!t.trim()) return '<p><br></p>';
  return t.split('\n').map((l) => (l.trim() ? `<p>${esc(l)}</p>` : '<p><br></p>')).join('');
}

const isEmptyHtml = (html) => !String(html || '').replace(/<br\s*\/?>|<\/?p>|&nbsp;|\s/gi, '').length;
export { isEmptyHtml };

function root(html) { const d = document.createElement('div'); d.innerHTML = sanitizeHtml(html); return d; }

/** Visible plain text (used for search, card excerpts and .txt export). */
export function htmlToText(html) {
  const lines = [];
  const inline = (n) => {
    let s = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) s += c.nodeValue;
      else if (c.nodeType === 1) {
        if (c.tagName === 'BR') s += '\n';
        else if (c.tagName === 'UL' || c.tagName === 'OL') continue;
        else s += inline(c);
      }
    }
    return s;
  };
  const list = (el, depth) => {
    let i = 0;
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      i++;
      const bullet = el.tagName === 'OL' ? `${i}. ` : el.classList.contains('cl') ? (li.getAttribute('data-c') === '1' ? '☑ ' : '☐ ') : '• ';
      lines.push('  '.repeat(depth) + bullet + inline(li).trim());
      for (const sub of li.children) if (sub.tagName === 'UL' || sub.tagName === 'OL') list(sub, depth + 1);
    }
  };
  const block = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue.trim()) lines.push(c.nodeValue.trim()); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'UL' || c.tagName === 'OL') list(c, 0);
      else if (c.tagName === 'HR') lines.push('—');
      else if (BLOCKS.has(c.tagName)) lines.push(inline(c).replace(/\n+$/, ''));
      else lines.push(inline(c));
    }
  };
  block(root(html));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Markdown (used for .md export). */
export function htmlToMarkdown(html) {
  const inline = (n) => {
    let s = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) s += c.nodeValue.replace(/([*_`\\<])/g, '\\$1');
      else if (c.nodeType === 1) {
        const t = c.tagName;
        if (t === 'UL' || t === 'OL') continue;
        const inner = inline(c);
        if (t === 'B') s += inner.trim() ? `**${inner}**` : inner;
        else if (t === 'I') s += inner.trim() ? `*${inner}*` : inner;
        else if (t === 'S') s += `~~${inner}~~`;
        else if (t === 'CODE') s += '`' + c.textContent + '`';
        else if (t === 'A') s += `[${inner}](${c.getAttribute('href')})`;
        else if (t === 'BR') s += '  \n';
        else s += inner; // u and others have no Markdown form
      }
    }
    return s;
  };
  const out = [];
  const list = (el, depth) => {
    let i = 0;
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      i++;
      const mark = el.tagName === 'OL' ? `${i}. ` : el.classList.contains('cl') ? (li.getAttribute('data-c') === '1' ? '- [x] ' : '- [ ] ') : '- ';
      out.push('  '.repeat(depth) + mark + inline(li).trim());
      for (const sub of li.children) if (sub.tagName === 'UL' || sub.tagName === 'OL') list(sub, depth + 1);
    }
    if (!depth) out.push('');
  };
  for (const c of root(html).childNodes) {
    if (c.nodeType === 3) { if (c.nodeValue.trim()) out.push(c.nodeValue.trim(), ''); continue; }
    const t = c.tagName;
    if (t === 'UL' || t === 'OL') list(c, 0);
    else if (t === 'H2') out.push('## ' + inline(c).trim(), '');
    else if (t === 'H3') out.push('### ' + inline(c).trim(), '');
    else if (t === 'BLOCKQUOTE') out.push('> ' + inline(c).trim(), '');
    else if (t === 'HR') out.push('---', '');
    else out.push(inline(c).trim(), '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
