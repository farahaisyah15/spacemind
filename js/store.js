// In-memory application state + all data mutations.
// The sync module listens for changes and pushes them to Supabase.
import { uid, now } from './utils.js';
import { sanitizeHtml } from './richtext.js';

export const TYPES = {
  note:     { label: 'Note',     plural: 'All Notes',          icon: 'note',     route: 'notes' },
  idea:     { label: 'Idea',     plural: 'Ideas',              icon: 'idea',     route: 'ideas' },
  project:  { label: 'Project',  plural: 'Projects',           icon: 'project',  route: 'projects' },
  bookmark: { label: 'Bookmark', plural: 'Bookmarks',          icon: 'bookmark', route: 'bookmarks' },
  resource: { label: 'Resource', plural: 'Learning Resources', icon: 'resource', route: 'learning' },
};
export const PROJECT_STATUS = { planning: 'Planning', active: 'Active', 'on-hold': 'On hold', done: 'Done' };
export const IDEA_STAGE = { spark: 'Spark', exploring: 'Exploring', ready: 'Ready', parked: 'Parked' };
export const RESOURCE_KIND = { article: 'Article', video: 'Video', course: 'Course', book: 'Book', podcast: 'Podcast', other: 'Other' };
export const RESOURCE_STATUS = { 'to-learn': 'To learn', 'in-progress': 'In progress', completed: 'Completed' };
export const COLLECTION_COLOURS = ['#7566B5', '#B9A9E8', '#5B8DEF', '#3BA58B', '#E0A03A', '#E06C75', '#9B6BD3', '#6B7A8F'];

export const defaultSettings = () => ({
  defaultCaptureType: 'inbox',
  startView: 'dashboard',
  sort: 'updated',
  theme: 'auto',
  accent: 'purple',
  updatedAt: '1970-01-01T00:00:00.000Z',
});
export const defaultData = () => ({
  version: 1,
  items: [],
  collections: [],
  deleted: {},
  settings: defaultSettings(),
  updatedAt: null,
});

/* ---------- Normalisation (cloud load + JSON import) ---------- */
const str = (v, d = '') => (typeof v === 'string' ? v : v == null ? d : String(v));
const iso = (v, d) => (v && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : d);

function normItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const t = now();
  const type = TYPES[raw.type] ? raw.type : 'note';
  const it = {
    id: str(raw.id) || uid(),
    type,
    title: str(raw.title),
    content: str(raw.content),
    body: sanitizeHtml(str(raw.body)), // rich-text version of content ('' for older plain-text items)
    url: str(raw.url),
    tags: Array.isArray(raw.tags) ? [...new Set(raw.tags.map((x) => str(x).toLowerCase().trim()).filter(Boolean))] : [],
    collectionId: raw.collectionId ? str(raw.collectionId) : null,
    favourite: !!raw.favourite,
    archived: !!raw.archived,
    inbox: !!raw.inbox,
    createdAt: iso(raw.createdAt, t),
    updatedAt: iso(raw.updatedAt, iso(raw.createdAt, t)),
  };
  if (type === 'project') {
    it.status = PROJECT_STATUS[raw.status] ? raw.status : 'planning';
    it.dueDate = str(raw.dueDate);
    it.tasks = Array.isArray(raw.tasks)
      ? raw.tasks.filter(Boolean).map((k) => ({ id: str(k.id) || uid(), text: str(k.text), done: !!k.done }))
      : [];
  }
  if (type === 'idea') it.stage = IDEA_STAGE[raw.stage] ? raw.stage : 'spark';
  if (type === 'resource') {
    it.kind = RESOURCE_KIND[raw.kind] ? raw.kind : 'article';
    it.status = RESOURCE_STATUS[raw.status] ? raw.status : 'to-learn';
    it.progress = Math.max(0, Math.min(100, Number(raw.progress) || 0));
  }
  return it;
}

