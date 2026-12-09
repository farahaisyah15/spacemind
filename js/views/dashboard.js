import { TYPES, active, getData, sortItems } from '../store.js';
import { esc } from '../utils.js';
import { icon, toast } from '../ui.js';
import { card, emptyState, progressOf, pill } from './components.js';
import { captureText, captureTargetsHtml } from '../capture.js';
import { openEditor } from '../editor.js';

let target = null;

function section(title, href, items, opts) {
  if (!items.length) return '';
  return `<section class="dash-sec">
    <div class="sec-head"><h2>${esc(title)}</h2>${href ? `<a href="${href}" class="link sm">View all</a>` : ''}</div>
    <div class="grid">${items.map((it) => card(it, opts)).join('')}</div></section>`;
}

function miniProgress(list, empty) {
  if (!list.length) return `<p class="muted sm">${esc(empty)}</p>`;
  return `<ul class="mini-list">${list.map((it) => {
    const pct = progressOf(it);
    return `<li data-open="${it.id}" tabindex="0"><div class="ml-top"><span>${esc(it.title || 'Untitled')}</span><span class="muted sm">${pct}%</span></div>
      <div class="bar"><div style="width:${pct}%"></div></div></li>`;
  }).join('')}</ul>`;
}

export function render() {
  const d = getData();
  target = target || d.settings.defaultCaptureType || 'inbox';
  const items = active();
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const count = (fn) => items.filter(fn).length;
  const inbox = items.filter((i) => i.inbox);
  const stats = [
    ['Inbox', 'inbox', '#/inbox', inbox.length],
    ...Object.entries(TYPES).map(([k, v]) => [v.plural.replace('All ', ''), v.icon, '#/' + v.route, count((i) => i.type === k && !i.inbox)]),
  ];
  const projects = sortItems(items.filter((i) => i.type === 'project' && (i.status === 'active' || i.status === 'planning') && !i.inbox)).slice(0, 5);
  const learning = sortItems(items.filter((i) => i.type === 'resource' && i.status === 'in-progress')).slice(0, 5);
  const favs = sortItems(items.filter((i) => i.favourite)).slice(0, 6);
  const recent = sortItems(items, 'updated').slice(0, 6);

  return `
  <div class="dash">
    <div class="dash-hero">
      <div>
        <p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>${greet}.</h1>
        <p class="tagline">Your Mind, Organised.</p>
      </div>
    </div>

    <form class="capture-card" data-dash-capture>
      <textarea name="t" rows="2" placeholder="Capture a thought, link or idea… (use #tags)"></textarea>
      <div class="capture-row">
        <div class="type-switch compact" data-dash-targets>${captureTargetsHtml(target)}</div>
        <button class="btn btn-primary" type="submit">${icon('plus')}Capture</button>
      </div>
    </form>

    <div class="stats">${stats.map(([label, ico, href, n]) => `
      <a class="stat" href="${href}"><span class="stat-ico">${icon(ico)}</span><span class="stat-n">${n}</span><span class="stat-l">${esc(label)}</span></a>`).join('')}
    </div>

    ${inbox.length ? `<a class="inbox-banner" href="#/inbox">${icon('inbox')}<span><b>${inbox.length} item${inbox.length > 1 ? 's' : ''}</b> waiting in your Inbox — take a minute to file them.</span>${icon('move')}</a>` : ''}

    ${items.length === 0 ? emptyState('zap', 'Welcome to SpaceMind', 'Start by capturing anything on your mind above — notes, ideas, links or things you want to learn. Organise later.',
      `<div class="empty-actions">${Object.entries(TYPES).map(([k, v]) => `<button class="btn btn-ghost sm" data-new="${k}">${icon(v.icon)}New ${v.label.toLowerCase()}</button>`).join('')}</div>`) : `
    <div class="dash-cols">
      <section class="panel"><div class="sec-head"><h2>Active projects</h2><a href="#/projects" class="link sm">All</a></div>
        ${miniProgress(projects, 'No active projects.')}</section>
      <section class="panel"><div class="sec-head"><h2>Continue learning</h2><a href="#/learning" class="link sm">All</a></div>
        ${miniProgress(learning, 'Nothing in progress.')}</section>
    </div>
    ${section('Favourites', '#/favourites', favs)}
    ${section('Recently updated', '#/notes', recent)}`}
  </div>`;
}

export function after(root) {
  const f = root.querySelector('[data-dash-capture]');
  const ta = f.querySelector('textarea');
  const submit = (e) => {
    e?.preventDefault();
    const it = captureText(ta.value, target);
    if (!it) { ta.focus(); return; }
    ta.value = '';
    toast(target === 'inbox' ? 'Captured to Inbox' : `${TYPES[it.type].label} saved`, { type: 'success', ms: 1800 });
  };
  f.onsubmit = submit;
  ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit(e); });
  root.querySelector('[data-dash-targets]').onclick = (e) => {
    const b = e.target.closest('[data-target]'); if (!b) return;
    target = b.dataset.target;
    root.querySelector('[data-dash-targets]').innerHTML = captureTargetsHtml(target);
  };
  root.querySelectorAll('[data-new]').forEach((b) => (b.onclick = () => openEditor(null, { type: b.dataset.new })));
}
