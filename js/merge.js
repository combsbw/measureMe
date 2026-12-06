// Adding another measureMe file to this one without overwriting anything.
//   - Items (rooms, interior doors, windows and doors, outdoor structures, items, finishes, rulers,
//     list lines) that are new are added. Items already here stay exactly as they are.
//   - The same thing is never added twice: same id, or the same thing under another id
//     (an item with the same name, size and place; a ruler with the same points; a list line with
//     the same text under the same parent; a finish with the same name and color).
//   - Measurements: where this device has none and the file has one, it is filled in.
// Returns a receipt of exactly what was added, so the import can be undone later even after
// other changes. Pure module (runs in Node).
import { refOf, getItem, isMeasured } from './model.js';
import { makeItem, ensureLists, spaces } from './listmodel.js';

const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;
const lc = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const clone = (x) => JSON.parse(JSON.stringify(x));
export const newImportId = () => 'im' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// Fill measurements this device does not have yet. Returns [[ref, key, val]].
function fillDims(ref, mine, theirs) {
  const out = [];
  if (!mine || !theirs || !mine.dims || !theirs.dims) return out;
  for (const [k, d] of Object.entries(theirs.dims)) {
    const cur = mine.dims[k];
    if (!cur || isMeasured(cur) || !isMeasured(d)) continue;
    cur.val = d.val; cur.at = d.at || new Date().toISOString();
    cur.hist = (cur.hist || []).concat([{ v: d.val, at: cur.at, note: 'From an imported file' }]);
    out.push([ref, k, d.val]);
  }
  return out;
}
const sameObject = (a, b) => lc(a.name) === lc(b.name) && near(a.x, b.x, 1) && near(a.y, b.y, 1) && near(a.w, b.w, 0.5) && near(a.d, b.d, 0.5) && near(a.h, b.h, 0.5) && near(a.z || 0, b.z || 0, 0.5);
const ptKey = (an) => JSON.stringify(Object.fromEntries(Object.entries(an).filter(([k]) => k !== 'lbl').map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 4) / 4 : v])));
const sameRuler = (a, b) => a.view === b.view && JSON.stringify(a.ctx || null) === JSON.stringify(b.ctx || null) && (a.pts || []).length === (b.pts || []).length && a.pts.every((an, i) => ptKey(an) === ptKey(b.pts[i]));
const sameFinish = (a, b) => lc(a.name) === lc(b.name) && lc(a.hex) === lc(b.hex);
const sameOpening = (a, b) => a.wall === b.wall && a.type === b.type && a.dims && b.dims && near(a.dims.fromA && a.dims.fromA.plan, b.dims.fromA && b.dims.fromA.plan, 1);
const sameStructure = (a, b) => a.wall === b.wall && a.type === b.type && lc(a.name) === lc(b.name);
const sameRoom = (a, b) => lc(a.name) === lc(b.name) && JSON.stringify(a.anchor) === JSON.stringify(b.anchor);
const sameFeature = (a, b) => a.edge === b.edge && a.type === b.type && a.dims && b.dims && near(a.dims.fromStart && a.dims.fromStart.plan, b.dims.fromStart && b.dims.fromStart.plan, 1);

export function mergeProject(p, inc) {
  const rc = { rooms: [], features: [], openings: [], structures: [], objects: [], finishes: [], rulers: [], circuits: [], lists: [], dims: [], updates: [], dup: 0 };
  // the house: only its measurements
  rc.dims.push(...fillDims('house', p.house, inc.house));
  const add = (coll, list, same, onExisting) => {
    for (const raw of inc[coll] || []) {
      if (!raw) continue;
      const byId = raw.id && list.find((x) => x.id === raw.id);
      const twin = byId || list.find((x) => same(x, raw));
      if (twin) {
        if (!byId) rc.dup++;
        rc.dims.push(...fillDims(refOf(twin), twin, raw));
        if (onExisting) onExisting(twin, raw);
        continue;
      }
      const it = clone(raw);
      list.push(it);
      rc[coll].push(it.id);
    }
  };
  p.finishes = p.finishes || []; p.rooms = p.rooms || []; p.openings = p.openings || []; p.structures = p.structures || []; p.objects = p.objects || []; p.rulers = p.rulers || []; p.circuits = p.circuits || [];
  add('finishes', p.finishes, sameFinish);
  add('rooms', p.rooms, sameRoom, (room, raw) => {
    room.features = room.features || [];
    for (const f of raw.features || []) {
      const byId = room.features.find((x) => x.id === f.id);
      const twin = byId || room.features.find((x) => sameFeature(x, f));
      if (twin) { if (!byId) rc.dup++; rc.dims.push(...fillDims('ft:' + twin.id, twin, f)); continue; }
      if (getItem(p, 'ft:' + f.id)) continue; // that id is used in another room
      room.features.push(clone(f));
      rc.features.push([room.id, f.id]);
    }
  });
  add('openings', p.openings, sameOpening);
  add('structures', p.structures, sameStructure);
  add('objects', p.objects, sameObject);
  add('rulers', p.rulers, sameRuler);
  add('circuits', p.circuits, (a, b) => String(a.id) === String(b.id));
  // list lines
  const L = mergeListLines(p, inc.lists || []);
  rc.lists = L.added; rc.dup += L.dup;
  for (const id of inc.appliedUpdates || []) if (!(p.appliedUpdates || []).includes(id)) { (p.appliedUpdates = p.appliedUpdates || []).push(id); rc.updates.push(id); }
  return rc;
}

