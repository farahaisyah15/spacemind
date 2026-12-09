// Type lists (Notes, Ideas, Projects, Bookmarks, Learning) + Inbox, Favourites, Archive.
import { TYPES, PROJECT_STATUS, IDEA_STAGE, RESOURCE_STATUS, getData, active, sortItems, setArchived, deleteItem } from '../store.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { grid, emptyState, pageHead, sortSelect, filterChips } from './components.js';
import { openEditor } from '../editor.js';
import { openCapture } from '../capture.js';

const filters = {}; // remembered per view while the app is open

const TYPE_FILTERS = {
  project: { key: 'status', options: { all: 'All', ...PROJECT_STATUS } },
  idea: { key: 'stage', options: { all: 'All', ...IDEA_STAGE } },
  resource: { key: 'status', options: { all: 'All', ...RESOURCE_STATUS } },
};
const EMPTY = {
  note: ['note', 'No notes yet', 'Notes are for anything worth remembering — meeting notes, thoughts, drafts.'],
  idea: ['idea', 'No ideas yet', 'Capture sparks before they fade. Develop them when the time is right.'],
  project: ['project', 'No projects yet', 'Break bigger goals into tasks and track progress.'],
  bookmark: ['bookmark', 'No bookmarks yet', 'Save links you want to come back to. Paste a URL into Quick Capture.'],
  resource: ['resource', 'No learning resources yet', 'Track courses, books, videos and articles you are learning from.'],
};

const newBtn = (type) => `<button class="btn btn-primary" data-new="${type}">${icon('plus')}<span>New ${TYPES[type].label.toLowerCase()}</span></button>`;

export function typeView(type) {
  return {
    render() {
      const T = TYPES[type];
      let items = active().filter((i) => i.type === type && !i.inbox);
      const total = items.length;
      const tf = TYPE_FILTERS[type];
      const cur = filters[type] || 'all';
      if (tf && cur !== 'all') items = items.filter((i) => i[tf.key] === cur);
      items = sortItems(items);
      if (type === 'project') items.sort((a, b) => (a.status === 'done') - (b.status === 'done'));
      return `${pageHead(T.plural, `${total} ${total === 1 ? T.label.toLowerCase() : T.plural.replace('All ', '').toLowerCase()}`, newBtn(type), T.icon)}
        <div class="toolbar">${tf ? filterChips(type, tf.options, cur) : '<div></div>'}${sortSelect()}</div>
        ${items.length ? grid(items) : total ? emptyState('search', 'Nothing matches this filter', 'Try another filter.') : emptyState(...EMPTY[type], newBtn(type))}`;
    },
    after: bindCommon,
  };
}

export const inboxView = {
  render() {
    const items = sortItems(active().filter((i) => i.inbox), 'created');
    return `${pageHead('Inbox', items.length ? `${items.length} to organise — file each item as a note, idea, project, bookmark or resource.` : 'Everything is organised.',
      `<button class="btn btn-primary" data-capture>${icon('plus')}<span>Capture</span></button>`, 'inbox')}
      ${items.length ? grid(items, { showInboxActions: true }) : emptyState('check', 'Inbox zero', 'New Quick Captures land here so you can organise them later.')}`;
  },
  after: bindCommon,
};

export const favouritesView = {
  render() {
    const items = sortItems(active().filter((i) => i.favourite));
    return `${pageHead('Favourites', `${items.length} starred`, '', 'star')}
      <div class="toolbar"><div></div>${sortSelect()}</div>
      ${items.length ? grid(items) : emptyState('star', 'No favourites yet', 'Tap the star on any item to keep it close at hand.')}`;
  },
  after: bindCommon,
};

export const archiveView = {
  render() {
    const items = sortItems(getData().items.filter((i) => i.archived));
    return `${pageHead('Archive', `${items.length} archived — hidden from everywhere else, still searchable.`,
      items.length ? `<button class="btn btn-ghost danger" data-empty-archive>${icon('trash')}<span>Empty archive</span></button>` : '', 'archive')}
      ${items.length ? grid(items) : emptyState('archive', 'Archive is empty', 'Archive items you are done with to keep your space calm.')}`;
  },
  after(root) {
    bindCommon(root);
    root.querySelector('[data-empty-archive]')?.addEventListener('click', async () => {
      const items = getData().items.filter((i) => i.archived);
      if (await confirmDialog({ title: 'Empty archive?', message: `Permanently delete ${items.length} archived item(s) on all devices? Consider a JSON backup first (Settings).`, confirmText: 'Delete all', danger: true })) {
        items.forEach((i) => deleteItem(i.id));
        toast('Archive emptied');
      }
    });
  },
};

export function bindCommon(root) {
  root.querySelectorAll('[data-new]').forEach((b) => (b.onclick = () => openEditor(null, { type: b.dataset.new })));
  root.querySelectorAll('[data-capture]').forEach((b) => (b.onclick = () => openCapture()));
  root.querySelectorAll('[data-filter]').forEach((b) => (b.onclick = () => {
    filters[b.dataset.filter] = b.dataset.val;
    window.dispatchEvent(new Event('spacemind:rerender'));
  }));
}

export { setArchived };
