// Cloud sync with Supabase: load after login, debounced auto-save,
// multi-device merge, and guards against overwriting cloud data with empty defaults.
import { supabase } from './supabase-client.js';
import { TABLE, SAVE_DEBOUNCE_MS } from './config.js';
import { getData, setData, subscribe, normalise, mergeData, isEmptyData, defaultData } from './store.js';
import { debounce } from './utils.js';

const S = {
  user: null,
  ready: false,         // something is on screen (cached or cloud copy)
  primed: false,        // showing the local cached copy while the cloud loads
  pendingEdits: false,  // edits made before the cloud copy arrived
  loaded: false,        // never save until the cloud copy has been loaded successfully
  rowId: null,
  remoteUpdatedAt: null,
  dirty: false,
  inFlight: null,
  status: 'idle',       // idle | loading | saving | saved | unsaved | offline | error
  error: '',
  retryTimer: null,
  retryDelay: 4000,
};
const ts = (v) => (v ? Date.parse(v) || 0 : 0);
const statusListeners = new Set();
export const onStatus = (fn) => (statusListeners.add(fn), fn(S), () => statusListeners.delete(fn));
const setStatus = (status, error = '') => { S.status = status; S.error = error; statusListeners.forEach((fn) => fn(S)); };
export const syncState = () => S;
export const setSyncStatus = setStatus;

/* ---------- Local copy: lets the app open instantly, then sync in the background ---------- */
const CACHE = 'spacemind-cache-';
const readCache = (id) => { try { return JSON.parse(localStorage.getItem(CACHE + id)); } catch { return null; } };
const writeCache = debounce(() => {
  if (!S.user) return;
  try { localStorage.setItem(CACHE + S.user.id, JSON.stringify(getData())); } catch { /* storage full/blocked: fine */ }
}, 300);
const clearCaches = () => { try { Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)); } catch {} };

/** If a previous session + local copy exist, show them immediately (no network wait). */
export function primeFromCache() {
  try {
    const u = JSON.parse(localStorage.getItem('spacemind-auth') || 'null')?.user;
    const c = u?.id && readCache(u.id);
    if (!c) return null;
    S.user = u; S.primed = true; S.ready = true; S.loaded = false;
    setData(normalise(c));
    return u;
  } catch { return null; }
}

const friendly = (err) => {
  const m = err?.message || String(err || 'Unknown error');
  if (/fetch|network|Failed to fetch|NetworkError/i.test(m)) return 'Network problem — check your connection.';
  if (/JWT|token|auth/i.test(m)) return 'Your session expired. Please sign in again.';
  if (/permission|policy|RLS/i.test(m)) return 'Permission denied by the database (check Row Level Security).';
  return m;
};

/* ---------- Load ---------- */
async function fetchRow() {
  const q = supabase.from(TABLE).select('id, app_data, updated_at').eq('user_id', S.user.id).order('updated_at', { ascending: false }).limit(1);
  const { data, error } = await q;
  if (error) throw error;
  return data?.[0] || null;
}

export async function loadForUser(user) {
  S.user = user; S.loaded = false; S.rowId = null; S.remoteUpdatedAt = null;
  if (!S.primed) S.dirty = false;
  setStatus('loading');
  const row = await fetchRow(); // throws on failure → caller shows error + retry; nothing is written
  if (row) {
    S.rowId = row.id;
    S.remoteUpdatedAt = row.updated_at;
    // keep anything shown/edited from the local copy; newest version of each record wins
    setData(S.primed ? mergeData(getData(), normalise(row.app_data)) : normalise(row.app_data));
  } else if (!S.primed) {
    setData(defaultData()); // brand-new account: row is created on the first real change
  }
  S.loaded = true; S.ready = true;
  if (S.primed) { S.primed = false; if (S.pendingEdits) S.dirty = true; }
  S.pendingEdits = false;
  writeCache();
  if (S.dirty) { setStatus('unsaved'); save(); } else setStatus('saved');
}

export function resetSync() {
  save.cancel(); clearTimeout(S.retryTimer); writeCache.cancel(); clearCaches(); // don't leave data on a shared device
  Object.assign(S, { ready: false, primed: false, pendingEdits: false, user: null, loaded: false, rowId: null, remoteUpdatedAt: null, dirty: false, inFlight: null });
  setData(defaultData());
  setStatus('idle');
}

