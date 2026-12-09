// Collections and Tags.
import {
  getData, active, sortItems, getCollection, addCollection, updateCollection, deleteCollection,
  allTags, renameTag, deleteTag, COLLECTION_COLOURS,
} from '../store.js';
import { esc } from '../utils.js';
import { icon, toast, confirmDialog, modal } from '../ui.js';
import { grid, emptyState, pageHead, sortSelect } from './components.js';
import { bindCommon } from './lists.js';
import { openEditor } from '../editor.js';

function collectionDialog(existing) {
  let colour = existing?.colour || COLLECTION_COLOURS[getData().collections.length % COLLECTION_COLOURS.length];
  const { el, close } = modal({
    title: existing ? 'Edit collection' : 'New collection',
    body: `<form data-f>
      <label class="field"><span>Name</span><input name="name" value="${esc(existing?.name || '')}" required maxlength="80" placeholder="e.g. Work, Home, Thesis" autofocus></label>
      <div class="field"><span>Colour</span><div class="swatches">${COLLECTION_COLOURS.map((c) =>
        `<button type="button" class="swatch ${c === colour ? 'on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div></div></form>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-ok>${existing ? 'Save' : 'Create'}</button>`,
  });
  el.querySelector('.swatches').onclick = (e) => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    colour = b.dataset.c;
    el.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s === b));
  };
  const submit = (e) => {
    e?.preventDefault();
    const name = el.querySelector('[name=name]').value.trim();
    if (!name) return el.querySelector('[name=name]').focus();
    if (existing) updateCollection(existing.id, { name, colour });
    else addCollection(name, colour);
    toast(existing ? 'Collection updated' : 'Collection created', { type: 'success', ms: 1600 });
    close();
  };
  el.querySelector('[data-f]').onsubmit = submit;
  el.querySelector('[data-ok]').onclick = submit;
}

export const collectionsView = {
  render() {
    const cols = [...getData().collections].sort((a, b) => a.name.localeCompare(b.name));
    const items = active();
    const tags = allTags();
    return `${pageHead('Collections & Tags', 'Group related items into collections, and cross-link them with tags.',
      `<button class="btn btn-primary" data-new-col>${icon('plus')}<span>New collection</span></button>`, 'collection')}
      <h2 class="sub-h">Collections</h2>
      ${cols.length ? `<div class="col-grid">${cols.map((c) => {
        const n = items.filter((i) => i.collectionId === c.id).length;
        return `<a class="col-card" href="#/collections/${c.id}" style="--c:${esc(c.colour)}">
          <span class="col-dot"></span><span class="col-name">${esc(c.name)}</span><span class="muted sm">${n} item${n === 1 ? '' : 's'}</span></a>`;
      }).join('')}</div>` : emptyState('collection', 'No collections yet', 'Collections are folders for related items — like “Work”, “Home” or “Thesis”.')}
      <h2 class="sub-h">Tags</h2>
      ${tags.length ? `<div class="tag-cloud">${tags.map(([t, n]) =>
        `<a class="tag-chip" href="#/tags/${encodeURIComponent(t)}">#${esc(t)} <span>${n}</span></a>`).join('')}</div>`
        : `<p class="muted">No tags yet. Add tags in any item, or type <b>#tag</b> in Quick Capture.</p>`}`;
  },
  after(root) {
    root.querySelector('[data-new-col]').onclick = () => collectionDialog();
  },
};

export function collectionDetail(id) {
  return {
    render() {
      const c = getCollection(id);
      if (!c) return emptyState('collection', 'Collection not found', 'It may have been deleted.', '<a class="btn btn-ghost" href="#/collections">Back to collections</a>');
      const items = sortItems(active().filter((i) => i.collectionId === id));
      return `<a href="#/collections" class="back link sm">← Collections</a>
        ${pageHead(c.name, `${items.length} item${items.length === 1 ? '' : 's'}`,
          `<button class="btn btn-ghost" data-edit-col>${icon('edit')}<span class="hide-sm">Edit</span></button>
           <button class="btn btn-ghost danger" data-del-col>${icon('trash')}<span class="hide-sm">Delete</span></button>
           <button class="btn btn-primary" data-add>${icon('plus')}<span>Add item</span></button>`)}
        <div class="col-strip" style="--c:${esc(c.colour)}"></div>
        <div class="toolbar"><div></div>${sortSelect()}</div>
        ${items.length ? grid(items) : emptyState('collection', 'This collection is empty', 'Add items here, or choose this collection when editing any item.')}`;
    },
    after(root) {
      bindCommon(root);
      const c = getCollection(id); if (!c) return;
      root.querySelector('[data-edit-col]').onclick = () => collectionDialog(c);
      root.querySelector('[data-add]').onclick = () => openEditor(null, { type: 'note', collectionId: id });
      root.querySelector('[data-del-col]').onclick = async () => {
        if (await confirmDialog({ title: `Delete “${c.name}”?`, message: 'The collection is removed. Its items are kept — they just won’t belong to a collection.', confirmText: 'Delete collection', danger: true })) {
          deleteCollection(id); location.hash = '#/collections'; toast('Collection deleted');
        }
      };
    },
  };
}

export function tagDetail(tag) {
  return {
    render() {
      const items = sortItems(getData().items.filter((i) => i.tags.includes(tag) && !i.archived));
      return `<a href="#/collections" class="back link sm">← Collections & Tags</a>
        ${pageHead('#' + tag, `${items.length} item${items.length === 1 ? '' : 's'}`,
          `<button class="btn btn-ghost" data-rename>${icon('edit')}<span class="hide-sm">Rename</span></button>
           <button class="btn btn-ghost danger" data-del-tag>${icon('trash')}<span class="hide-sm">Remove tag</span></button>`, 'tag')}
        <div class="toolbar"><div></div>${sortSelect()}</div>
        ${items.length ? grid(items) : emptyState('tag', 'No items with this tag', 'Archived items are not shown here.')}`;
    },
    after(root) {
      bindCommon(root);
      root.querySelector('[data-rename]').onclick = async () => {
        const { promptDialog } = await import('../ui.js');
        const to = await promptDialog({ title: 'Rename tag', label: 'New name', value: tag, confirmText: 'Rename' });
        if (to) { renameTag(tag, to); location.hash = '#/tags/' + encodeURIComponent(to.toLowerCase().trim().replace(/\s+/g, '-')); toast('Tag renamed'); }
      };
      root.querySelector('[data-del-tag]').onclick = async () => {
        if (await confirmDialog({ title: `Remove #${tag}?`, message: 'The tag is removed from every item. The items themselves are kept.', confirmText: 'Remove tag', danger: true })) {
          deleteTag(tag); location.hash = '#/collections'; toast('Tag removed');
        }
      };
    },
  };
}
