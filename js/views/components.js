// Shared rendering helpers + delegated item actions.
import {
  TYPES, PROJECT_STATUS, IDEA_STAGE, RESOURCE_KIND, RESOURCE_STATUS,
  getItem, getCollection, updateItem, deleteItem, restoreItem, toggleFavourite, setArchived, itemTitle, sortItems, getData, updateSettings,
} from '../store.js';
import { esc, excerpt, relTime, hostOf, safeHref, fmtDate } from '../utils.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { openEditor } from '../editor.js';

export const pill = (text, cls = '') => `<span class="pill ${cls}">${esc(text)}</span>`;

export function progressOf(it) {
  if (it.type === 'project') {
    const n = it.tasks?.length || 0;
    return n ? Math.round((it.tasks.filter((t) => t.done).length / n) * 100) : it.status === 'done' ? 100 : 0;
  }
  if (it.type === 'resource') return it.status === 'completed' ? 100 : it.progress || 0;
  return null;
}
const bar = (pct) => `<div class="bar" title="${pct}%"><div style="width:${pct}%"></div></div>`;

export function card(it, { showInboxActions = false } = {}) {
  const T = TYPES[it.type];
  const col = it.collectionId ? getCollection(it.collectionId) : null;
  const title = itemTitle(it);
  const body = it.title ? excerpt(it.content, 160) : excerpt(it.content.split('\n').slice(1).join(' '), 160);
  let meta = '';
  if (it.type === 'project') {
    const done = it.tasks.filter((t) => t.done).length;
    meta = `${pill(PROJECT_STATUS[it.status], 'st-' + it.status)}${it.tasks.length ? `<span class="muted sm">${done}/${it.tasks.length} tasks</span>` : ''}${it.dueDate ? `<span class="muted sm">Due ${fmtDate(it.dueDate)}</span>` : ''}`;
  } else if (it.type === 'idea') meta = pill(IDEA_STAGE[it.stage], 'st-' + it.stage);
  else if (it.type === 'resource') meta = `${pill(RESOURCE_KIND[it.kind])}${pill(RESOURCE_STATUS[it.status], 'st-' + it.status)}`;
  const pct = progressOf(it);
  const host = it.url ? hostOf(it.url) : '';

  return `
  <article class="card ${it.archived ? 'is-archived' : ''}" data-open="${it.id}" tabindex="0" aria-label="${esc(title)}">
    <div class="card-top">
      <span class="type-badge t-${it.type}" title="${T.label}">${icon(T.icon)}</span>
      <h3 class="card-title">${esc(title)}</h3>
      <button class="icon-btn fav ${it.favourite ? 'on' : ''}" data-fav="${it.id}" aria-label="${it.favourite ? 'Remove from favourites' : 'Add to favourites'}" aria-pressed="${it.favourite}">${icon('star')}</button>
    </div>
    ${body ? `<p class="card-body">${esc(body)}</p>` : ''}
    ${host ? `<a class="card-link" href="${esc(safeHref(it.url))}" target="_blank" rel="noopener noreferrer" data-stop>${icon('external')}<span>${esc(host)}</span></a>` : ''}
    ${meta ? `<div class="card-meta">${meta}</div>` : ''}
    ${pct !== null && (it.type === 'project' ? it.tasks.length || it.status === 'done' : it.status !== 'to-learn') ? bar(pct) : ''}
    <div class="card-foot">
      <div class="chips">
        ${col ? `<span class="chip chip-col" style="--c:${esc(col.colour)}" data-go="#/collections/${col.id}">${esc(col.name)}</span>` : ''}
        ${it.tags.slice(0, 4).map((t) => `<span class="chip" data-go="#/tags/${encodeURIComponent(t)}">#${esc(t)}</span>`).join('')}
        ${it.tags.length > 4 ? `<span class="chip muted">+${it.tags.length - 4}</span>` : ''}
      </div>
      <span class="muted sm nowrap">${relTime(it.updatedAt)}</span>
    </div>
    ${showInboxActions ? `
    <div class="inbox-actions" data-stop>
      <span class="muted sm">File as</span>
      ${Object.entries(TYPES).map(([k, v]) => `<button class="mini-btn ${it.type === k ? 'cur' : ''}" data-file="${it.id}" data-as="${k}">${icon(v.icon)}${v.label}</button>`).join('')}
      <button class="mini-btn" data-archive="${it.id}">${icon('archive')}Archive</button>
    </div>` : `
    <div class="card-actions" data-stop>
      ${it.archived
        ? `<button class="mini-btn" data-unarchive="${it.id}">${icon('restore')}Restore</button><button class="mini-btn danger" data-delete="${it.id}">${icon('trash')}Delete</button>`
        : `<button class="mini-btn" data-archive="${it.id}" aria-label="Archive">${icon('archive')}<span class="hide-sm">Archive</span></button>`}
    </div>`}
  </article>`;
}

export const emptyState = (ico, title, text, action = '') => `
  <div class="empty">
    <div class="empty-ico">${icon(ico)}</div>
    <h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>${action}
  </div>`;

export function grid(items, opts) {
  return `<div class="grid">${items.map((it) => card(it, opts)).join('')}</div>`;
}

export function pageHead(title, sub = '', actions = '', ico = '') {
  return `<div class="page-head">
    <div><h1>${ico ? icon(ico, 'h-ico') : ''}${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>
    <div class="page-actions">${actions}</div></div>`;
}

export function sortSelect() {
  const s = getData().settings.sort;
  return `<select class="select sm" data-sort aria-label="Sort">
    <option value="updated" ${s === 'updated' ? 'selected' : ''}>Recently updated</option>
    <option value="created" ${s === 'created' ? 'selected' : ''}>Recently created</option>
    <option value="title" ${s === 'title' ? 'selected' : ''}>Title A–Z</option></select>`;
}

export function filterChips(name, options, current) {
  return `<div class="filters" role="group">${Object.entries(options).map(([k, v]) =>
    `<button class="fchip ${current === k ? 'on' : ''}" data-filter="${name}" data-val="${k}">${esc(v)}</button>`).join('')}</div>`;
}

export const sorted = (list) => sortItems(list);

/* ---------- Delegated actions (bound once on #view and modal lists) ---------- */
export async function handleItemClick(e, rerender) {
  const t = e.target.closest('[data-fav],[data-archive],[data-unarchive],[data-delete],[data-file],[data-go],[data-open],[data-stop],[data-sort]');
  if (!t) return false;
  if (t.matches('[data-sort]')) return false;
  if (t.dataset.go) { e.preventDefault(); e.stopPropagation(); location.hash = t.dataset.go; return true; }
  if (t.dataset.fav) { toggleFavourite(t.dataset.fav); return true; }
  if (t.dataset.archive) {
    const id = t.dataset.archive; setArchived(id, true);
    toast('Moved to Archive', { action: 'Undo', onAction: () => setArchived(id, false) });
    return true;
  }
  if (t.dataset.unarchive) { setArchived(t.dataset.unarchive, false); toast('Restored'); return true; }
  if (t.dataset.delete) {
    const it = getItem(t.dataset.delete); if (!it) return true;
    if (await confirmDialog({ title: 'Delete permanently?', message: `“${itemTitle(it)}” will be deleted on all your devices.`, confirmText: 'Delete', danger: true })) {
      const copy = structuredClone(it); deleteItem(it.id);
      toast('Deleted', { action: 'Undo', onAction: () => restoreItem(copy), ms: 5000 });
    }
    return true;
  }
  if (t.dataset.file) {
    updateItem(t.dataset.file, { type: t.dataset.as, inbox: false });
    toast(`Filed as ${TYPES[t.dataset.as].label}`, { type: 'success' });
    return true;
  }
  if (t.dataset.open && !e.target.closest('[data-stop]')) { openEditor(t.dataset.open); return true; }
  return false;
}

export function bindViewEvents(root) {
  root.addEventListener('click', (e) => handleItemClick(e));
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.card[data-open]')) openEditor(e.target.dataset.open);
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-sort]')) updateSettings({ sort: e.target.value });
  });
}
