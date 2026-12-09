import { TYPES, search } from '../store.js';
import { esc } from '../utils.js';
import { grid, emptyState, pageHead, filterChips } from './components.js';
import { bindCommon } from './lists.js';

let typeFilter = 'all';
let includeArchived = true;

export function searchView(q) {
  return {
    render() {
      q = q || '';
      let results = q.trim() ? search(q, { includeArchived }) : [];
      const total = results.length;
      if (typeFilter !== 'all') results = results.filter((i) => i.type === typeFilter);
      const opts = { all: 'All', ...Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v.plural.replace('All ', '')])) };
      return `${pageHead('Search', q.trim() ? `${total} result${total === 1 ? '' : 's'} for “${esc(q)}”` : 'Search across titles, content, links, tags, collections and tasks.', '', 'search')}
        <div class="toolbar">${filterChips('search-type', opts, typeFilter)}
          <label class="toggle sm"><input type="checkbox" data-incl ${includeArchived ? 'checked' : ''}><span></span>Include archive</label></div>
        ${!q.trim() ? emptyState('search', 'Start typing', 'Use the search bar above. Tip: press “/” anywhere to jump to search; use #tag to match tags.')
          : results.length ? grid(results) : emptyState('search', 'No results', 'Try different words or include the archive.')}`;
    },
    after(root) {
      bindCommon(root);
      root.querySelectorAll('[data-filter="search-type"]').forEach((b) => (b.onclick = () => { typeFilter = b.dataset.val; window.dispatchEvent(new Event('spacemind:rerender')); }));
      root.querySelector('[data-incl]').onchange = (e) => { includeArchived = e.target.checked; window.dispatchEvent(new Event('spacemind:rerender')); };
    },
  };
}