export function normalise(raw) {
  const d = defaultData();
  if (!raw || typeof raw !== 'object') return d;
  d.items = (Array.isArray(raw.items) ? raw.items : []).map(normItem).filter(Boolean);
  d.collections = (Array.isArray(raw.collections) ? raw.collections : [])
    .filter((c) => c && c.name)
    .map((c) => ({
      id: str(c.id) || uid(),
      name: str(c.name).slice(0, 80),
      colour: str(c.colour || c.color, COLLECTION_COLOURS[0]),
      createdAt: iso(c.createdAt, now()),
      updatedAt: iso(c.updatedAt, iso(c.createdAt, now())),
    }));
  if (raw.deleted && typeof raw.deleted === 'object') {
    for (const [k, v] of Object.entries(raw.deleted)) if (iso(v)) d.deleted[k] = iso(v);
  }
  d.settings = { ...defaultSettings(), ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) };
  d.updatedAt = iso(raw.updatedAt, null);
  // Preserve any fields this version doesn't know about (e.g. data from an earlier
  // SpaceMind version) so they are never dropped when saving back to the cloud.
  for (const [k, v] of Object.entries(raw)) if (!(k in d)) d[k] = v;
  return d;
}

export const isEmptyData = (d) => !d || ((d.items?.length || 0) === 0 && (d.collections?.length || 0) === 0);

/* ---------- Merge (multi-device safety) ---------- */
// Record-level last-write-wins with tombstones, so edits from two devices never wipe each other.
export function mergeData(a, b) {
  const deleted = { ...a.deleted };
  for (const [k, v] of Object.entries(b.deleted || {})) if (!deleted[k] || v > deleted[k]) deleted[k] = v;
  const pick = (la, lb) => {
    const m = new Map();
    for (const x of [...la, ...lb]) {
      const cur = m.get(x.id);
      if (!cur || x.updatedAt > cur.updatedAt) m.set(x.id, x);
    }
    return [...m.values()].filter((x) => !(deleted[x.id] && deleted[x.id] >= x.updatedAt));
  };
  // prune tombstones older than 90 days
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString();
  for (const k of Object.keys(deleted)) if (deleted[k] < cutoff) delete deleted[k];
  return {
    ...b, ...a, // keep unknown legacy fields from both sides
    version: 1,
    items: pick(a.items, b.items),
    collections: pick(a.collections, b.collections),
    deleted,
    settings: (b.settings?.updatedAt || '') > (a.settings?.updatedAt || '') ? b.settings : a.settings,
    updatedAt: (a.updatedAt || '') > (b.updatedAt || '') ? a.updatedAt : b.updatedAt,
  };
}

/* ---------- Store ---------- */
let data = defaultData();
const listeners = new Set();

export const getData = () => data;
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

/** Replace state without marking it dirty (cloud load / remote refresh). */
export function setData(d) {
  data = d;
  listeners.forEach((fn) => fn({ source: 'remote' }));
}
function commit() {
  data.updatedAt = now();
  listeners.forEach((fn) => fn({ source: 'local' }));
}

export const getItem = (id) => data.items.find((i) => i.id === id);
export const getCollection = (id) => data.collections.find((c) => c.id === id);

export function addItem(partial) {
  const t = now();
  const it = normItem({ ...partial, id: uid(), createdAt: t, updatedAt: t });
  data.items.unshift(it);
  commit();
  return it;
}
export function updateItem(id, patch) {
  const i = data.items.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const merged = normItem({ ...data.items[i], ...patch, id, updatedAt: now() });
  data.items[i] = merged;
  commit();
  return merged;
}
export function deleteItem(id) {
  const before = data.items.length;
  data.items = data.items.filter((x) => x.id !== id);
  if (data.items.length !== before) { data.deleted[id] = now(); commit(); }
}
/** Restore a previously deleted item (undo). */
export function restoreItem(item) {
  delete data.deleted[item.id];
  data.items.unshift({ ...item, updatedAt: now() });
  commit();
}
export const toggleFavourite = (id) => { const it = getItem(id); if (it) updateItem(id, { favourite: !it.favourite }); };
export const setArchived = (id, archived) => updateItem(id, { archived, inbox: archived ? false : getItem(id)?.inbox });

