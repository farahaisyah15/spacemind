export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const now = () => new Date().toISOString();

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  return d;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const URL_RE = /^(https?:\/\/|www\.)[^\s]+$/i;
export const isUrl = (s) => URL_RE.test(String(s || '').trim());
export function normaliseUrl(s) {
  s = String(s || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : 'https://' + s;
}
export function hostOf(url) {
  try { return new URL(normaliseUrl(url)).hostname.replace(/^www\./, ''); } catch { return ''; }
}
export function safeHref(url) {
  const u = normaliseUrl(url);
  return /^https?:\/\//i.test(u) ? u : '#';
}

export function relTime(iso) {
  if (!iso) return '';
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export function parseTags(str) {
  return [...new Set(String(str || '').split(/[,#\n]/).map((t) => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))];
}

/** Pull #hashtags out of free text (used by Quick Capture). */
export function extractHashtags(text) {
  const tags = [];
  const clean = String(text).replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_, sp, t) => { tags.push(t.toLowerCase()); return sp; });
  return { text: clean.replace(/\s{2,}/g, ' ').trim(), tags: [...new Set(tags)] };
}

export function excerpt(s, n = 140) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function downloadFile(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
