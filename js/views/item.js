// Full-page item editor: rich text (bold, italic, lists, checklists…), autosave, export.
import {
  TYPES, PROJECT_STATUS, IDEA_STAGE, RESOURCE_KIND, RESOURCE_STATUS,
  getItem, addItem, updateItem, deleteItem, restoreItem, setArchived, getData, addCollection, itemTitle,
} from '../store.js';
import { esc, parseTags, uid, normaliseUrl, relTime, fmtDate } from '../utils.js';
import { icon, toast, modal, confirmDialog, promptDialog } from '../ui.js';
import { sanitizeHtml, plainToHtml, htmlToText, isEmptyHtml, safeLink } from '../richtext.js';
import { exportItem } from '../export.js';
import { emptyState } from './components.js';
import { takeNewDefaults } from '../editor.js';

/* The page currently open (so app.js can save pending text before navigating away). */
let current = null;
export const flushItemEditor = () => current?.flush();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushItemEditor(); });
window.addEventListener('pagehide', flushItemEditor);

const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');

export function itemView(id) {
  const it = getItem(id);
  if (!it) return notFound();
  return buildView({ it });
}
export function newItemView(type) {
  const d = takeNewDefaults();
  return buildView({ draft: { type: TYPES[type] ? type : 'note', ...d } });
}
const notFound = () => ({
  render: () => emptyState('note', 'Item not found', 'It may have been deleted on another device.', '<a class="btn btn-ghost" href="#/notes">Back to notes</a>'),
});

