// Turns the difference between two seed files into a design update, so a refinement of the
// starting plan reaches projects that are already in use. Measured values and locked items are
// never touched (the app enforces it), and fields the owner changed (names, colors, positions)
// are only changed where they still hold the old plan value.
// Run: node tools/seed-diff.mjs <old-seed.json> <new-seed.json> <update-id> "<title>" "<summary>" > updates/<id>.json
import { readFileSync } from 'node:fs';

const [oldF, newF, id, title, summary] = process.argv.slice(2);
if (!oldF || !newF || !id) { console.error('usage: node tools/seed-diff.mjs old.json new.json id "title" "summary"'); process.exit(1); }
const O = JSON.parse(readFileSync(oldF)), N = JSON.parse(readFileSync(newF));
const ops = [];
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const plan = (d) => (d && typeof d.plan === 'number' ? d.plan : null);
function dimOps(ref, od, nd, skip = []) {
  for (const [k, d] of Object.entries(nd || {})) {
    if (skip.includes(k)) continue;
    if (!od || !od[k] || plan(od[k]) !== plan(d)) ops.push({ op: 'setPlan', ref, key: k, plan: plan(d) });
  }
}
// plain fields: set them; "owner" fields only where they still hold the old value
function fieldOps(ref, oi, ni, fields, owner) {
  const set = {}, when = {};
  for (const k of fields) {
    if (eq(oi[k], ni[k])) continue;
    set[k] = ni[k];
    if (owner.includes(k)) when[k] = oi[k] ?? null;
  }
  if (Object.keys(set).length) ops.push(Object.keys(when).length ? { op: 'update', ref, set, when } : { op: 'update', ref, set });
}

// house: plan dims and the entry
dimOps('house', O.house.dims, N.house.dims);
fieldOps('house', O.house, N.house, ['entry', 'roof', 'siding'], []);

// finishes: add new ones only (existing ones may have been edited)
for (const f of N.finishes) if (!O.finishes.find((x) => x.id === f.id)) { const { id: fid, ...set } = f; ops.push({ op: 'setFinish', id: fid, set }); }

// openings
for (const o of N.openings) {
  const old = O.openings.find((x) => x.id === o.id);
  if (!old) { const { finish, ...item } = o; ops.push({ op: 'add', collection: 'openings', item: { ...item, finish } }); continue; }
  fieldOps('op:' + o.id, old, o, ['tag', 'spec', 'type', 'room', 'name'], ['name']);
  dimOps('op:' + o.id, old.dims, o.dims, ['opW', 'opH', 'inW', 'inH']); // covering sizes follow the opening and trim on their own
}
for (const o of O.openings) if (!N.openings.find((x) => x.id === o.id)) ops.push({ op: 'remove', ref: 'op:' + o.id });

// rooms: same wall count, adjust in place; different, replace (skipped if measured)
const feats = (P) => new Map(P.rooms.flatMap((r) => r.features.map((f) => [f.id, { f, room: r.id }])));
const OF = feats(O), NF = feats(N);
for (const r of N.rooms) {
  const old = O.rooms.find((x) => x.id === r.id);
  const plainEdges = (es) => es.map((e) => ({ dir: e.dir, type: e.type }));
  if (!old) { const { finish, ...item } = r; ops.push({ op: 'add', collection: 'rooms', item }); continue; }
  if (old.edges.length !== r.edges.length) {
    const { finish, ...item } = r;
    item.edges = plainEdges(r.edges);
    item.features = r.features.map(({ finish: ff, ...f }) => f);
    ops.push({ op: 'add', collection: 'rooms', replace: true, item });
    continue;
  }
  const geo = {};
  if (!eq(old.anchor, r.anchor)) geo.anchor = r.anchor;
  if (!eq(plainEdges(old.edges), plainEdges(r.edges))) geo.edges = plainEdges(r.edges);
  if (!eq(old.lp, r.lp)) geo.lp = r.lp;
  if (Object.keys(geo).length) ops.push({ op: 'update', ref: 'rm:' + r.id, set: geo });
  fieldOps('rm:' + r.id, old, r, ['name', 'tiny'], ['name']);
  dimOps('rm:' + r.id, old.dims, r.dims);
}
// interior doors in rooms that were adjusted in place
const replaced = new Set(ops.filter((o) => o.op === 'add' && o.collection === 'rooms').map((o) => o.item.id));
for (const [fid, { f, room }] of NF) {
  if (replaced.has(room)) continue;
  const old = OF.get(fid);
  if (!old || (old.room !== room && !replaced.has(old.room))) {
    if (old) ops.push({ op: 'remove', ref: 'ft:' + fid });
    const { finish, ...item } = f;
    ops.push({ op: 'addFeature', room, item: { ...item, finish } });
    continue;
  }
  if (old.room !== room) continue;
  fieldOps('ft:' + fid, old.f, f, ['type', 'edge', 'name'], ['name']);
  dimOps('ft:' + fid, old.f.dims, f.dims);
}

// objects
const GEOM = ['x', 'y', 'rot'];
for (const o of N.objects) {
  const old = O.objects.find((x) => x.id === o.id);
  if (!old) {
    const item = { ...o };
    if (item.dims) item.dims = Object.fromEntries(Object.entries(item.dims).map(([k, d]) => [k, d.plan]));
    ops.push({ op: 'add', collection: 'objects', item });
    continue;
  }
  const ref = 'ob:' + o.id;
  // where it sits: only if it is still where the old plan put it
  const set = {}, when = {};
  for (const k of GEOM) if (!eq(old[k] ?? 0, o[k] ?? 0)) { set[k] = o[k] ?? 0; }
  if (Object.keys(set).length) { for (const k of GEOM) { set[k] = o[k] ?? 0; when[k] = old[k] ?? 0; } ops.push({ op: 'update', ref, set, when }); }
  fieldOps(ref, old, o, ['name', 'cat', 'color', 'top', 'note', 'room'], ['name', 'color', 'top', 'note']);
  if (o.dims) dimOps(ref, old.dims, o.dims, ['offL', 'offB']);
  else fieldOps(ref, old, o, ['w', 'd', 'h', 'z'], []);
}

const notes = (N.meta && N.meta.note) || '';
const upd = { schema: 'measureme-update/1', id, title: title || id, summary: summary || '', date: id.slice(0, 10), ops };
if (notes) ops.push({ op: 'note', text: notes });
process.stdout.write(JSON.stringify(upd, null, 1) + '\n');
console.error(`${ops.length} ops: ` + Object.entries(ops.reduce((c, o) => ((c[o.op] = (c[o.op] || 0) + 1), c), {})).map(([k, v]) => `${v} ${k}`).join(', '));
