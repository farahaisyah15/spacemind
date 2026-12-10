// SpaceMind — app bootstrap, routing and shell.
import { supabase, isConfigured } from './supabase-client.js';
import { onAuthChange, signOut, renderAuth, changePasswordDialog } from './auth.js';
import { loadForUser, resetSync, onStatus, syncState, save, primeFromCache, setSyncStatus } from './sync.js';
import { TYPES, getData, subscribe, getCollection } from './store.js';
import { icon, toast, confirmDialog } from './ui.js';
import { esc, debounce } from './utils.js';
import { openCapture } from './capture.js';
import { openEditor } from './editor.js';
import { bindViewEvents } from './views/components.js';
import * as dashboard from './views/dashboard.js';
import { typeView, inboxView, favouritesView, archiveView } from './views/lists.js';
import { collectionsView, collectionDetail, tagDetail } from './views/organise.js';
import { searchView } from './views/search.js';
import { settingsView, syncLine } from './views/settings.js';
import { itemView, newItemView, flushItemEditor } from './views/item.js';
import { applyLook } from './theme.js';

const $ = (s) => document.querySelector(s);
let currentUser = null;
let starting = null;

/* ---------- Screens ---------- */
function showBoot(msg = '', actions = '') {
  $('#boot').classList.remove('hidden');
  $('#auth').classList.add('hidden');
  $('#app').classList.add('hidden');
  $('#boot-msg').innerHTML = msg ? `<p>${msg}</p>${actions}` : '';
  $('#boot .spinner').style.display = actions ? 'none' : '';
}
function showAuth() {
  if (!$('#auth').classList.contains('hidden') && $('#auth').firstElementChild) return; // already showing
  $('#boot').classList.add('hidden');
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  renderAuth($('#auth'));
}
function showApp() {
  $('#boot').classList.add('hidden');
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
}

/* ---------- Routing ---------- */
const VIEW_ROUTES = {
  dashboard: () => dashboard,
  inbox: () => inboxView,
  notes: () => typeView('note'),
  ideas: () => typeView('idea'),
  projects: () => typeView('project'),
  bookmarks: () => typeView('bookmark'),
  learning: () => typeView('resource'),
  collections: (arg) => (arg ? collectionDetail(arg) : collectionsView),
  tags: (arg) => (arg ? tagDetail(arg) : collectionsView),
  favourites: () => favouritesView,
  archive: () => archiveView,
  search: (_, q) => searchView(q),
  settings: () => settingsView(() => currentUser),
  item: (arg) => itemView(arg),
  new: (arg) => newItemView(arg),
};

function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const [name, ...rest] = path.split('/');
  const q = new URLSearchParams(query).get('q') || '';
  return { name: name || '', arg: rest.length ? decodeURIComponent(rest.join('/')) : '', q };
}

let lastRouteKey = '';
function render() {
  flushItemEditor(); // save any text still waiting to be saved on an open item page
  if (!currentUser || !syncState().ready) return;
  let { name, arg, q } = parseRoute();
  if (!VIEW_ROUTES[name]) { name = getData().settings.startView || 'dashboard'; if (!VIEW_ROUTES[name]) name = 'dashboard'; }
  const view = VIEW_ROUTES[name](arg, q);
  const root = $('#view');
  const key = `${name}/${arg}`;
  const keepScroll = key === lastRouteKey ? window.scrollY : 0;
  root.innerHTML = view.render();
  view.after?.(root);
  if (key !== lastRouteKey) { window.scrollTo(0, 0); closeDrawer(); }
  else window.scrollTo(0, keepScroll);
  lastRouteKey = key;
  if (name !== 'search' && document.activeElement !== $('#global-search')) $('#global-search').value = '';
  if (name === 'search' && document.activeElement !== $('#global-search')) $('#global-search').value = q;
  renderNav(name, arg);
}

let pendingRender = false;
function scheduleRender() {
  if (pendingRender) return;
  pendingRender = true;
  requestAnimationFrame(() => {
    pendingRender = false;
    // never rebuild the item editor while it is open (it saves itself and would lose the cursor)
    const rn = parseRoute().name;
    if (rn === 'item' || rn === 'new') { renderNav(rn, parseRoute().arg); return; }
    // don't wipe something the user is typing in the page (e.g. dashboard capture box)
    const a = document.activeElement;
    if (a && $('#view').contains(a) && a.matches('textarea, input[type=text], input:not([type])') && a.value) {
      a.addEventListener('blur', scheduleRender, { once: true });
      renderNav(parseRoute().name, parseRoute().arg);
      return;
    }
    render();
  });
}

