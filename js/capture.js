// Quick Capture: jot something down in a second, file it later.
import { TYPES, addItem, getData } from './store.js';
import { esc, isUrl, normaliseUrl, extractHashtags, hostOf } from './utils.js';
import { modal, icon, toast } from './ui.js';

export const CAPTURE_TARGETS = { inbox: { label: 'Inbox', icon: 'inbox' }, ...TYPES };

/** Turn raw captured text into an item. Returns the created item or null. */
export function captureText(raw, target = getData().settings.defaultCaptureType || 'inbox') {
  const { text, tags } = extractHashtags(raw || '');
  if (!text) return null;
  const lines = text.split('\n');
  const first = lines[0].trim();
  const url = isUrl(first) ? normaliseUrl(first) : '';
  let type = target === 'inbox' ? (url ? 'bookmark' : 'note') : target;
  const rest = (url ? lines.slice(1) : lines).join('\n').trim();
  let title = '', content = '';
  if (url) { title = hostOf(url); content = rest; }
  else if (lines.length > 1) { title = first.slice(0, 200); content = lines.slice(1).join('\n').trim(); }
  else if (text.length <= 90) title = text;
  else content = text;
  return addItem({ type, tags, url, title, content, inbox: target === 'inbox' });
}

export function captureTargetsHtml(cur) {
  return Object.entries(CAPTURE_TARGETS).map(([k, v]) =>
    `<button type="button" class="tchip ${k === 'inbox' ? '' : 't-' + k} ${k === cur ? 'on' : ''}" data-target="${k}" aria-pressed="${k === cur}">${icon(v.icon)}<span>${esc(v.label)}</span></button>`).join('');
}

export function openCapture(prefill = '') {
  let target = getData().settings.defaultCaptureType || 'inbox';
  const { el, close } = modal({
    title: 'Quick Capture',
    body: `
      <form data-f class="capture">
        <textarea name="t" rows="5" placeholder="What's on your mind? Paste a link, jot an idea… use #tags" autofocus>${esc(prefill)}</textarea>
        <div class="type-switch" data-targets>${captureTargetsHtml(target)}</div>
        <p class="muted sm">${icon('zap')} Links become bookmarks automatically. <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> to save.</p>
      </form>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('plus')}Capture</button>`,
  });
  const ta = el.querySelector('textarea');
  setTimeout(() => ta.focus(), 50);
  el.querySelector('[data-targets]').onclick = (e) => {
    const b = e.target.closest('[data-target]'); if (!b) return;
    target = b.dataset.target;
    el.querySelector('[data-targets]').innerHTML = captureTargetsHtml(target);
  };
  const submit = () => {
    const it = captureText(ta.value, target);
    if (!it) { ta.focus(); return toast('Type something to capture first.', { type: 'error' }); }
    toast(target === 'inbox' ? 'Captured to Inbox' : `${TYPES[it.type].label} saved`, { type: 'success', ms: 1800 });
    close();
  };
  el.querySelector('[data-ok]').onclick = submit;
  ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submit(); } });
}