/* Collections */
export function addCollection(name, colour = COLLECTION_COLOURS[data.collections.length % COLLECTION_COLOURS.length]) {
  const t = now();
  const c = { id: uid(), name: name.trim().slice(0, 80), colour, createdAt: t, updatedAt: t };
  data.collections.push(c);
  commit();
  return c;
}
export function updateCollection(id, patch) {
  const c = getCollection(id);
  if (!c) return;
  Object.assign(c, patch, { updatedAt: now() });
  commit();
}
export function deleteCollection(id) {
  const t = now();
  data.collections = data.collections.filter((c) => c.id !== id);
  data.deleted[id] = t;
  data.items.forEach((it) => { if (it.collectionId === id) { it.collectionId = null; it.updatedAt = t; } });
  commit();
}

/* Tags (derived from items) */
export function allTags() {
  const m = new Map();
  data.items.forEach((it) => !it.archived && it.tags.forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  data.items.forEach((it) => it.archived && it.tags.forEach((t) => m.has(t) || m.set(t, 0)));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export function renameTag(from, to) {
  to = to.toLowerCase().trim().replace(/\s+/g, '-');
  if (!to || to === from) return;
  const t = now();
  data.items.forEach((it) => {
    if (it.tags.includes(from)) { it.tags = [...new Set(it.tags.map((x) => (x === from ? to : x)))]; it.updatedAt = t; }
  });
  commit();
}
export function deleteTag(tag) {
  const t = now();
  data.items.forEach((it) => { if (it.tags.includes(tag)) { it.tags = it.tags.filter((x) => x !== tag); it.updatedAt = t; } });
  commit();
}

/* Settings */
export function updateSettings(patch) {
  data.settings = { ...data.settings, ...patch, updatedAt: now() };
  commit();
}

/* Import */
export function importData(raw, mode) {
  const incoming = normalise(raw);
  if (mode === 'replace') {
    const t = now();
    // tombstone everything that is going away so other devices drop it too
    data.items.forEach((x) => { if (!incoming.items.some((y) => y.id === x.id)) incoming.deleted[x.id] = t; });
    data.collections.forEach((x) => { if (!incoming.collections.some((y) => y.id === x.id)) incoming.deleted[x.id] = t; });
    incoming.items.forEach((x) => { x.updatedAt = t; delete incoming.deleted[x.id]; });
    incoming.collections.forEach((x) => { x.updatedAt = t; delete incoming.deleted[x.id]; });
    incoming.settings.updatedAt = t;
    data = { ...incoming, deleted: { ...data.deleted, ...incoming.deleted } };
  } else {
    // merge: keep everything, newest version of each record wins; imported tombstones ignored
    data = mergeData(data, { ...incoming, deleted: {} });
  }
  commit();
  return incoming;
}

/* Queries */
export function sortItems(list, sort = data.settings.sort) {
  const by = {
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    created: (a, b) => b.createdAt.localeCompare(a.createdAt),
    title: (a, b) => (a.title || a.content).localeCompare(b.title || b.content, undefined, { sensitivity: 'base' }),
  }[sort] || ((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...list].sort(by);
}
export const active = () => data.items.filter((i) => !i.archived);

export function search(q, { includeArchived = true } = {}) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return data.items
    .map((it) => {
      const col = it.collectionId ? getCollection(it.collectionId)?.name || '' : '';
      const title = it.title.toLowerCase();
      const hay = [it.title, it.content, it.url, it.tags.join(' '), col, ...(it.tasks || []).map((t) => t.text)].join(' ').toLowerCase();
      if (!terms.every((t) => hay.includes(t.replace(/^#/, '')))) return null;
      if (!includeArchived && it.archived) return null;
      const score = terms.reduce((s, t) => s + (title.includes(t) ? 3 : 0) + (it.tags.includes(t.replace(/^#/, '')) ? 2 : 0), 0) + (it.archived ? -2 : 0);
      return { it, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || b.it.updatedAt.localeCompare(a.it.updatedAt))
    .map((x) => x.it);
}

export const itemTitle = (it) => it.title || (it.content ? it.content.split('\n')[0].slice(0, 80) : '') || it.url || 'Untitled';
