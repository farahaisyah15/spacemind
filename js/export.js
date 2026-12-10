// Export a single item to PDF (print), Word (.doc), Markdown or plain text. No libraries.
import { TYPES, getCollection, itemTitle, PROJECT_STATUS, IDEA_STAGE, RESOURCE_KIND, RESOURCE_STATUS } from './store.js';
import { downloadFile, fmtDate } from './utils.js';
import { plainToHtml, sanitizeHtml, htmlToMarkdown, htmlToText, isEmptyHtml } from './richtext.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const bodyHtml = (it) => sanitizeHtml(it.body && !isEmptyHtml(it.body) ? it.body : plainToHtml(it.content));

function metaLines(it) {
  const m = [TYPES[it.type].label];
  const col = it.collectionId ? getCollection(it.collectionId) : null;
  if (it.type === 'project') m.push(PROJECT_STATUS[it.status], it.dueDate ? 'Due ' + fmtDate(it.dueDate) : '');
  if (it.type === 'idea') m.push(IDEA_STAGE[it.stage]);
  if (it.type === 'resource') m.push(RESOURCE_KIND[it.kind], RESOURCE_STATUS[it.status], it.progress ? it.progress + '%' : '');
  if (col) m.push('Collection: ' + col.name);
  if (it.tags.length) m.push(it.tags.map((t) => '#' + t).join(' '));
  return m.filter(Boolean);
}

function tasksHtml(it) {
  if (!it.tasks?.length) return '';
  return `<h2>Tasks</h2><ul>${it.tasks.map((t) => `<li>${t.done ? '☑' : '☐'} ${esc(t.text)}</li>`).join('')}</ul>`;
}

/** Full standalone HTML of the item (used for print and Word). */
function documentHtml(it, forWord) {
  const link = it.url ? `<p class="url">${esc(it.url)}</p>` : '';
  const body = bodyHtml(it)
    .replace(/<ul class="cl">([\s\S]*?)<\/ul>/g, (_, inner) => `<ul style="list-style:none;padding-left:4px">${inner.replace(/<li data-c="1">/g, '<li>☑ ').replace(/<li>/g, '<li>☐ ')}</ul>`);
  return `<h1>${esc(itemTitle(it))}</h1>
    <p class="meta">${esc(metaLines(it).join('  ·  '))}</p>${link}
    <div class="body">${body}</div>${tasksHtml(it)}
    ${forWord ? '' : `<p class="foot">SpaceMind · ${esc(fmtDate(it.updatedAt))}</p>`}`;
}

const DOC_CSS = `body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;color:#252238}
h1{font-size:22pt;margin:0 0 4pt}h2{font-size:15pt;margin:14pt 0 4pt}h3{font-size:12.5pt;margin:12pt 0 3pt}
p{margin:0 0 7pt}.meta{color:#7566B5;font-size:10pt;margin-bottom:12pt}.url{color:#5B8DEF;font-size:10pt}
blockquote{margin:6pt 0;padding-left:10pt;border-left:3pt solid #B9A9E8;color:#555}hr{border:0;border-top:1px solid #ccc;margin:10pt 0}
ul,ol{margin:0 0 8pt}.foot{color:#88849A;font-size:9pt;margin-top:24pt}a{color:#5B8DEF}`;

export const safeName = (it) => (itemTitle(it).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'SpaceMind note');

export function exportItem(it, format) {
  const name = safeName(it);
  if (format === 'pdf') return printPdf(it);
  if (format === 'doc') {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(itemTitle(it))}</title><style>${DOC_CSS}</style></head><body>${documentHtml(it, true)}</body></html>`;
    return downloadFile(`${name}.doc`, '﻿' + html, 'application/msword');
  }
  if (format === 'md') {
    const tasks = it.tasks?.length ? '\n\n## Tasks\n\n' + it.tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n') : '';
    const md = `# ${itemTitle(it)}\n\n*${metaLines(it).join(' · ')}*\n\n${it.url ? it.url + '\n\n' : ''}${htmlToMarkdown(bodyHtml(it))}${tasks}\n`;
    return downloadFile(`${name}.md`, md, 'text/markdown');
  }
  if (format === 'txt') {
    const tasks = it.tasks?.length ? '\n\nTasks\n' + it.tasks.map((t) => `${t.done ? '☑' : '☐'} ${t.text}`).join('\n') : '';
    const txt = `${itemTitle(it)}\n${metaLines(it).join(' · ')}\n${it.url ? it.url + '\n' : ''}\n${htmlToText(bodyHtml(it))}${tasks}\n`;
    return downloadFile(`${name}.txt`, txt, 'text/plain');
  }
}

/** PDF = the browser's print dialog ("Save as PDF"), showing only this item. */
function printPdf(it) {
  let box = document.getElementById('print-root');
  if (!box) { box = document.createElement('div'); box.id = 'print-root'; document.body.appendChild(box); }
  box.innerHTML = `<style>${DOC_CSS}</style>${documentHtml(it, false)}`;
  const prevTitle = document.title;
  document.title = safeName(it); // becomes the suggested PDF file name
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    document.title = prevTitle;
    box.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 60);
}