/* ---------- Shell ---------- */
const NAV = [
  { group: null, items: [['dashboard', 'Dashboard', 'dashboard'], ['inbox', 'Inbox', 'inbox']] },
  { group: 'Library', items: Object.values(TYPES).map((t) => [t.route, t.plural, t.icon]) },
  { group: 'Organise', items: [['collections', 'Collections & Tags', 'collection'], ['favourites', 'Favourites', 'star'], ['archive', 'Archive', 'archive']] },
];

function renderNav(name, arg) {
  const d = getData();
  const active = d.items.filter((i) => !i.archived);
  const counts = {
    inbox: active.filter((i) => i.inbox).length,
    favourites: active.filter((i) => i.favourite).length,
    ...Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t.route, active.filter((i) => i.type === k && !i.inbox).length])),
  };
  const isOn = (r) => r === name || (r === 'collections' && name === 'tags');
  const cols = [...d.collections].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 12);
  $('#sidebar').innerHTML = `
    <div class="brand"><img src="assets/icons/logo-symbol.png" alt="" class="brand-logo"><div><div class="brand-name">SpaceMind</div><div class="brand-tag">Your Mind, Organised.</div></div>
      <button class="icon-btn drawer-close" data-drawer-close aria-label="Close menu">${icon('close')}</button></div>
    <button class="btn btn-primary btn-block side-capture" data-capture>${icon('plus')}Quick Capture</button>
    <nav class="nav">
      ${NAV.map((g) => `${g.group ? `<div class="nav-group">${g.group}</div>` : ''}${g.items.map(([r, label, ico]) =>
        `<a href="#/${r}" class="nav-link ${isOn(r) && !(r === 'collections' && arg && name === 'collections') ? 'on' : ''}">${icon(ico)}<span>${esc(label)}</span>${counts[r] ? `<span class="count ${r === 'inbox' ? 'count-hi' : ''}">${counts[r]}</span>` : ''}</a>`).join('')}`).join('')}
      ${cols.length ? `<div class="nav-group">Collections</div>${cols.map((c) =>
        `<a href="#/collections/${c.id}" class="nav-link sub ${name === 'collections' && arg === c.id ? 'on' : ''}"><span class="dot" style="--c:${esc(c.colour)}"></span><span>${esc(c.name)}</span></a>`).join('')}` : ''}
    </nav>
    <div class="side-foot">
      <a href="#/settings" class="nav-link ${name === 'settings' ? 'on' : ''}">${icon('settings')}<span>Settings</span></a>
      <div class="side-user muted sm" title="${esc(currentUser?.email || '')}">${esc(currentUser?.email || '')}</div>
    </div>`;
  $('#tabbar').innerHTML = `
    <a href="#/dashboard" class="tab ${name === 'dashboard' ? 'on' : ''}">${icon('dashboard')}<span>Home</span></a>
    <a href="#/inbox" class="tab ${name === 'inbox' ? 'on' : ''}">${icon('inbox')}<span>Inbox</span>${counts.inbox ? `<i class="tab-badge">${counts.inbox}</i>` : ''}</a>
    <button class="tab tab-capture" data-capture aria-label="Quick Capture">${icon('plus')}</button>
    <a href="#/search" class="tab ${name === 'search' ? 'on' : ''}">${icon('search')}<span>Search</span></a>
    <button class="tab" data-drawer-open>${icon('menu')}<span>Menu</span></button>`;
}

const openDrawer = () => document.body.classList.add('drawer-open');
const closeDrawer = () => document.body.classList.remove('drawer-open');

function renderSyncStatus(sy) {
  const el = $('#sync-status');
  const map = {
    loading: ['cloud', 'Loading…', 'is-busy'], saving: ['cloud', 'Saving…', 'is-busy'], saved: ['check', 'Saved', 'is-ok'],
    unsaved: ['cloud', 'Unsaved', 'is-pending'], offline: ['alert', 'Offline', 'is-warn'], error: ['alert', 'Sync error', 'is-err'], idle: ['cloud', '', ''],
  };
  const [ico, text, cls] = map[sy.status] || map.idle;
  el.className = `sync-status ${cls}`;
  el.title = syncLine(sy);
  el.innerHTML = text ? `${icon(ico)}<span>${text}</span>` : '';
  el.onclick = sy.status === 'error' || sy.status === 'offline' ? () => save.flush() : null;
  const line = document.querySelector('[data-sync-line]');
  if (line) line.textContent = syncLine(sy);
}

