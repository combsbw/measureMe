// Design update packages: small JSON change sets that add or adjust plan data
// without ever overwriting what was measured on site. Pure module (runs in Node).
import { getItem, featureRoom, newObject, makeTracked, syncObjDims, setSurface, touch, dim, isMeasured, followRooms } from './model.js';

export const UPDATE_SCHEMA = 'measureme-update/1';
const COLLECTIONS = ['objects', 'openings', 'structures', 'rooms', 'finishes', 'rulers'];
const OPS = ['add', 'addFeature', 'update', 'setPlan', 'measure', 'remove', 'assign', 'setFinish', 'note'];
const PROTECTED = new Set(['id', 'kind', 'dims', 'locked', 'lockedAt']);

export function validateUpdate(u) {
  const errs = [];
  if (!u || typeof u !== 'object') return ['Not a JSON object'];
  if (u.schema !== UPDATE_SCHEMA) errs.push(`schema must be "${UPDATE_SCHEMA}"`);
  if (!u.id || typeof u.id !== 'string') errs.push('id is required');
  if (!Array.isArray(u.ops) || !u.ops.length) errs.push('ops must be a non-empty array');
  (u.ops || []).forEach((o, i) => {
    const at = `ops[${i}]`;
    if (!OPS.includes(o.op)) { errs.push(`${at}: unknown op "${o.op}"`); return; }
    if (o.op === 'add') {
      if (!COLLECTIONS.includes(o.collection)) errs.push(`${at}: collection must be one of ${COLLECTIONS.join(', ')}`);
      if (!o.item || !o.item.id) errs.push(`${at}: item.id is required`);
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
function hasMeasure(it) { return Object.values(it.dims || {}).some(isMeasured); }

export function applyUpdate(p, u) {
  const errs = validateUpdate(u);
  if (errs.length) throw new Error(errs.join('\n'));
  const applied = [], skipped = [];
  const ok = (m) => applied.push(m), skip = (m) => skipped.push(m);
  p.appliedUpdates = p.appliedUpdates || [];
  p.rulers = p.rulers || [];
  followRooms(p, () => {
    for (const o of u.ops) {
      try {
        if (o.op === 'add') {
          const list = p[o.collection];
          const i = list.findIndex((x) => x.id === o.item.id);
          if (i >= 0 && !o.replace) { skip(`${o.item.id} already exists`); continue; }
          let item = JSON.parse(JSON.stringify(o.item));
          if (o.collection === 'objects') {
            item = newObject(p, item);
            if (item.track) { const dd = item.dims; item.dims = null; makeTracked(p, item); if (dd) Object.assign(item.dims, normDims(dd)); }
          } else if (o.collection === 'rulers') {
            item = Object.assign({ kind: 'ruler', name: '', view: 'plan', ctx: null, hidden: false }, item);
            if (!item.pts && item.a && item.b) { item.pts = [item.a, item.b]; delete item.a; delete item.b; }
            if (!Array.isArray(item.pts) || item.pts.length < 2) { skip(`${item.id} needs at least two points`); continue; }
          } else if (o.collection === 'finishes') {
            item = Object.assign({ name: item.id, hex: '#999999', type: 'paint', brand: '', code: '', sheen: '', note: '', confirmed: false }, item);
          } else {
            item.kind = { openings: 'opening', structures: 'structure', rooms: 'room' }[o.collection];
            item.dims = normDims(item.dims);
            item.locked = false;
            if (o.collection === 'rooms') { item.features = (item.features || []).map((f) => ({ kind: 'feature', locked: false, ...f, dims: normDims(f.dims) })); item.finish = item.finish || { walls: 'f:wall', ceiling: 'f:ceiling', floor: 'f:carpet', trim: 'f:trimint' }; }
          }
          if (i >= 0) { if (list[i].locked) { skip(`${o.item.id} is locked`); continue; } list[i] = item; ok(`Replaced ${item.name || item.id}`); }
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
          for (const [k, v] of Object.entries(o.set || {})) if (!PROTECTED.has(k)) it[k] = v;
          if (it.kind === 'object') syncObjDims(p, it);
          ok(`Updated ${it.name || it.id}`);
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
          if (it.kind === 'feature') { const r = featureRoom(p, it.id); r.features = r.features.filter((f) => f !== it); }
          else if (it.kind === 'house') { skip('The house cannot be removed'); continue; }
          else { const col = { opening: 'openings', structure: 'structures', room: 'rooms', object: 'objects', ruler: 'rulers' }[it.kind]; p[col] = p[col].filter((x) => x !== it); }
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
  });
  if (!p.appliedUpdates.includes(u.id)) p.appliedUpdates.push(u.id);
  touch(p);
  return { applied, skipped };
}