/* ---------- Save ---------- */
async function doSave() {
  if (!S.loaded || !S.user || !S.dirty) return;
  if (S.inFlight) { await S.inFlight; if (S.dirty) return doSave(); return; }
  if (!navigator.onLine) { setStatus('offline'); return; }

  S.inFlight = (async () => {
    setStatus('saving');
    S.dirty = false; // changes made during the request set it again
    try {
      // 1. Has another device saved since we last loaded? Merge first.
      const remote = await fetchRow();
      let local = getData();
      if (remote && (!S.remoteUpdatedAt || ts(remote.updated_at) > ts(S.remoteUpdatedAt) || remote.id !== S.rowId)) {
        const remoteData = normalise(remote.app_data);
        local = mergeData(local, remoteData);
        S.rowId = remote.id;
        setData(local);
        // 2. Empty-data guard: never replace non-empty cloud data with an empty dataset
        //    unless every remote record was explicitly deleted here.
        if (isEmptyData(local) && !isEmptyData(remoteData)) {
          const allDeleted = [...remoteData.items, ...remoteData.collections].every((x) => local.deleted[x.id]);
          if (!allDeleted) throw new Error('Blocked a save that would have erased your cloud data.');
        }
      }
      if (!remote && isEmptyData(local) && !S.rowId) { setStatus('saved'); return; }

      const updated_at = new Date().toISOString();
      const payload = JSON.parse(JSON.stringify(local));
      let res;
      if (S.rowId) {
        res = await supabase.from(TABLE).update({ app_data: payload, updated_at }).eq('id', S.rowId).eq('user_id', S.user.id).select('id, updated_at');
        if (!res.error && (!res.data || res.data.length === 0)) throw new Error('Cloud record not found or not writable.');
      } else {
        res = await supabase.from(TABLE).insert({ user_id: S.user.id, app_data: payload, updated_at }).select('id, updated_at');
      }
      if (res.error) throw res.error;
      const row = res.data[0];
      S.rowId = row.id;
      S.remoteUpdatedAt = row.updated_at || updated_at;
      S.retryDelay = 4000;
      writeCache();
      setStatus(S.dirty ? 'unsaved' : 'saved');
    } catch (err) {
      console.error('[SpaceMind] save failed', err);
      S.dirty = true;
      setStatus(navigator.onLine ? 'error' : 'offline', friendly(err));
      clearTimeout(S.retryTimer);
      S.retryTimer = setTimeout(() => save.flush(), S.retryDelay);
      S.retryDelay = Math.min(S.retryDelay * 2, 60000);
    }
  })();
  try { await S.inFlight; } finally { S.inFlight = null; }
  if (S.dirty && S.status === 'unsaved') save();
}

const debounced = debounce(doSave, SAVE_DEBOUNCE_MS);
export const save = Object.assign(() => debounced(), {
  cancel: () => debounced.cancel(),
  flush: () => { debounced.cancel(); return doSave(); },
});

subscribe(({ source }) => {
  if (source !== 'local') return;
  if (!S.loaded) { if (S.primed) { S.pendingEdits = true; writeCache(); } return; }
  writeCache();
  S.dirty = true;
  if (S.status !== 'saving') setStatus(navigator.onLine ? 'unsaved' : 'offline');
  save();
});

/* ---------- Pull changes from other devices ---------- */
export async function refreshFromCloud() {
  if (!S.loaded || !S.user || S.inFlight || !navigator.onLine) return false;
  if (S.dirty) { await save.flush(); return true; } // save merges remote changes anyway
  try {
    const row = await fetchRow();
    if (row && (ts(row.updated_at) > ts(S.remoteUpdatedAt) || row.id !== S.rowId)) {
      if (S.dirty || S.inFlight) return false; // user edited meanwhile; next save will merge
      S.rowId = row.id;
      S.remoteUpdatedAt = row.updated_at;
      setData(mergeData(getData(), normalise(row.app_data)));
      return true;
    }
  } catch (e) { console.warn('[SpaceMind] refresh failed', e); }
  return false;
}

/* ---------- Lifecycle hooks ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (S.dirty) save.flush(); }
  else refreshFromCloud();
});
window.addEventListener('online', () => { if (S.dirty) save.flush(); else if (S.loaded) { setStatus('saved'); refreshFromCloud(); } });
window.addEventListener('offline', () => { if (S.loaded) setStatus('offline'); });
window.addEventListener('beforeunload', (e) => {
  if (S.dirty || S.inFlight) { save.flush(); e.preventDefault(); e.returnValue = ''; }
});
setInterval(() => { if (document.visibilityState === 'visible') refreshFromCloud(); }, 60000);
