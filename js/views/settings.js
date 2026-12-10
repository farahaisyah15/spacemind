import { TYPES, getData, updateSettings, importData, normalise, isEmptyData } from '../store.js';
import { esc, downloadFile, relTime } from '../utils.js';
import { icon, toast, modal, confirmDialog } from '../ui.js';
import { pageHead } from './components.js';
import { CAPTURE_TARGETS } from '../capture.js';
import { syncState, save, refreshFromCloud } from '../sync.js';
import { changePasswordDialog } from '../auth.js';
import { THEMES, ACCENTS } from '../theme.js';

const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');

export const START_VIEWS = { dashboard: 'Dashboard', inbox: 'Inbox', notes: 'All Notes', ideas: 'Ideas', projects: 'Projects', bookmarks: 'Bookmarks', learning: 'Learning Resources' };

export function exportBackup() {
  const d = getData();
  const payload = { app: 'SpaceMind', exportedAt: new Date().toISOString(), data: d };
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`spacemind-backup-${stamp}.json`, JSON.stringify(payload, null, 2));
  toast('Backup downloaded', { type: 'success' });
}

function importFlow(file) {
  const reader = new FileReader();
  reader.onerror = () => toast('Could not read that file.', { type: 'error' });
  reader.onload = () => {
    let raw;
    try { raw = JSON.parse(reader.result); } catch { return toast('That file is not valid JSON.', { type: 'error' }); }
    const dataPart = raw && raw.data && Array.isArray(raw.data.items) ? raw.data : raw;
    if (!dataPart || !Array.isArray(dataPart.items)) return toast('This doesn’t look like a SpaceMind backup.', { type: 'error' });
    const preview = normalise(dataPart);
    if (isEmptyData(preview)) return toast('That backup is empty — nothing to restore.', { type: 'error' });
    const { el, close } = modal({
      title: 'Restore backup',
      body: `<p>Backup contains <b>${preview.items.length}</b> items and <b>${preview.collections.length}</b> collections${raw.exportedAt ? `, exported ${esc(new Date(raw.exportedAt).toLocaleString())}` : ''}.</p>
        <div class="choice-list">
          <label class="choice"><input type="radio" name="m" value="merge" checked><span><b>Merge</b> (recommended)<br><span class="muted sm">Add the backup to your current data. Where the same item exists in both, the newer version is kept.</span></span></label>
          <label class="choice"><input type="radio" name="m" value="replace"><span><b>Replace</b><br><span class="muted sm">Make your data exactly match the backup. Items not in the backup are removed on all devices.</span></span></label>
        </div>`,
      footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-ok>Restore</button>`,
    });
    el.querySelector('[data-ok]').onclick = async () => {
      const mode = el.querySelector('input[name=m]:checked').value;
      if (mode === 'replace' && !(await confirmDialog({ title: 'Replace all data?', message: `Your current ${getData().items.length} items will be replaced by the backup. Tip: download a backup of your current data first.`, confirmText: 'Replace', danger: true }))) return;
      importData(dataPart, mode);
      close();
      toast(mode === 'merge' ? 'Backup merged' : 'Backup restored', { type: 'success' });
    };
  };
  reader.readAsText(file);
}

export function settingsView(user) {
  return {
    render() {
      const d = getData(), s = d.settings, sy = syncState();
      const counts = Object.entries(TYPES).map(([k, v]) => `<li><span>${v.plural.replace('All ', '')}</span><b>${d.items.filter((i) => i.type === k).length}</b></li>`).join('');
      return `${pageHead('Settings', '', '', 'settings')}
      <div class="settings">
        <section class="panel">
          <h2>Account</h2>
          <div class="set-row"><div><b>Signed in as</b><p class="muted sm">${esc(user()?.email || '')}</p></div></div>
          <div class="set-row"><div><b>Password</b><p class="muted sm">Change the password you use to sign in.</p></div><button class="btn btn-ghost" data-pw>Change</button></div>
          <div class="set-row"><div><b>Sign out</b><p class="muted sm">Your data stays safe in the cloud.</p></div><button class="btn btn-ghost danger" data-signout>${icon('logout')}Sign out</button></div>
        </section>

        <section class="panel">
          <h2>Appearance</h2>
          <div class="set-row"><div><b>Theme</b><p class="muted sm">Light, dark, or follow your device.</p></div>
            <div class="seg" role="group" aria-label="Theme">${Object.entries(THEMES).map(([k, v]) => `<button class="seg-btn ${(s.theme || 'auto') === k ? 'on' : ''}" data-theme-set="${k}" aria-pressed="${(s.theme || 'auto') === k}">${v}</button>`).join('')}</div></div>
          <div class="set-row"><div><b>Accent colour</b><p class="muted sm">Buttons, highlights and progress bars.</p></div>
            <div class="swatches">${Object.entries(ACCENTS).map(([k, v]) => `<button class="swatch ${(s.accent || 'purple') === k ? 'on' : ''}" style="--c:${v.a}" data-accent-set="${k}" aria-label="${v.label}" title="${v.label}"></button>`).join('')}</div></div>
        </section>

        <section class="panel">
          <h2>Cloud sync</h2>
          <div class="set-row"><div><b>Status</b><p class="muted sm" data-sync-line>${esc(syncLine(sy))}</p></div><button class="btn btn-ghost" data-sync>${icon('cloud')}Sync now</button></div>
          <p class="muted sm">Changes save automatically to your account and appear on your other devices when you open SpaceMind there.</p>
        </section>

        <section class="panel">
          <h2>Preferences</h2>
          <label class="set-row"><div><b>Quick Capture goes to</b><p class="muted sm">Where new captures land by default.</p></div>
            <select class="select" data-set="defaultCaptureType">${opts(Object.fromEntries(Object.entries(CAPTURE_TARGETS).map(([k, v]) => [k, v.label])), s.defaultCaptureType)}</select></label>
          <label class="set-row"><div><b>Start page</b><p class="muted sm">What you see when SpaceMind opens.</p></div>
            <select class="select" data-set="startView">${opts(START_VIEWS, s.startView)}</select></label>
          <label class="set-row"><div><b>Default sort</b></div>
            <select class="select" data-set="sort">${opts({ updated: 'Recently updated', created: 'Recently created', title: 'Title A–Z' }, s.sort)}</select></label>
        </section>

        <section class="panel">
          <h2>Backup & restore</h2>
          <div class="set-row"><div><b>Download a JSON backup</b><p class="muted sm">A complete copy of your SpaceMind data.</p></div><button class="btn btn-ghost" data-export>${icon('download')}Export</button></div>
          <div class="set-row"><div><b>Restore from backup</b><p class="muted sm">Merge or replace using a SpaceMind JSON file.</p></div>
            <label class="btn btn-ghost">${icon('upload')}Import<input type="file" accept="application/json,.json" data-import hidden></label></div>
          <ul class="counts">${counts}<li><span>Collections</span><b>${d.collections.length}</b></li><li><span>Archived</span><b>${d.items.filter((i) => i.archived).length}</b></li></ul>
        </section>

        <section class="panel">
          <h2>Install on your phone</h2>
          <p class="sm"><b>iPhone (Safari):</b> tap Share → <i>Add to Home Screen</i>.</p>
          <p class="sm"><b>Android (Chrome):</b> tap ⋮ → <i>Add to Home screen</i> or <i>Install app</i>.</p>
          <p class="muted sm">SpaceMind then opens full-screen like a native app. An internet connection is needed to sync.</p>
        </section>

        <p class="about muted sm"><img src="assets/icons/logo-symbol.png" alt="" width="20" height="20"> SpaceMind · Your Mind, Organised.</p>
      </div>`;
    },
    after(root) {
      root.querySelectorAll('[data-set]').forEach((sel) => (sel.onchange = () => { updateSettings({ [sel.dataset.set]: sel.value }); toast('Preference saved', { ms: 1400 }); }));
      root.querySelectorAll('[data-theme-set]').forEach((b) => (b.onclick = () => updateSettings({ theme: b.dataset.themeSet })));
      root.querySelectorAll('[data-accent-set]').forEach((b) => (b.onclick = () => updateSettings({ accent: b.dataset.accentSet })));
      root.querySelector('[data-export]').onclick = exportBackup;
      root.querySelector('[data-import]').onchange = (e) => { const f = e.target.files[0]; if (f) importFlow(f); e.target.value = ''; };
      root.querySelector('[data-pw]').onclick = () => changePasswordDialog();
      root.querySelector('[data-signout]').onclick = () => window.dispatchEvent(new Event('spacemind:signout'));
      root.querySelector('[data-sync]').onclick = async () => {
        if (syncState().dirty) await save.flush();
        else { const changed = await refreshFromCloud(); toast(changed ? 'Updated from cloud' : 'Everything is up to date', { ms: 1800 }); }
      };
    },
  };
}

export function syncLine(sy) {
  return {
    loading: 'Loading your data…', saving: 'Saving…', saved: `All changes saved${sy.remoteUpdatedAt ? ' · last sync ' + relTime(sy.remoteUpdatedAt) : ''}`,
    unsaved: 'Unsaved changes — saving shortly', offline: 'Offline — changes will save when you reconnect',
    error: 'Sync error: ' + (sy.error || 'unknown'), idle: '',
  }[sy.status] || '';
}
