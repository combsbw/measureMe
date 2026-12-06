// IndexedDB persistence: the live project, prefs, rolling snapshots, and images added to lists.
const DB = 'measureme';
const VER = 2;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('snaps')) db.createObjectStore('snaps', { keyPath: 'id', autoIncrement: true });
      // images on list lines, kept out of the project so saves and undo stay light
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then((db) => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  }));
}

export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const mediaPut = (rec) => tx('media', 'readwrite', (s) => s.put(rec));
export const mediaGet = (id) => tx('media', 'readonly', (s) => s.get(id));
export const mediaKeys = () => tx('media', 'readonly', (s) => s.getAllKeys()).then((a) => a || []);
export function mediaGetMany(ids) {
  return open().then((db) => new Promise((res, rej) => {
    const t = db.transaction('media', 'readonly'), s = t.objectStore('media'), out = [];
    ids.forEach((id, i) => { const r = s.get(id); r.onsuccess = () => { out[i] = r.result || null; }; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  }));
}
export const mediaDelete = (ids) => tx('media', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));

export async function loadProject() {
  try { return await kvGet('project'); } catch (e) { console.warn('load failed', e); return null; }
}
let saveTimer = null, pending = null;
export function saveProject(p, delay = 350) {
  pending = p;
  clearTimeout(saveTimer);
  return new Promise((res) => {
    saveTimer = setTimeout(async () => {
      const data = JSON.parse(JSON.stringify(pending));
      try { await kvSet('project', data); res(true); } catch (e) { console.warn('save failed', e); res(false); }
      maybeAutoSnap(data);
    }, delay);
  });
}
export async function flush() {
  if (!pending) return;
  clearTimeout(saveTimer);
  await kvSet('project', JSON.parse(JSON.stringify(pending)));
}

/* snapshots */
let lastAuto = 0;
async function maybeAutoSnap(data) {
  const now = Date.now();
  if (now - lastAuto < 10 * 60 * 1000) return;
  lastAuto = now;
  await snapshot(data, 'Autosave');
}
export async function snapshot(data, label) {
  await tx('snaps', 'readwrite', (s) => s.add({ at: new Date().toISOString(), label, rev: (data.meta && data.meta.rev) || 0, data: JSON.parse(JSON.stringify(data)) }));
  const all = await listSnaps();
  if (all.length > 40) {
    const drop = all.slice(40);
    await tx('snaps', 'readwrite', (s) => { drop.forEach((d) => s.delete(d.id)); });
  }
}
export function listSnaps() {
  return tx('snaps', 'readonly', (s) => s.getAll()).then((a) => (a || []).sort((x, y) => y.id - x.id));
}
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* ignore */ }
  return false;
}
export const clearSnaps = () => tx('snaps', 'readwrite', (s) => s.clear());
