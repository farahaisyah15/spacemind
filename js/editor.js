// Item editor (create + edit) for every item type.
import {
  TYPES, PROJECT_STATUS, IDEA_STAGE, RESOURCE_KIND, RESOURCE_STATUS,
  getItem, addItem, updateItem, deleteItem, restoreItem, setArchived, getData, itemTitle, addCollection,
} from './store.js';
import { esc, parseTags, uid, normaliseUrl, relTime, fmtDate } from './utils.js';
import { modal, icon, toast, confirmDialog, promptDialog } from './ui.js';

const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');

/** openEditor(id) edits an item; openEditor(null, defaults) creates one. */
export function openEditor(id, defaults = {}) {
  const existing = id ? getItem(id) : null;
  if (id && !existing) return toast('That item no longer exists.', { type: 'error' });
  const draft = existing ? structuredClone(existing) : {
    type: 'note', title: '', content: '', url: '', tags: [], collectionId: null, favourite: false,
    status: undefined, tasks: [], stage: 'spark', kind: 'article', progress: 0, dueDate: '', ...defaults,
  };
  draft.tasks = draft.tasks || [];
  let dirty = false;

  const typeFields = () => {
    const d = draft;
    if (d.type === 'project') {
      const st = PROJECT_STATUS[d.status] ? d.status : 'planning';
      return `
      <div class="row2">
        <label class="field"><span>Status</span><select name="status" class="select">${opts(PROJECT_STATUS, st)}</select></label>
        <label class="field"><span>Due date</span><input type="date" name="dueDate" value="${esc(d.dueDate || '')}"></label>
      </div>
      <div class="field"><span>Tasks</span>
        <ul class="tasks" data-tasks>${d.tasks.map((t) => `
          <li data-tid="${t.id}"><label class="check"><input type="checkbox" ${t.done ? 'checked' : ''} data-tdone><span></span></label>
          <input class="task-text ${t.done ? 'done' : ''}" value="${esc(t.text)}" data-ttext aria-label="Task">
          <button type="button" class="icon-btn sm" data-tdel aria-label="Remove task">${icon('close')}</button></li>`).join('')}
        </ul>
        <div class="task-add"><input placeholder="Add a task and press Enter" data-tnew><button type="button" class="btn btn-ghost sm" data-tadd>${icon('plus')}Add</button></div>
      </div>`;
    }
    if (d.type === 'idea') return `<label class="field"><span>Stage</span><select name="stage" class="select">${opts(IDEA_STAGE, d.stage || 'spark')}</select></label>`;
    if (d.type === 'resource') {
      const st = RESOURCE_STATUS[d.status] ? d.status : 'to-learn';
      return `
      <div class="row2">
        <label class="field"><span>Format</span><select name="kind" class="select">${opts(RESOURCE_KIND, d.kind || 'article')}</select></label>
        <label class="field"><span>Status</span><select name="status" class="select">${opts(RESOURCE_STATUS, st)}</select></label>
      </div>
      <label class="field"><span>Progress <b data-pv>${d.progress || 0}%</b></span><input type="range" name="progress" min="0" max="100" step="5" value="${d.progress || 0}"></label>`;
    }
    return '';
  };

  const body = () => {
    const d = draft;
    const cols = getData().collections;
    const needsUrl = d.type === 'bookmark' || d.type === 'resource';
    return `
    <form class="editor" data-form>
      <div class="type-switch" role="radiogroup" aria-label="Type">
        ${Object.entries(TYPES).map(([k, v]) => `<button type="button" class="tchip t-${k} ${d.type === k ? 'on' : ''}" data-type="${k}" role="radio" aria-checked="${d.type === k}">${icon(v.icon)}<span>${v.label}</span></button>`).join('')}
      </div>
      <label class="field"><span>Title</span><input name="title" value="${esc(d.title)}" placeholder="${d.type === 'bookmark' ? 'Page title' : 'Give it a title'}" maxlength="200"></label>
      ${needsUrl || d.url ? `<label class="field"><span>Link${needsUrl ? '' : ' (optional)'}</span><input name="url" type="url" inputmode="url" value="${esc(d.url)}" placeholder="https://"></label>` : ''}
      <label class="field"><span>${d.type === 'bookmark' ? 'Description' : d.type === 'project' ? 'Overview' : 'Content'}</span>
        <textarea name="content" rows="${d.type === 'note' ? 9 : 5}" placeholder="Write freely…">${esc(d.content)}</textarea></label>
      ${typeFields()}
      <div class="row2">
        <label class="field"><span>Collection</span>
          <select name="collectionId" class="select">
            <option value="">None</option>
            ${cols.map((c) => `<option value="${c.id}" ${c.id === d.collectionId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            <option value="__new">+ New collection…</option>
          </select></label>
        <label class="field"><span>Tags</span><input name="tags" value="${esc(d.tags.join(', '))}" placeholder="e.g. work, reading" autocapitalize="off"></label>
      </div>
      <div class="editor-flags">
        <label class="toggle"><input type="checkbox" name="favourite" ${d.favourite ? 'checked' : ''}><span></span>Favourite</label>
        ${existing?.inbox ? `<label class="toggle"><input type="checkbox" name="keepInbox"><span></span>Keep in Inbox</label>` : ''}
      </div>
      ${existing ? `<p class="muted sm">Created ${fmtDate(existing.createdAt)} · Updated ${relTime(existing.updatedAt)}${existing.archived ? ' · Archived' : ''}</p>` : ''}
    </form>`;
  };

  const footer = existing
    ? `<div class="foot-left">
         <button class="btn btn-ghost danger" data-del>${icon('trash')}<span class="hide-sm">Delete</span></button>
         <button class="btn btn-ghost" data-arch>${icon(existing.archived ? 'restore' : 'archive')}<span class="hide-sm">${existing.archived ? 'Restore' : 'Archive'}</span></button>
       </div>
       <button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" data-save>Save</button>`
    : `<button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" data-save>Create ${TYPES[draft.type].label.toLowerCase()}</button>`;

  let el, close;
  // Capture current form values into the draft before a re-render
  const read = () => {
    const f = el.querySelector('[data-form]');
    if (!f) return;
    const v = (n) => f.elements[n]?.value;
    draft.title = v('title') ?? draft.title;
    draft.content = v('content') ?? draft.content;
    if (f.elements.url) draft.url = v('url');
    draft.tags = parseTags(v('tags'));
    const c = v('collectionId'); draft.collectionId = c && c !== '__new' ? c : null;
    draft.favourite = f.elements.favourite.checked;
    if (f.elements.status) draft.status = v('status');
    if (f.elements.dueDate) draft.dueDate = v('dueDate');
    if (f.elements.stage) draft.stage = v('stage');
    if (f.elements.kind) draft.kind = v('kind');
    if (f.elements.progress) draft.progress = Number(v('progress'));
    if (f.elements.keepInbox) draft.keepInbox = f.elements.keepInbox.checked;
    el.querySelectorAll('[data-tid]').forEach((li) => {
      const t = draft.tasks.find((x) => x.id === li.dataset.tid);
      if (t) { t.text = li.querySelector('[data-ttext]').value; t.done = li.querySelector('[data-tdone]').checked; }
    });
    const pending = el.querySelector('[data-tnew]')?.value.trim();
    if (pending) { draft.tasks.push({ id: uid(), text: pending, done: false }); el.querySelector('[data-tnew]').value = ''; }
  };
  const redraw = () => {
    read();
    el.querySelector('.modal-body').innerHTML = body();
    const saveBtn = el.querySelector('[data-save]');
    if (!existing) saveBtn.textContent = `Create ${TYPES[draft.type].label.toLowerCase()}`;
  };

  const save = () => {
    read();
    if (draft.url) draft.url = normaliseUrl(draft.url);
    draft.tasks = draft.tasks.filter((t) => t.text.trim());
    if (!draft.title.trim() && !draft.content.trim() && !draft.url) {
      toast('Add a title, some content or a link first.', { type: 'error' }); return;
    }
    const { keepInbox, ...fields } = draft;
    if (existing) {
      updateItem(existing.id, { ...fields, inbox: existing.inbox ? !!keepInbox : false });
      toast('Saved', { type: 'success', ms: 1600 });
    } else {
      addItem(fields);
      toast(`${TYPES[draft.type].label} created`, { type: 'success', ms: 1800 });
    }
    dirty = false;
    close();
  };

  let requestClose;
  ({ el, close, requestClose } = modal({
    title: existing ? `Edit ${TYPES[existing.type].label.toLowerCase()}` : 'New item',
    body: body(), footer, wide: true,
    // warn before losing unsaved edits (Esc, backdrop, close button, Cancel)
    beforeClose: async () => !dirty || confirmDialog({ title: 'Discard changes?', message: 'Your edits to this item have not been saved.', confirmText: 'Discard', danger: true }),
  }));
  el.querySelector('[data-cancel]').onclick = () => requestClose();
  el.querySelector('[data-save]').onclick = save;

  el.addEventListener('input', () => { dirty = true; const pv = el.querySelector('[data-pv]'); if (pv) pv.textContent = el.querySelector('[name=progress]').value + '%'; });
  el.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Enter' && e.target.matches('[data-tnew]')) { e.preventDefault(); dirty = true; redraw(); el.querySelector('[data-tnew]')?.focus(); }
    if (e.key === 'Enter' && e.target.matches('input:not([data-tnew]):not([type=checkbox])')) e.preventDefault();
  });
  el.addEventListener('change', async (e) => {
    dirty = true;
    if (e.target.matches('[data-tdone]')) e.target.closest('li').querySelector('[data-ttext]').classList.toggle('done', e.target.checked);
    if (e.target.name === 'collectionId' && e.target.value === '__new') {
      const sel = e.target;
      const name = await promptDialog({ title: 'New collection', label: 'Name', placeholder: 'e.g. Work' });
      if (name) {
        const c = addCollection(name);
        sel.add(new Option(c.name, c.id), sel.options[sel.options.length - 1]);
        sel.value = c.id;
      } else sel.value = draft.collectionId || '';
    }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.type) { dirty = true; read(); draft.type = b.dataset.type; redraw(); }
    if (b.matches('[data-tadd]')) { dirty = true; redraw(); el.querySelector('[data-tnew]')?.focus(); }
    if (b.matches('[data-tdel]')) { dirty = true; read(); draft.tasks = draft.tasks.filter((t) => t.id !== b.closest('li').dataset.tid); redraw(); }
    if (b.matches('[data-arch]')) { setArchived(existing.id, !existing.archived); toast(existing.archived ? 'Restored' : 'Moved to Archive'); dirty = false; close(); }
    if (b.matches('[data-del]')) {
      confirmDialog({ title: 'Delete permanently?', message: `“${itemTitle(existing)}” will be deleted on all your devices.`, confirmText: 'Delete', danger: true }).then((ok) => {
        if (!ok) return;
        const copy = structuredClone(getItem(existing.id) || existing);
        deleteItem(existing.id); dirty = false; close();
        toast('Deleted', { action: 'Undo', onAction: () => restoreItem(copy), ms: 5000 });
      });
    }
  });
}