function buildView({ it, draft }) {
  // S = the item's fields as shown on the page (body/title are read from the DOM when saving)
  const S = it
    ? { id: it.id, type: it.type, url: it.url, tags: [...it.tags], collectionId: it.collectionId, favourite: it.favourite,
        status: it.status, dueDate: it.dueDate || '', stage: it.stage, kind: it.kind, progress: it.progress || 0, tasks: structuredClone(it.tasks || []) }
    : { id: null, type: draft.type, url: draft.url || '', tags: draft.tags || [], collectionId: draft.collectionId || null, favourite: false,
        status: undefined, dueDate: '', stage: 'spark', kind: 'article', progress: 0, tasks: [] };
  let archived = !!it?.archived;
  let dead = false, timer = null;

  /* ---------- markup ---------- */
  const TB = [
    ['undo', '↶', 'Undo'], ['redo', '↷', 'Redo'], '|',
    ['bold', '<b>B</b>', 'Bold (Ctrl+B)'], ['italic', '<i>I</i>', 'Italic (Ctrl+I)'], ['underline', '<u>U</u>', 'Underline (Ctrl+U)'], ['strike', '<s>S</s>', 'Strikethrough'], '|',
    ['h2', 'H1', 'Heading'], ['h3', 'H2', 'Subheading'], ['quote', '❝', 'Quote'], '|',
    ['ul', icon('list'), 'Bullet list'], ['ol', '1.', 'Numbered list'], ['cl', icon('checklist'), 'Checklist (tick boxes)'], '|',
    ['link', icon('link'), 'Link'], ['hr', '―', 'Divider line'], ['clear', 'Tx', 'Clear formatting'],
  ];
  const toolbar = TB.map((t) => (t === '|' ? '<span class="tb-sep"></span>' : `<button type="button" class="tb" data-act="${t[0]}" title="${t[2]}" aria-label="${t[2]}">${t[1]}</button>`)).join('');

  function sideHtml() {
    const cols = getData().collections;
    let typeFields = '';
    if (S.type === 'project') {
      const st = PROJECT_STATUS[S.status] ? S.status : 'planning';
      typeFields = `
      <div class="row2">
        <label class="field"><span>Status</span><select name="status" class="select">${opts(PROJECT_STATUS, st)}</select></label>
        <label class="field"><span>Due date</span><input type="date" name="dueDate" value="${esc(S.dueDate)}"></label>
      </div>
      <div class="field"><span>Project tasks</span>
        <ul class="tasks" data-tasks>${S.tasks.map((t) => `
          <li data-tid="${t.id}"><label class="check"><input type="checkbox" ${t.done ? 'checked' : ''} data-tdone><span></span></label>
          <input class="task-text ${t.done ? 'done' : ''}" value="${esc(t.text)}" data-ttext aria-label="Task">
          <button type="button" class="icon-btn sm" data-tdel aria-label="Remove task">${icon('close')}</button></li>`).join('')}
        </ul>
        <div class="task-add"><input placeholder="Add a task, press Enter" data-tnew><button type="button" class="btn btn-ghost sm" data-tadd>${icon('plus')}Add</button></div>
      </div>`;
    } else if (S.type === 'idea') {
      typeFields = `<label class="field"><span>Stage</span><select name="stage" class="select">${opts(IDEA_STAGE, S.stage || 'spark')}</select></label>`;
    } else if (S.type === 'resource') {
      const st = RESOURCE_STATUS[S.status] ? S.status : 'to-learn';
      typeFields = `
      <div class="row2">
        <label class="field"><span>Format</span><select name="kind" class="select">${opts(RESOURCE_KIND, S.kind || 'article')}</select></label>
        <label class="field"><span>Status</span><select name="status" class="select">${opts(RESOURCE_STATUS, st)}</select></label>
      </div>
      <label class="field"><span>Progress <b data-pv>${S.progress || 0}%</b></span><input type="range" name="progress" min="0" max="100" step="5" value="${S.progress || 0}"></label>`;
    }
    return `
      <h2 class="side-h">Details</h2>
      <div class="field"><span>Type</span>
        <div class="type-switch">${Object.entries(TYPES).map(([k, v]) =>
          `<button type="button" class="tchip t-${k} ${S.type === k ? 'on' : ''}" data-type="${k}" aria-pressed="${S.type === k}">${icon(v.icon)}<span>${v.label}</span></button>`).join('')}</div></div>
      <label class="field"><span>Link${S.type === 'bookmark' || S.type === 'resource' ? '' : ' (optional)'}</span><input name="url" type="url" inputmode="url" value="${esc(S.url)}" placeholder="https://"></label>
      ${typeFields}
      <label class="field"><span>Collection</span>
        <select name="collectionId" class="select">
          <option value="">None</option>
          ${cols.map((c) => `<option value="${c.id}" ${c.id === S.collectionId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          <option value="__new">+ New collection…</option>
        </select></label>
      <label class="field"><span>Tags</span><input name="tags" value="${esc(S.tags.join(', '))}" placeholder="e.g. work, reading" autocapitalize="off"></label>
      ${it?.inbox && getItem(S.id)?.inbox ? `<div class="notice notice-info"><span>This is still in your Inbox.</span> <button type="button" class="link" data-unfile>Mark as filed</button></div>` : ''}
      ${S.id ? `<p class="muted sm" data-times>Created ${fmtDate(getItem(S.id)?.createdAt)} · Updated ${relTime(getItem(S.id)?.updatedAt)}${archived ? ' · Archived' : ''}</p>` : ''}`;
  }

  /* ---------- render ---------- */
  function render() {
    return `
    <div class="item-page">
      <div class="item-bar">
        <button class="btn btn-ghost sm" data-back>${icon('back')}<span>Back</span></button>
        <span class="save-ind muted sm" data-ind></span>
        <div class="item-actions">
          <button class="icon-btn fav ${S.favourite ? 'on' : ''}" data-fav aria-label="Favourite" aria-pressed="${S.favourite}" title="Favourite">${icon('star')}</button>
          <button class="btn btn-ghost sm" data-export>${icon('download')}<span>Export</span></button>
          <button class="icon-btn" data-archive aria-label="${archived ? 'Restore from archive' : 'Archive'}" title="${archived ? 'Restore' : 'Archive'}">${icon(archived ? 'restore' : 'archive')}</button>
          <button class="icon-btn" data-delete aria-label="Delete" title="Delete" ${S.id ? '' : 'hidden'}>${icon('trash')}</button>
        </div>
      </div>
      <div class="item-grid">
        <div class="item-main">
          <textarea class="item-title" rows="1" placeholder="Title" maxlength="200" aria-label="Title">${esc(it?.title || '')}</textarea>
          <div class="rt-toolbar" data-toolbar role="toolbar" aria-label="Formatting">${toolbar}</div>
          <div class="rt rt-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Content" data-editor data-ph="Write freely… try “- ” for a list or “[] ” for a checklist"></div>
        </div>
        <aside class="item-side panel" data-side>${sideHtml()}</aside>
      </div>
    </div>`;
  }

  /* ---------- behaviour ---------- */
  function after(root) {
    const $ = (s) => root.querySelector(s);
    const editor = $('[data-editor]'), title = $('.item-title'), side = $('[data-side]'), ind = $('[data-ind]');
    editor.innerHTML = sanitizeHtml(it?.body) && !isEmptyHtml(it?.body) ? sanitizeHtml(it.body) : plainToHtml(it?.content || '');
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}

    const fit = () => { title.style.height = '0px'; title.style.height = title.scrollHeight + 'px'; };
    fit();

    /* --- saving --- */
    const setInd = (t) => { ind.textContent = t; };
    const fields = () => ({
      type: S.type, url: S.url ? normaliseUrl(S.url) : '', tags: S.tags, collectionId: S.collectionId, favourite: S.favourite,
      status: S.status, dueDate: S.dueDate, stage: S.stage, kind: S.kind, progress: S.progress,
      tasks: S.tasks.filter((t) => t.text.trim()),
    });
    function persist() {
      clearTimeout(timer); timer = null;
      if (dead || !editor.isConnected) return;
      const html = sanitizeHtml(editor.innerHTML);
      const body = isEmptyHtml(html) ? '' : html;
      const content = htmlToText(body);
      const patch = { ...fields(), title: title.value.trim(), body, content };
      if (!S.id) {
        if (!patch.title && !content && !patch.url && !patch.tasks.length) return; // nothing worth saving yet
        const created = addItem(patch);
        S.id = created.id;
        history.replaceState(null, '', '#/item/' + encodeURIComponent(created.id));
        root.querySelector('[data-delete]').hidden = false;
        side.innerHTML = sideHtml();
      } else {
        updateItem(S.id, patch);
        const t = side.querySelector('[data-times]');
        if (t) t.innerHTML = `Created ${fmtDate(getItem(S.id)?.createdAt)} · Updated just now${archived ? ' · Archived' : ''}`;
      }
      setInd('Saved');
    }
    const schedule = () => { setInd('Saving…'); clearTimeout(timer); timer = setTimeout(persist, 350); };
    current = { flush: () => { if (timer) persist(); } };

    /* --- title --- */
    title.addEventListener('input', () => { fit(); schedule(); });
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); editor.focus(); } });

    /* --- rich text --- */
    const sel = () => window.getSelection();
    const inEditor = () => { const s = sel(); return s.rangeCount && editor.contains(s.anchorNode); };
    const closestIn = (node, re) => { let n = node?.nodeType === 3 ? node.parentNode : node; while (n && n !== editor) { if (re.test(n.tagName)) return n; n = n.parentNode; } return null; };
    const currentList = () => (inEditor() ? closestIn(sel().anchorNode, /^(UL|OL)$/) : null);
    const exec = (c, v) => { editor.focus(); document.execCommand(c, false, v); schedule(); updateToolbar(); };

    function toggleBlock(tag) {
      editor.focus();
      const cur = (document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, '');
      exec('formatBlock', cur === tag ? 'p' : tag);
    }
    // Chrome merges a new list into a neighbouring one; keep bullet lists and checklists separate
    function splitOut(wantCl) {
      const cur = inEditor() && closestIn(sel().anchorNode, /^LI$/);
      const list = cur && cur.parentNode;
      if (!list || list.tagName !== 'UL') return;
      const isCl = list.classList.contains('cl');
      if (isCl === wantCl) return;
      if (list.children.length === 1) { list.classList.toggle('cl', wantCl); return; }
      const rest = []; for (let n = cur.nextElementSibling; n; n = n.nextElementSibling) rest.push(n);
      const mid = document.createElement('ul'); if (wantCl) mid.className = 'cl';
      if (cur.previousElementSibling) {
        list.after(mid); mid.appendChild(cur);
        if (rest.length) { const tail = document.createElement('ul'); if (isCl) tail.className = 'cl'; mid.after(tail); rest.forEach((n) => tail.appendChild(n)); }
      } else { list.before(mid); mid.appendChild(cur); }
      const r = document.createRange(); r.selectNodeContents(cur); r.collapse(true); const x = sel(); x.removeAllRanges(); x.addRange(r);
    }
    function checklist() {
      editor.focus();
      const list = currentList();
      if (list && list.tagName === 'UL' && list.classList.contains('cl')) return exec('insertUnorderedList'); // turn the list off
      if (list && list.tagName === 'UL') { list.classList.add('cl'); schedule(); return updateToolbar(); }
      exec('insertUnorderedList');
      const l = currentList();
      if (l && l.tagName === 'OL') exec('insertUnorderedList');
      if (currentList()) { splitOut(true); schedule(); updateToolbar(); }
    }
    function bullets() {
      editor.focus();
      const list = currentList();
      if (list && list.tagName === 'UL' && list.classList.contains('cl')) { list.classList.remove('cl'); schedule(); return updateToolbar(); }
      exec('insertUnorderedList');
      if (currentList()) { splitOut(false); schedule(); updateToolbar(); }
    }
    function linkDialog() {
      const s = sel();
      const saved = inEditor() ? s.getRangeAt(0).cloneRange() : null;
      const existing = saved && closestIn(saved.startContainer, /^A$/);
      const { el, close } = modal({
        title: 'Add link',
        body: `<form data-f><label class="field"><span>Web address</span><input name="u" type="url" inputmode="url" placeholder="https://" value="${esc(existing?.getAttribute('href') || '')}" required autofocus></label></form>`,
        footer: `${existing ? '<button class="btn btn-ghost danger" data-unlink style="margin-right:auto">Remove link</button>' : ''}<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-ok>Add link</button>`,
      });
      const restore = () => { editor.focus(); if (saved) { const x = sel(); x.removeAllRanges(); x.addRange(saved); } };
      const submit = (e) => {
        e?.preventDefault();
        const url = safeLink(el.querySelector('input').value);
        if (!url) return toast('Enter a web address starting with http(s)://', { type: 'error' });
        close(); restore();
        if (saved && saved.collapsed && !existing) document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>&nbsp;`);
        else document.execCommand('createLink', false, url);
        schedule();
      };
      el.querySelector('[data-f]').onsubmit = submit;
      el.querySelector('[data-ok]').onclick = submit;
      const un = el.querySelector('[data-unlink]');
      if (un) un.onclick = () => { close(); restore(); document.execCommand('unlink'); schedule(); };
    }
    const ACT = {
      undo: () => exec('undo'), redo: () => exec('redo'),
      bold: () => exec('bold'), italic: () => exec('italic'), underline: () => exec('underline'), strike: () => exec('strikeThrough'),
      h2: () => toggleBlock('h2'), h3: () => toggleBlock('h3'), quote: () => toggleBlock('blockquote'),
      ul: bullets, ol: () => exec('insertOrderedList'), cl: checklist,
      link: linkDialog, hr: () => exec('insertHorizontalRule'),
      clear: () => { exec('removeFormat'); exec('formatBlock', 'p'); },
    };
    const tb = $('[data-toolbar]');
    tb.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selection while tapping buttons
    tb.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act]?.(); });

    function updateToolbar() {
      if (!inEditor()) return;
      const on = (a, v) => tb.querySelector(`[data-act="${a}"]`)?.classList.toggle('on', !!v);
      const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
      on('bold', q('bold')); on('italic', q('italic')); on('underline', q('underline')); on('strike', q('strikeThrough'));
      const blk = (document.queryCommandValue('formatBlock') || '').toLowerCase();
      on('h2', blk === 'h2'); on('h3', blk === 'h3'); on('quote', blk === 'blockquote');
      const l = currentList();
      on('ul', l && l.tagName === 'UL' && !l.classList.contains('cl')); on('ol', l && l.tagName === 'OL'); on('cl', l && l.classList.contains('cl'));
    }
    const onSel = () => { if (editor.isConnected) updateToolbar(); else document.removeEventListener('selectionchange', onSel); };
    document.addEventListener('selectionchange', onSel);

    editor.addEventListener('input', schedule);
    editor.addEventListener('paste', (e) => {
      e.preventDefault();
      const html = e.clipboardData.getData('text/html');
      if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
      else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      schedule();
    });
    // Tick a checklist box (the box is drawn in the left padding of each item) / open links
    let focusedBefore = false;
    editor.addEventListener('pointerdown', () => { focusedBefore = document.activeElement === editor; });
    editor.addEventListener('click', (e) => {
      const li = e.target.closest('li');
      if (li && li.parentElement.classList.contains('cl') && e.clientX - li.getBoundingClientRect().left < 30) {
        e.preventDefault();
        li.getAttribute('data-c') === '1' ? li.removeAttribute('data-c') : li.setAttribute('data-c', '1');
        schedule(); return;
      }
      const a = e.target.closest('a');
      if (a && (e.ctrlKey || e.metaKey || !focusedBefore)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
    });
    // Markdown-style shortcuts: "- " bullet, "1. " numbered, "[] " checklist, "# " heading, "> " quote
    const SHORTCUTS = { '-': 'ul', '*': 'ul', '•': 'ul', '1.': 'ol', '[]': 'cl', '[ ]': 'cl', '#': 'h2', '##': 'h2', '###': 'h3', '>': 'quote' };
    editor.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === ' ') {
        const s = sel(); if (!s.rangeCount || !s.isCollapsed) return;
        const r = s.getRangeAt(0);
        const block = closestIn(r.startContainer, /^(P|DIV|H2|H3|BLOCKQUOTE)$/);
        if (!block || closestIn(block, /^LI$/)) return;
        const txt = block.textContent;
        const pre = document.createRange(); pre.selectNodeContents(block); pre.setEnd(r.startContainer, r.startOffset);
        const kind = SHORTCUTS[txt];
        if (!kind || pre.toString().length !== txt.length) return;
        e.preventDefault();
        block.innerHTML = '<br>';
        const nr = document.createRange(); nr.selectNodeContents(block); nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
        ACT[kind]();
      }
      if (e.key === 'Enter') setTimeout(() => { // a new checklist line should start unticked
        if (!inEditor()) return;
        const li = closestIn(sel().anchorNode, /^LI$/);
        if (li && li.getAttribute('data-c') === '1' && !li.textContent.trim()) li.removeAttribute('data-c');
      }, 0);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist(); toast('Saved', { type: 'success', ms: 1200 }); }
    });

    /* --- header buttons --- */
    $('[data-back]').onclick = () => { persist(); (window.__navCount || 0) > 0 ? history.back() : (location.hash = '#/' + TYPES[S.type].route); };
    $('[data-fav]').onclick = (e) => {
      S.favourite = !S.favourite;
      const b = e.currentTarget; b.classList.toggle('on', S.favourite); b.setAttribute('aria-pressed', S.favourite);
      persist();
    };
    $('[data-export]').onclick = () => {
      persist();
      const cur = S.id && getItem(S.id);
      if (!cur) return toast('Write something first, then export it.', { type: 'error' });
      const { el, close } = modal({
        title: 'Export',
        body: `<div class="export-list">
          <button class="export-opt" data-f="pdf"><b>PDF</b><span class="muted sm">Opens the print dialog — choose “Save as PDF”</span></button>
          <button class="export-opt" data-f="doc"><b>Word</b><span class="muted sm">Downloads a .doc file that opens in Word</span></button>
          <button class="export-opt" data-f="md"><b>Markdown</b><span class="muted sm">Downloads a .md file</span></button>
          <button class="export-opt" data-f="txt"><b>Plain text</b><span class="muted sm">Downloads a .txt file</span></button></div>`,
      });
      el.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-f]'); if (!b) return;
        close(); exportItem(getItem(S.id), b.dataset.f);
      });
    };
    $('[data-archive]').onclick = () => {
      if (!S.id) return toast('Nothing to archive yet.');
      persist(); const id = S.id; const to = !archived;
      setArchived(id, to);
      dead = true; clearTimeout(timer); timer = null;
      toast(to ? 'Moved to Archive' : 'Restored', to ? { action: 'Undo', onAction: () => setArchived(id, false) } : {});
      (window.__navCount || 0) > 0 ? history.back() : (location.hash = '#/' + TYPES[S.type].route);
    };
    $('[data-delete]').onclick = async () => {
      if (!S.id) return;
      persist();
      const cur = getItem(S.id); if (!cur) return;
      if (!(await confirmDialog({ title: 'Delete permanently?', message: `“${itemTitle(cur)}” will be deleted on all your devices.`, confirmText: 'Delete', danger: true }))) return;
      const copy = structuredClone(cur);
      dead = true; clearTimeout(timer); timer = null;
      deleteItem(cur.id);
      toast('Deleted', { action: 'Undo', onAction: () => restoreItem(copy), ms: 5000 });
      (window.__navCount || 0) > 0 ? history.back() : (location.hash = '#/' + TYPES[S.type].route);
    };

    /* --- details panel --- */
    const redrawSide = (focusSel) => { side.innerHTML = sideHtml(); if (focusSel) side.querySelector(focusSel)?.focus(); };
    side.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.type) { S.type = b.dataset.type; S.status = undefined; redrawSide(); persist(); }
      if (b.matches('[data-unfile]')) { updateItem(S.id, { inbox: false }); toast('Filed', { type: 'success', ms: 1400 }); redrawSide(); }
      if (b.matches('[data-tadd]')) addTask();
      if (b.matches('[data-tdel]')) { S.tasks = S.tasks.filter((t) => t.id !== b.closest('li').dataset.tid); redrawSide(); persist(); }
    });
    function addTask() {
      const inp = side.querySelector('[data-tnew]'); const v = inp.value.trim();
      if (!v) return inp.focus();
      S.tasks.push({ id: uid(), text: v, done: false }); redrawSide('[data-tnew]'); persist();
    }
    side.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-tnew]')) { e.preventDefault(); addTask(); }
      else if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault();
    });
    side.addEventListener('input', (e) => {
      const t = e.target, n = t.name;
      if (n === 'url') S.url = t.value;
      else if (n === 'tags') S.tags = parseTags(t.value);
      else if (n === 'progress') { S.progress = Number(t.value); side.querySelector('[data-pv]').textContent = t.value + '%'; }
      else if (t.matches('[data-ttext]')) { const k = S.tasks.find((x) => x.id === t.closest('li').dataset.tid); if (k) k.text = t.value; }
      else return;
      schedule();
    });
    side.addEventListener('change', async (e) => {
      const t = e.target, n = t.name;
      if (n === 'collectionId') {
        if (t.value === '__new') {
          const name = await promptDialog({ title: 'New collection', label: 'Name', placeholder: 'e.g. Work' });
          if (name) { const c = addCollection(name); S.collectionId = c.id; } else t.value = S.collectionId || '';
          redrawSide();
        } else S.collectionId = t.value || null;
      } else if (n === 'status') S.status = t.value;
      else if (n === 'dueDate') S.dueDate = t.value;
      else if (n === 'stage') S.stage = t.value;
      else if (n === 'kind') S.kind = t.value;
      else if (t.matches('[data-tdone]')) {
        const li = t.closest('li'); const k = S.tasks.find((x) => x.id === li.dataset.tid);
        if (k) k.done = t.checked; li.querySelector('[data-ttext]').classList.toggle('done', t.checked);
      } else if (!['url', 'tags', 'progress'].includes(n) && !t.matches('[data-ttext]')) return;
      persist();
    });

    if (!it) setTimeout(() => title.focus(), 40); // new item: start typing straight away
  }

  return { render, after };
}