let shellBound = false;
function bindShell() {
  if (shellBound) return;
  shellBound = true;
  $('#menu-btn').innerHTML = icon('menu');
  $('#search-ico').innerHTML = icon('search');
  $('#capture-top').innerHTML = `${icon('plus')}<span>Capture</span>`;
  $('#capture-top').onclick = () => openCapture();
  $('#scrim').onclick = closeDrawer;
  $('#menu-btn').onclick = openDrawer;
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-capture]') && !e.target.closest('#view')) { closeDrawer(); openCapture(); }
    if (e.target.closest('[data-drawer-open]')) openDrawer();
    if (e.target.closest('[data-drawer-close]')) closeDrawer();
  });
  bindViewEvents($('#view'));

  const search = $('#global-search');
  const go = debounce(() => {
    const q = search.value;
    const target = '#/search' + (q ? '?q=' + encodeURIComponent(q) : '');
    if (parseRoute().name === 'search') { history.replaceState(null, '', target); render(); }
    else if (q.trim()) location.hash = target;
  }, 180);
  search.addEventListener('input', go);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { go.cancel?.(); location.hash = '#/search?q=' + encodeURIComponent(search.value); } if (e.key === 'Escape') search.blur(); });

  document.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('modal-open')) return;
    const typing = e.target.matches('input, textarea, select, [contenteditable]');
    if (e.key === '/' && !typing) { e.preventDefault(); search.focus(); search.select(); }
    if ((e.key === 'n' || e.key === 'N') && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openCapture(); }
    if (e.key === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); search.focus(); search.select(); }
    if (e.key === 'Escape') closeDrawer();
  });

  window.addEventListener('hashchange', () => { window.__navCount = (window.__navCount || 0) + 1; render(); });
  window.addEventListener('spacemind:rerender', render);
  window.addEventListener('spacemind:signout', handleSignOut);
  subscribe(() => scheduleRender());
  onStatus(renderSyncStatus);
}

/* ---------- Auth lifecycle ---------- */
async function startApp(user) {
  if (currentUser?.id === user.id && syncState().loaded) return;
  if (starting) return starting;
  starting = (async () => {
    currentUser = user;
    const primed = syncState().primed;
    try {
      await loadForUser(user);
      bindShell();
      showApp();
      lastRouteKey = '';
      render();
    } catch (err) {
      console.error('[SpaceMind] load failed', err);
      if (primed) { // app is already usable from the local copy: retry quietly, no blocking screen
        setSyncStatus(navigator.onLine ? 'error' : 'offline', 'Couldn’t reach the cloud yet — retrying.');
        setTimeout(() => { currentUser = null; startApp(user); }, 5000);
        return;
      }
      const msg = /fetch|network/i.test(err?.message || '') ? 'Couldn’t reach the cloud. Check your connection.' : 'Couldn’t load your data: ' + esc(err?.message || 'unknown error');
      showBoot(msg + '<br><span class="sm">Nothing has been changed — your cloud data is safe.</span>',
        `<div class="boot-actions"><button class="btn btn-primary" id="boot-retry">Try again</button><button class="btn btn-ghost" id="boot-out">Sign out</button></div>`);
      $('#boot-retry').onclick = () => { currentUser = null; startApp(user); };
      $('#boot-out').onclick = () => signOut();
    } finally { starting = null; }
  })();
  return starting;
}

async function handleSignOut() {
  const sy = syncState();
  if (sy.dirty || sy.inFlight) {
    await save.flush();
    if (syncState().dirty && !(await confirmDialog({ title: 'Unsaved changes', message: 'Some changes could not be saved to the cloud yet. Sign out anyway and lose them?', confirmText: 'Sign out', danger: true }))) return;
  }
  await signOut();
}

function boot() {
  if (!isConfigured()) {
    showBoot('<b>Almost there.</b> Add your Supabase publishable key to <code>js/config.js</code> to connect SpaceMind to your account.', '<div></div>');
    return;
  }
  const cachedUser = primeFromCache();
  if (cachedUser) { currentUser = cachedUser; bindShell(); showApp(); render(); }
  else showAuth(); // no loading screen: go straight to login
  onAuthChange((event, session) => {
    // defer: never call Supabase from inside the auth callback itself
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { if (session?.user) startApp(session.user).then(() => changePasswordDialog('Set a new password')); return; }
      if (event === 'SIGNED_OUT' || !session) {
        currentUser = null; resetSync(); lastRouteKey = '';
        $('#view').innerHTML = '';
        showAuth();
        return;
      }
      if (session.user && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED')) {
        if (!currentUser || currentUser.id !== session.user.id || !syncState().loaded) startApp(session.user);
        else currentUser = session.user;
      }
    }, 0);
  });
}

// Apply the saved theme/accent whenever settings load or change (default settings leave the remembered look alone)
subscribe(() => { const st = getData().settings; if (st.updatedAt && st.updatedAt > '1971') applyLook(st); });

// Expose for debugging in the console
window.SpaceMind = { getData, supabase, openEditor, getCollection };
boot();
