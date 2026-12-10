// Items now open on their own full page (js/views/item.js).
// openEditor() is kept as the single entry point used by cards, buttons and shortcuts.
let newDefaults = {};
export const takeNewDefaults = () => { const d = newDefaults; newDefaults = {}; return d; };

/** openEditor(id) opens an item; openEditor(null, { type, collectionId }) starts a new one. */
export function openEditor(id, defaults = {}) {
  if (id) { location.hash = '#/item/' + encodeURIComponent(id); return; }
  newDefaults = { ...defaults };
  location.hash = '#/new/' + (defaults.type || 'note');
}
