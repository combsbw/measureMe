// Design update packages: small JSON change sets that add or adjust plan data
// without ever overwriting what was measured on site. Pure module (runs in Node).
import { getItem, featureRoom, newObject, makeTracked, syncObjDims, setSurface, touch, dim, isMeasured, followRooms } from './model.js';
import { insertItem, removeItem, touchItem, ensureLists, spaces } from './listmodel.js';

export const UPDATE_SCHEMA = 'measureme-update/1';
const COLLECTIONS = ['objects', 'openings', 'structures', 'rooms', 'finishes', 'rulers', 'lists', 'circuits'];
const OPS = ['add', 'addFeature', 'update', 'setPlan', 'measure', 'remove', 'assign', 'setFinish', 'note'];
const PROTECTED = new Set(['id', 'kind', 'dims', 'locked', 'lockedAt', 'pinned']);

export function validateUpdate(u) {
  const errs = [];
  if (!u || typeof u !== 'object') return ['Not a JSON object'];
  if (u.schema !== UPDATE_SCHEMA) errs.push(`schema must be "${UPDATE_SCHEMA}"`);
  if (!u.id || typeof u.id !== 'string') errs.push('id is required');
  if (!Array.isArray(u.ops) || !u.ops.length) errs.push('ops must be a non-empty array');
  if (u.media != null) {
    if (typeof u.media !== 'object' || Array.isArray(u.media)) errs.push('media must be an object of { id: { data: "data:image/..." } }');
    else for (const [id, r] of Object.entries(u.media)) if (!r || typeof r.data !== 'string' || !/^data:image\//.test(r.data)) errs.push(`media.${id}: data must be a data:image/... URL`);
  }
  (u.ops || []).forEach((o, i) => {
    const at = `ops[${i}]`;
    if (!OPS.includes(o.op)) { errs.push(`${at}: unknown op "${o.op}"`); return; }
    if (o.op === 'add') {
      if (!COLLECTIONS.includes(o.collection)) errs.push(`${at}: collection must be one of ${COLLECTIONS.join(', ')}`);
      if (o.collection === 'lists') { if (!o.item || !(o.item.text || (o.item.links || []).length || (o.item.images || []).length)) errs.push(`${at}: a list item needs text, a link or an image`); }
      else if (!o.item || !o.item.id) errs.push(`${at}: item.id is required`);
    }
    if (o.op === 'addFeature' && (!o.room || !o.item || !o.item.id)) errs.push(`${at}: room and item.id are required`);
    if (['update', 'setPlan', 'measure', 'remove', 'assign'].includes(o.op) && !o.ref) errs.push(`${at}: ref is required`);
    if ((o.op === 'setPlan' || o.op === 'measure') && !o.key) errs.push(`${at}: key is required`);
    if (o.op === 'setPlan' && !(typeof o.plan === 'number' && o.plan >= 0)) errs.push(`${at}: plan must be inches (number)`);
    if (o.op === 'measure' && !(typeof o.val === 'number' && o.val > 0)) errs.push(`${at}: val must be inches above 0`);
    if (o.op === 'assign' && (!o.surface || !o.value)) errs.push(`${at}: surface and value are required`);
    if (o.op === 'assign' && o.value && !/^(#[0-9a-fA-F]{6}|f:[\w-]+)$/.test(o.value)) errs.push(`${at}: value must be #rrggbb or f:<finishId>`);
    if (o.op === 'setFinish' && (!o.id || !o.set)) errs.push(`${at}: id and set are required`);
  });
  return errs;
}

function normDims(d) {
  const out = {};
  for (const [k, v] of Object.entries(d || {})) {
    if (typeof v === 'number') out[k] = dim(v);
    else if (v && typeof v.plan === 'number') out[k] = { plan: v.plan, val: v.val ?? null, at: v.at ?? null };
  }
  return out;
}
function hasMeasure(it) {
  if (Object.values(it.dims || {}).some(isMeasured)) return true;
  return (it.features || []).some((f) => Object.values(f.dims || {}).some(isMeasured));
}
// Fields that move an item. An update leaves them alone on anything that has field measurements.
const GEOMETRY = { room: ['anchor', 'edges'], opening: ['wall'], structure: ['wall'], feature: ['edge'] };

export function applyUpdate(p, u) {
  const errs = validateUpdate(u);
  if (errs.length) throw new Error(errs.join('\n'));
  const applied = [], skipped = [];
  const ok = (m) => applied.push(m), skip = (m) => skipped.push(m);
  p.appliedUpdates = p.appliedUpdates || [];
  p.rulers = p.rulers || [];
  p.circuits = p.circuits || [];
  ensureLists(p);
  const placed = new Set(), reshaped = new Set();
  followRooms(p, () => {
    for (const o of u.ops) {
      try {
        if (o.op === 'add' && o.collection === 'lists') {
          // list lines: { id?, space, parent?, after?, text, tag, qty, cost, links, images, ref, done }
          if (o.item.id && getItem(p, 'li:' + o.item.id)) { skip(`List item ${o.item.id} already exists`); continue; }
          if (o.item.parent && !getItem(p, 'li:' + o.item.parent)) { skip(`No list item ${o.item.parent} to nest under`); continue; }
          const known = new Set(spaces(p).map((x) => x.id));
          const space = known.has(o.item.space) ? o.item.space : 'house';
          const it = insertItem(p, o.item, { parent: o.item.parent || null, space, after: o.item.after || null });
          ok(`Added to list: ${it.text.slice(0, 60)}${o.item.space && space !== o.item.space ? ` (no space ${o.item.space}, put in Whole house)` : ''}`);
          continue;
        }
        if (o.op === 'add') {
          const list = p[o.collection];
          const i = list.findIndex((x) => x.id === o.item.id);
          if (i >= 0 && !o.replace) { skip(`${o.item.id} already exists`); continue; }
          let item = JSON.parse(JSON.stringify(o.item));
          if (o.collection === 'objects') {
            placed.add(item.id);
            if (item.pinned == null) item.pinned = true; // items from the plan start pinned in place
            item = newObject(p, item);
            if (item.track) { const dd = item.dims; item.dims = null; makeTracked(p, item); if (dd) Object.assign(item.dims, normDims(dd)); }
          } else if (o.collection === 'rulers') {
            item = Object.assign({ kind: 'ruler', name: '', view: 'plan', ctx: null, hidden: false }, item);
            if (!item.pts && item.a && item.b) { item.pts = [item.a, item.b]; delete item.a; delete item.b; }
            if (!Array.isArray(item.pts) || item.pts.length < 2) { skip(`${item.id} needs at least two points`); continue; }
          } else if (o.collection === 'circuits') {
            item = Object.assign({ name: 'Circuit ' + item.id, amps: 15, volts: 120, poles: 1, gfci: false, afci: false, slot: '', note: '', confirmed: false }, item, { id: String(item.id), kind: 'circuit' });
          } else if (o.collection === 'finishes') {
            item = Object.assign({ name: item.id, hex: '#999999', type: 'paint', brand: '', code: '', sheen: '', note: '', confirmed: false }, item);
          } else {
            item.kind = { openings: 'opening', structures: 'structure', rooms: 'room' }[o.collection];
            item.dims = normDims(item.dims);
            item.locked = false;
            if (o.collection === 'rooms') { item.features = (item.features || []).map((f) => ({ kind: 'feature', locked: false, ...f, dims: normDims(f.dims) })); item.finish = item.finish || { walls: 'f:wall', ceiling: 'f:ceiling', floor: 'f:carpet', trim: 'f:trimint' }; }
          }
          if (i >= 0) {
            const old = list[i];
            if (old.locked || (o.collection === 'circuits' && old.confirmed)) { skip(`${o.item.id} is ${old.locked ? 'locked' : 'confirmed at the panel'}`); continue; }
            if (hasMeasure(old) && !o.force) { skip(`${old.name || old.id} has measurements, so it was not replaced`); continue; }
            // keep the owner's colors unless the update sets them
            if (!o.item.finish && old.finish) item.finish = old.finish;
            if (o.collection === 'rooms') {
              if (old.edges && item.edges && old.edges.length === item.edges.length) item.edges.forEach((e, k) => { if (e.finish == null && old.edges[k].finish != null) e.finish = old.edges[k].finish; });
              for (const f of item.features || []) { const of = (old.features || []).find((x) => x.id === f.id); if (of && !(o.item.features || []).find((x) => x.id === f.id && x.finish) && of.finish) f.finish = of.finish; }
            }
            if (o.collection === 'objects' && !('color' in o.item) && old.color) item.color = old.color;
            if (o.collection === 'rooms') reshaped.add(item.id);
            list[i] = item; ok(`Replaced ${item.name || item.id}`);
          }
          else { list.push(item); ok(`Added ${item.name || item.id}`); }
        } else if (o.op === 'addFeature') {
          const room = p.rooms.find((r) => r.id === o.room);
          if (!room) { skip(`No room ${o.room}`); continue; }
          if (featureRoom(p, o.item.id)) { skip(`${o.item.id} already exists`); continue; }
          room.features.push({ kind: 'feature', type: 'door', locked: false, finish: { door: 'f:door', trim: 'f:trimint' }, ...o.item, dims: normDims(o.item.dims) });
          ok(`Added ${o.item.name || o.item.id} to ${room.name}`);
        } else if (o.op === 'update') {
          const it = getItem(p, o.ref);
          if (!it) { skip(`No item ${o.ref}`); continue; }
          if (it.locked) { skip(`${it.name} is locked`); continue; }
          if (it.kind === 'circuit' && it.confirmed && !o.force) { skip(`${it.name}: confirmed at the panel, kept`); continue; }
          const geo = GEOMETRY[it.kind] || [];
          const held = hasMeasure(it) && !o.force ? Object.keys(o.set || {}).filter((k) => geo.includes(k)) : [];
          if (held.length) skip(`${it.name || it.id}: kept its shape (${held.join(', ')}) because it has measurements`);
          // "when": change a field only if it still has the value the update expects (the owner has not changed it)
          const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
          // already as the update has it (an earlier update brought it there): nothing to do
          if (Object.keys(o.set || {}).length && Object.entries(o.set).every(([k, v]) => same(it[k], v))) continue;
          const kept = Object.keys(o.when || {}).filter((k) => k in (o.set || {}) && !same(it[k], o.when[k]) && !same(it[k], o.set[k]));
          if (kept.includes('x') !== kept.includes('y') && 'x' in (o.set || {}) && 'y' in (o.set || {})) kept.push(kept.includes('x') ? 'y' : 'x');
          if (kept.length) { skip(`${it.name || it.id}: kept your ${kept.includes('x') ? 'position' : ''}${kept.filter((k) => k !== 'x' && k !== 'y').map((k, n) => (n || kept.includes('x') ? ', ' : '') + k).join('')}`); held.push(...kept); }
          for (const [k, v] of Object.entries(o.set || {})) {
            if (PROTECTED.has(k) || held.includes(k)) continue;
            // room walls: keep each wall's own paint color
            if (k === 'edges' && it.kind === 'room' && Array.isArray(v)) it.edges = v.map((e, n) => Object.assign({}, it.edges[n] && it.edges[n].finish != null ? { finish: it.edges[n].finish } : {}, e));
            else it[k] = v;
            if (it.kind === 'object' && (k === 'x' || k === 'y')) placed.add(it.id);
            if (it.kind === 'room' && (k === 'anchor' || k === 'edges')) reshaped.add(it.id);
          }
          if (it.kind === 'object') syncObjDims(p, it);
          if (o.ref.startsWith('li:')) touchItem(it);
          ok(`Updated ${it.name || it.text || it.id}`);
        } else if (o.op === 'setPlan') {
          const it = getItem(p, o.ref);
          if (!it || !it.dims) { skip(`No item ${o.ref}`); continue; }
          if (!it.dims[o.key]) it.dims[o.key] = dim(o.plan);
          else it.dims[o.key].plan = o.plan;
          if (it.kind === 'object' && !isMeasured(it.dims[o.key]) && ['w', 'd', 'h', 'z'].includes(o.key)) { it[o.key] = o.plan; syncObjDims(p, it); }
          ok(`Plan ${it.name || it.id} ${o.key}`);
        } else if (o.op === 'measure') {
          const it = getItem(p, o.ref);
          if (!it || !it.dims || !it.dims[o.key]) { skip(`No measurement ${o.ref} ${o.key}`); continue; }
          if (it.locked) { skip(`${it.name} is locked`); continue; }
          const d = it.dims[o.key];
          if (d.val != null && !o.force) { skip(`${it.name || it.id} ${o.key} is already measured`); continue; }
          d.val = o.val; d.at = new Date().toISOString(); d.note = o.note || 'From design update ' + u.id;
          ok(`Measured ${it.name || it.id} ${o.key}`);
        } else if (o.op === 'remove') {
          const it = getItem(p, o.ref);
          if (!it) { skip(`No item ${o.ref}`); continue; }
          if (it.locked || (hasMeasure(it) && !o.force)) { skip(`${it.name || it.id} has measurements or is locked`); continue; }
          if (o.ref.startsWith('li:')) { removeItem(p, it.id); ok(`Removed list item ${it.text.slice(0, 40)}`); continue; }
          if (it.kind === 'feature') { const r = featureRoom(p, it.id); r.features = r.features.filter((f) => f !== it); }
          else if (it.kind === 'house') { skip('The house cannot be removed'); continue; }
          else { const col = { opening: 'openings', structure: 'structures', room: 'rooms', object: 'objects', ruler: 'rulers', circuit: 'circuits' }[it.kind]; p[col] = p[col].filter((x) => x !== it); }
          ok(`Removed ${it.name || it.id}`);
        } else if (o.op === 'assign') {
          const it = getItem(p, o.ref);
          if (!it) { skip(`No item ${o.ref}`); continue; }
          if (o.edge != null && it.kind === 'room') { it.edges[o.edge].finish = o.value; }
          else setSurface(p, it, o.surface, o.value);
          ok(`Color ${it.name || it.id} ${o.surface}`);
        } else if (o.op === 'setFinish') {
          const f = p.finishes.find((x) => x.id === o.id);
          if (!f) { p.finishes.push(Object.assign({ id: o.id, name: o.id, hex: '#999999', type: 'paint', brand: '', code: '', sheen: '', note: '', confirmed: false }, o.set)); ok(`Added finish ${o.id}`); }
          else { Object.assign(f, o.set, { id: f.id }); ok(`Updated finish ${f.name}`); }
        } else if (o.op === 'note') {
          p.meta.notes = p.meta.notes || [];
          p.meta.notes.push({ at: new Date().toISOString(), text: o.text || '', from: u.id });
          ok('Added a note');
        }
      } catch (e) { skip(`${o.op}: ${e.message}`); }
    }
  }, { skip: placed, skipRooms: reshaped });
  if (!p.appliedUpdates.includes(u.id)) p.appliedUpdates.push(u.id);
  touch(p);
  return { applied, skipped };
}
