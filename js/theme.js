// Theme (light / dark / auto) and accent colour. Saved in Settings, which syncs between devices.
export const THEMES = { auto: 'Auto', light: 'Light', dark: 'Dark' };
export const ACCENTS = {
  purple: { label: 'Purple', a: '#7566B5', b: '#B9A9E8' },
  blue:   { label: 'Blue',   a: '#4A74D9', b: '#A8C0F2' },
  teal:   { label: 'Teal',   a: '#2A9D8F', b: '#9BD8CF' },
  green:  { label: 'Green',  a: '#4C9A4F', b: '#B1DBB3' },
  pink:   { label: 'Pink',   a: '#C2528C', b: '#EDB3D2' },
  orange: { label: 'Orange', a: '#D9792B', b: '#F3C9A0' },
  red:    { label: 'Red',    a: '#CF4F5A', b: '#F0B1B6' },
};
export const LOOK_KEY = 'spacemind-look'; // remembered on this device so the right look shows before data loads

const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let last = { theme: 'auto', accent: 'purple' };

export function applyLook(settings = {}) {
  const theme = THEMES[settings.theme] ? settings.theme : 'auto';
  const accent = ACCENTS[settings.accent] ? settings.accent : 'purple';
  last = { theme, accent };
  const dark = theme === 'dark' || (theme === 'auto' && !!mq?.matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.setProperty('--accent', ACCENTS[accent].a);
  root.style.setProperty('--accent-2', ACCENTS[accent].b);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#14121D' : ACCENTS[accent].a);
  try { localStorage.setItem(LOOK_KEY, JSON.stringify({ theme, a: ACCENTS[accent].a, b: ACCENTS[accent].b })); } catch {}
}
// "Auto" follows the phone/computer setting live
mq?.addEventListener?.('change', () => { if (last.theme === 'auto') applyLook(last); });