// List lines: add-only. A line that is already here (same id, or same text under the same parent
// in the same space) is not added again; its steps attach under the line that is here.
export function mergeListLines(p, incoming) {
  ensureLists(p);
  const known = new Set(spaces(p).map((s) => s.id));
  const map = new Map(); // incoming id -> id here
  const added = [];
  let dup = 0;
  // parents before their steps
  const rest = (incoming || []).filter((x) => x && x.id);
  const order = [];
  const seen = new Set();
  const visit = (x, depth = 0) => {
    if (seen.has(x.id) || depth > 50) return;
    const par = x.parent && rest.find((y) => y.id === x.parent);
    if (par) visit(par, depth + 1);
    seen.add(x.id); order.push(x);
  };
  rest.forEach((x) => visit(x));
  for (const raw of order) {
    const it = makeItem(raw);
    if (!known.has(it.space)) it.space = 'house';
    if (it.parent) it.parent = map.get(it.parent) || (p.lists.find((x) => x.id === it.parent) ? it.parent : null);
    if (it.parent) it.space = p.lists.find((x) => x.id === it.parent).space;
    const byId = p.lists.find((x) => x.id === it.id);
    const twin = byId || p.lists.find((x) => (x.parent || null) === (it.parent || null) && x.space === it.space && lc(x.text) === lc(it.text) && (lc(x.text) || x.images.join() === it.images.join()));
    if (twin) { map.set(raw.id, twin.id); if (!byId) dup++; continue; }
    const sibs = p.lists.filter((x) => (x.parent || null) === (it.parent || null) && x.space === it.space);
    it.order = sibs.length ? Math.max(...sibs.map((x) => x.order)) + 1 : 1;
    p.lists.push(it);
    map.set(raw.id, it.id);
    added.push(it.id);
  }
  return { added, dup };
}

// Take an import back out: remove what it added (if still there) and clear the measurements it
// filled in, unless they were changed since.
export function undoMerge(p, rc) {
  const drop = (coll, ids) => { const s = new Set(ids); p[coll] = (p[coll] || []).filter((x) => !s.has(x.id)); };
  for (const c of ['rooms', 'openings', 'structures', 'objects', 'finishes', 'rulers', 'circuits']) drop(c, rc[c] || []);
  for (const [rid, fid] of rc.features || []) { const r = p.rooms.find((x) => x.id === rid); if (r) r.features = (r.features || []).filter((f) => f.id !== fid); }
  const gone = new Set(rc.lists || []);
  // steps added later under an imported line stay, moved up a level
  for (const x of p.lists || []) if (x.parent && gone.has(x.parent) && !gone.has(x.id)) x.parent = null;
  p.lists = (p.lists || []).filter((x) => !gone.has(x.id));
  let kept = 0;
  for (const [ref, key, v] of rc.dims || []) {
    const it = getItem(p, ref), d = it && it.dims && it.dims[key];
    if (!d) continue;
    if (d.val === v) { d.val = null; d.at = null; d.hist = (d.hist || []).filter((h) => h.note !== 'From an imported file'); } else kept++;
  }
  if (rc.updates && rc.updates.length) p.appliedUpdates = (p.appliedUpdates || []).filter((id) => !rc.updates.includes(id));
  return { kept };
}
export function receiptCount(rc) {
  return ['rooms', 'openings', 'structures', 'objects', 'finishes', 'rulers', 'circuits', 'lists', 'features'].reduce((s, k) => s + (rc[k] || []).length, 0);
}
export function receiptText(rc) {
  const n = (k, one, many) => { const c = (rc[k] || []).length; return c ? `${c} ${c === 1 ? one : many}` : ''; };
  const parts = [n('rooms', 'room', 'rooms'), n('features', 'interior door', 'interior doors'), n('openings', 'window or door', 'windows and doors'), n('structures', 'structure', 'structures'),
    n('objects', 'item', 'items'), n('finishes', 'finish', 'finishes'), n('rulers', 'ruler', 'rulers'), n('circuits', 'circuit', 'circuits'), n('lists', 'list line', 'list lines'), n('dims', 'measurement', 'measurements'), n('photos', 'photo', 'photos')].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Nothing new';
}
