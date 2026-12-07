// Builds data/seed.json from the floor-plan readings (Giant Sequoia, ING762G, quote 42843),
// refined Dec 2026 from the Clayton production drawings for serial 45694 / run 8670:
// 1-A4 production plan, 1-A3 approval plan, 5-A and 5-B kitchen, 7-A lavy, 9-A utility, 10-B mantel.
// Every dimension starts as a plan value with no measurement (unverified).
// Run: node tools/build-seed.mjs
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { applyUpdate } from '../js/updates.js';
import { roomGeom, houseM, polyArea, pointInPoly, dim } from '../js/model.js';

const L = 912, D = 360, EXT = 6.5, INT = 2;
const r16 = (v) => Math.round(v * 16) / 16;

/* ---------- exterior openings (plan readings, inches) ---------- */
const SPEC = {
  'W-21': { w: 36, h: 80, sill: 16, t: '36 x 80, vertical slider' },
  'W-23': { w: 36, h: 10, sill: 86, t: '36 x 10, fixed (high)' },
  'W-28': { w: 30, h: 80, sill: 16, t: '30 x 80, vertical slider' },
  'W-9': { w: 96, h: 58, sill: 38, t: '96 x 58, horizontal slider (XOX)' },
  'W-19': { w: 24, h: 36, sill: 60, t: 'Obscure glass. 24 wide on the production plan; height not shown' },
};
const W = (id, wall, code, room, c) => ({ id, wall, type: 'window', tag: code, room, c, ...SPEC[code] });
const Dr = (id, wall, type, tag, name, room, spec, w, c) => ({ id, wall, type, tag, name, room, spec, w, h: 80, sill: 0, c, t: spec });
// Centers along each wall from its first corner (back and front from the left end, ends from the back wall).
// Back and front: running dimensions on 1-A4, taken from the far corner's outside face.
// Ends: dimensions on 1-A4 are taken from the inside face of the back or front wall (6 1/2" in).
const OPS = [
  W('B1', 'back', 'W-23', 'Primary bath', 59), W('B2', 'back', 'W-23', 'Walk-in wardrobe', 157.25), W('B3', 'back', 'W-9', 'Kitchen', 318.5),
  Dr('B4', 'back', 'slider', 'SGD', 'Dining slider', 'Dining', '6\'-0" sliding glass door, low-E', 72, 442),
  W('B5', 'back', 'W-21', 'Bedroom 3', 553.25), W('B6', 'back', 'W-21', 'Bedroom 3', 593.75), W('B7', 'back', 'W-23', 'Bath 2', 667.25),
  W('B8', 'back', 'W-23', 'Utility', 797), W('B9', 'back', 'W-23', 'Utility', 839.5),
  Dr('R1', 'right', 'door', 'Back', 'Back door', 'Utility', 'GW4 half-lite. About 34 wide on the production plan; confirm', 34, 32.5),
  W('R2', 'right', 'W-21', 'Family room', 149), W('R3', 'right', 'W-21', 'Family room', 201), W('R4', 'right', 'W-21', 'Family room', 253.5), W('R5', 'right', 'W-21', 'Family room', 306),
  W('F1', 'front', 'W-21', 'Primary bedroom', 65.75), W('F2', 'front', 'W-21', 'Primary bedroom', 104.25), W('F3', 'front', 'W-21', 'Primary bedroom', 143.75),
  W('F4', 'front', 'W-21', 'Living room', 249), W('F5', 'front', 'W-21', 'Living room', 288.5), W('F6', 'front', 'W-21', 'Living room', 328),
  Dr('F7', 'front', 'door', 'Front', 'Front door', 'Entry', 'GW20 fiberglass with deadbolt. Width not on quote', 36, 416.5),
  W('F8', 'front', 'W-21', 'Den', 487.5), W('F9', 'front', 'W-21', 'Den', 527), W('F10', 'front', 'W-21', 'Bedroom 2', 646.25), W('F11', 'front', 'W-21', 'Bedroom 2', 685.75),
  W('F12', 'front', 'W-21', 'Family room', 756), W('F13', 'front', 'W-21', 'Family room', 884.5),
  W('L1', 'left', 'W-19', 'Primary bath', 74.5), W('L2', 'left', 'W-28', 'Primary bedroom', 205.5),
  Dr('L3', 'left', 'slider', 'SGD', 'Primary bedroom slider', 'Primary bedroom', '6\'-0" sliding glass door, low-E', 72, 268.5),
  W('L4', 'left', 'W-28', 'Primary bedroom', 332),
];
const TRIM = { caseW: 2, caseHead: 3.5, caseT: 0.5, baseH: 3.5, baseT: 0.5 };
const wallLen = (w) => (w === 'back' || w === 'front' ? L : D);
const openings = OPS.map((o) => {
  const s = o.c - o.w / 2, len = wallLen(o.wall);
  const dims = { fromA: dim(r16(s)), width: dim(o.w), fromB: dim(r16(len - s - o.w)), height: dim(o.h) };
  if (o.type === 'window') dims.sill = dim(o.sill);
  // covering sizes: inside opening, and outside of the flat casing (2" sides and bottom, 3 1/2" head)
  Object.assign(dims, { opW: dim(o.w), opH: dim(o.h), inW: dim(o.w + 2 * TRIM.caseW), inH: dim(o.h + TRIM.caseHead + (o.type === 'window' ? TRIM.caseW : 0)) });
  const name = o.name || `${o.room} window ${o.id}`;
  const finish = o.type === 'window'
    ? { frame: 'f:winframe', trim: 'f:trimint', glass: 'f:glass' }
    : { door: o.type === 'slider' ? 'f:winframe' : 'f:extdoor', frame: 'f:winframe' };
  return { id: o.id, kind: 'opening', type: o.type, wall: o.wall, tag: o.tag, name, room: o.room, spec: o.t, dims, finish, locked: false };
});

/* ---------- outdoor concrete and covers ----------
   Left out for now at the owner's request. Patios, porches, steps and awnings
   come later as a design update (see docs/SCHEMA.md, collection "structures"). */
const structures = [];

/* ---------- interior plan polygons (wall lines as drawn) ---------- */
const IR = [
  { id: 'pb', name: 'Primary bath', poly: [[0, 0], [90, 0], [90, 98], [118, 98], [118, 180], [0, 180]], lp: [56, 128] },
  { id: 'tr', name: 'Toilet room', poly: [[118, 98], [152, 98], [152, 180], [118, 180]], tiny: true },
  { id: 'wic', name: 'Walk-in wardrobe', poly: [[90, 0], [191, 0], [191, 98], [118, 98], [118, 70], [90, 70]], lp: [148, 45] },
  { id: 'hp', name: 'Hidden pantry', poly: [[152, 98], [191, 98], [191, 180], [152, 180]], tiny: true },
  // kitchen corner: 45 degree wall behind the range run, meeting the back wall's inside face 55'-3 3/8" from B
  { id: 'kit', name: 'Kitchen', poly: [[255.125, 0], [368, 0], [368, 180], [195, 180], [195, 60.125]], lp: [300, 150] },
  { id: 'din', name: 'Dining room', poly: [[368, 0], [510, 0], [510, 144], [439, 144], [439, 180], [368, 180]], lp: [440, 70] },
  { id: 'b3', name: 'Bedroom 3', poly: [[510, 0], [635, 0], [635, 120], [610, 120], [610, 144], [510, 144]], lp: [572, 70] },
  { id: 'b3w', name: 'Bed 3 wardrobe', poly: [[541, 144], [609, 144], [574, 180], [541, 180]], tiny: true },
  { id: 'coat', name: 'Coat closet', poly: [[439, 144], [481, 144], [481, 180], [439, 180]], tiny: true },
  { id: 'fau', name: 'Furnace and water heater', poly: [[481, 144], [541, 144], [541, 180], [481, 180]], tiny: true },
  { id: 'b2a', name: 'Bath 2', poly: [[635, 0], [732, 0], [732, 120], [635, 120]], lp: [684, 70] },
  { id: 'ut', name: 'Utility', poly: [[732, 0], [912, 0], [912, 120], [732, 120]], lp: [822, 70] },
  { id: 'pbr', name: 'Primary bedroom', poly: [[0, 180], [204, 180], [204, 360], [0, 360]], lp: [102, 270] },
  { id: 'liv', name: 'Living room', poly: [[204, 180], [439, 180], [439, 271], [393, 271], [393, 360], [204, 360]], lp: [300, 270] },
  { id: 'ent', name: 'Entry', poly: [[393, 271], [439, 271], [439, 360], [393, 360]], lp: [416, 318] },
  { id: 'hall', name: 'Hall', poly: [[439, 180], [574, 180], [610, 144], [610, 120], [732, 120], [732, 180], [650, 180], [636, 193], [636, 230], [602, 230], [469, 230], [439, 260]], lp: [548, 205] },
  { id: 'den', name: 'Den', poly: [[439, 260], [469, 230], [571, 230], [571, 360], [439, 360]], lp: [510, 300] },
  { id: 'b2c', name: 'Bed 2 closet', poly: [[571, 230], [598, 230], [598, 360], [571, 360]], tiny: true },
  { id: 'b2', name: 'Bedroom 2', poly: [[598, 230], [732, 230], [732, 360], [598, 360]], lp: [665, 300] },
  { id: 'b2b', name: 'Half bath', poly: [[636, 193], [650, 180], [732, 180], [732, 229], [636, 229]], lp: [690, 208] },
  { id: 'fam', name: 'Family room', poly: [[732, 120], [912, 120], [912, 360], [732, 360]], lp: [822, 250] },
];
const IWALLS = [
  { p: [[90, 0], [90, 70]] }, { p: [[118, 98], [191, 98]] }, { p: [[118, 98], [118, 180]] }, { p: [[152, 98], [152, 180]] },
  // one partition from the back wall to the marriage line: wardrobe and pantry face at 191, kitchen face at 195
  { p: [[255.125, 0], [195, 60.125], [195, 180]], chase: true }, { p: [[191, 0], [191, 180]], chase: true },
  { p: [[0, 180], [47, 180]] }, { p: [[98, 180], [166, 180]] }, { p: [[198, 180], [224, 180]] }, { p: [[204, 213], [204, 360]] },
  { p: [[439, 144], [609, 144], [574, 180], [439, 180]] }, { p: [[481, 144], [481, 180]] }, { p: [[541, 144], [541, 180]] },
  { p: [[510, 0], [510, 144]] }, { p: [[635, 0], [635, 120]] }, { p: [[610, 120], [635, 120]] }, { p: [[635, 120], [732, 120]] },
  { p: [[732, 0], [732, 122]] }, { p: [[732, 120], [912, 120]] }, { p: [[439, 260], [469, 230], [602, 230]] }, { p: [[439, 260], [439, 360]] },
  { p: [[571, 230], [571, 360]] }, { p: [[598, 230], [598, 360]] }, { p: [[634, 230], [732, 230]] }, { p: [[636, 193], [650, 180], [732, 180]] },
  { p: [[636, 193], [636, 229]] }, { p: [[732, 180], [732, 360]] },
];
const IDOORS = [
  { id: 'D1', name: 'Primary bath double doors', type: 'double', axis: 'h', fixed: 180, c: 70, w: 46 },
  { id: 'D2', name: 'Primary bedroom door', type: 'door', axis: 'v', fixed: 204, c: 197, w: 32 },
  { id: 'D3', name: 'Walk-in wardrobe door', type: 'door', axis: 'h', fixed: 70, c: 104, w: 28 },
  { id: 'D4', name: 'Toilet room pocket door', type: 'pocket', axis: 'v', fixed: 118, c: 137, w: 30 },
  // looks like a tall cabinet from the kitchen: four 16 x 49 doors, 98 tall (sheet 5-A)
  { id: 'D5', name: 'Hidden pantry door', type: 'door', axis: 'v', fixed: 193, c: 157, w: 31, h: 98 },
  { id: 'D6', name: 'Bedroom 3 French doors', type: 'double', axis: 'v', fixed: 510, c: 74, w: 72 },
  { id: 'D7', name: 'Bed 3 wardrobe door', type: 'door', axis: 'h', fixed: 144, c: 572, w: 36 },
  { id: 'D8', name: 'Bedroom 3 door', type: 'door', axis: 'v', fixed: 610, c: 132, w: 24 },
  { id: 'D9', name: 'Bath 2 hall door', type: 'door', axis: 'h', fixed: 120, c: 676, w: 32 },
  { id: 'D10', name: 'Bath 2 utility door', type: 'door', axis: 'v', fixed: 732, c: 60, w: 38 },
  { id: 'D11', name: 'Utility door', type: 'door', axis: 'h', fixed: 120, c: 751, w: 30 },
  { id: 'D12', name: 'Den double doors', type: 'double', axis: 'v', fixed: 439, c: 302, w: 56 },
  { id: 'D13', name: 'Bedroom 2 door', type: 'door', axis: 'h', fixed: 230, c: 618, w: 32 },
  { id: 'D14', name: 'Bed 2 bath door', type: 'door', axis: 'v', fixed: 636, c: 212, w: 30 },
  { id: 'D15', name: 'Bedroom 2 closet sliders', type: 'slider', axis: 'v', fixed: 598, c: 296, w: 61 },
  { id: 'D16', name: 'Coat closet door', type: 'door', axis: 'h', fixed: 180, c: 460, w: 36 },
  { id: 'D17', name: 'Furnace closet doors', type: 'double', axis: 'h', fixed: 180, c: 511, w: 50 },
];
const LINO = new Set(['din', 'ent', 'kit', 'hp', 'pb', 'tr', 'b2a', 'b2b', 'ut']);

/* ---------- geometry helpers ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len2 = (a) => Math.hypot(a[0], a[1]);
const unit = (a) => { const l = len2(a); return [a[0] / l, a[1] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const segs = (poly) => poly.map((a, i) => [a, poly[(i + 1) % poly.length]]);
const CORNERS = { A: [0, 0], B: [L, 0], C: [L, D], D: [0, D] };

function overlapOnLine(a, b, s0, s1, tol, angTol = 0.03) {
  const u = unit(sub(b, a));
  const v = unit(sub(s1, s0));
  if (Math.abs(cross(u, v)) > angTol) return 0;
  if (Math.abs(cross(sub(s0, a), u)) > tol) return 0;
  const L0 = len2(sub(b, a));
  let t0 = dot(sub(s0, a), u), t1 = dot(sub(s1, a), u);
  if (t0 > t1) [t0, t1] = [t1, t0];
  return Math.max(0, Math.min(L0, t1) - Math.max(0, t0));
}
function classify(a, b) {
  const L0 = len2(sub(b, a));
  const onBoundary = [[[0, 0], [L, 0]], [[L, 0], [L, D]], [[0, D], [L, D]], [[0, 0], [0, D]]]
    .reduce((m, [s0, s1]) => Math.max(m, overlapOnLine(a, b, s0, s1, 0.5)), 0);
  if (onBoundary / L0 > 0.5) return { type: 'ext', inset: EXT };
  let cov = 0, chase = false;
  for (const w of IWALLS) for (const [s0, s1] of segs(w.p).slice(0, w.p.length - 1)) {
    const o = overlapOnLine(a, b, s0, s1, w.chase ? 7.5 : 2.5, w.chase ? 0.1 : 0.03);
    if (o > 0) { cov += o; if (w.chase) chase = true; }
  }
  if (cov / L0 > 0.4) return { type: 'int', inset: chase ? 0 : INT };
  return { type: 'open', inset: 0 };
}
function insetPoly(poly, d) {
  const n = poly.length;
  const A = polyArea(poly);
  const lines = segs(poly).map(([a, b], i) => {
    const u = unit(sub(b, a));
    const nrm = A > 0 ? [-u[1], u[0]] : [u[1], -u[0]];
    return { p: [a[0] + nrm[0] * d[i], a[1] + nrm[1] * d[i]], u };
  });
  return poly.map((_, i) => {
    const l1 = lines[(i - 1 + n) % n], l2 = lines[i];
    const den = cross(l1.u, l2.u);
    if (Math.abs(den) < 1e-9) return l2.p;
    const t = cross(sub(l2.p, l1.p), l2.u) / den;
    return [l1.p[0] + l1.u[0] * t, l1.p[1] + l1.u[1] * t];
  });
}

/* ---------- rooms ---------- */
const rooms = IR.map((r) => {
  // start at the vertex nearest a house corner, so the anchor is stable
  let best = 0, bestD = Infinity;
  r.poly.forEach((v, i) => { for (const c of Object.values(CORNERS)) { const dd = len2(sub(v, c)); if (dd < bestD) { bestD = dd; best = i; } } });
  const poly = r.poly.slice(best).concat(r.poly.slice(0, best));
  const cls = segs(poly).map(([a, b]) => classify(a, b));
  return { src: r, poly, cls };
});

// assign interior doors to the smallest room whose edge carries them
const features = new Map();
for (const d of IDOORS) {
  const ctr = d.axis === 'h' ? [d.c, d.fixed] : [d.fixed, d.c];
  let pick = null;
  for (const R of rooms) {
    segs(R.poly).forEach(([a, b], i) => {
      const u = unit(sub(b, a));
      if (d.axis === 'h' && Math.abs(u[1]) > 0.05) return;
      if (d.axis === 'v' && Math.abs(u[0]) > 0.05) return;
      if (Math.abs(cross(sub(ctr, a), u)) > 3) return;
      const t = dot(sub(ctr, a), u);
      if (t < 0 || t > len2(sub(b, a))) return;
      const area = Math.abs(polyArea(R.poly));
      if (!pick || area < pick.area) pick = { R, i, area };
    });
  }
  if (!pick) throw new Error('No room edge for ' + d.id);
  if (pick.R.cls[pick.i].type === 'open') pick.R.cls[pick.i] = { type: 'int', inset: INT };
  if (!features.has(pick.R.src.id)) features.set(pick.R.src.id, []);
  features.get(pick.R.src.id).push({ d, edge: pick.i, ctr });
}

const project = {
  schema: 'measureme/1',
  id: 'giant-sequoia',
  name: 'Giant Sequoia',
  meta: {
    model: 'Clayton Inspiration ING762G Giant Sequoia', size: "76' x 30' nominal", quote: '42843', serial: '45694', run: '8670',
    note: 'Plan values come from the floor plan, the quote and the Clayton production drawings (1-A3, 1-A4, 5-A, 5-B, 7-A, 9-A, 10-B). Every dimension starts unverified.',
    created: new Date().toISOString(), rev: 0,
  },
  settings: { tol: 0.25, grid: 0.5, snap: true, showRulers: true },
  house: {
    id: 'house', kind: 'house', name: 'House',
    dims: {
      back: dim(L), right: dim(D), front: dim(L), left: dim(D),
      sqA: dim(120), sqB: dim(120), sqC: dim(120), sqD: dim(120),
      diagAC: dim(r16(Math.hypot(L, D))), diagBD: dim(r16(Math.hypot(L, D))),
      floorH: dim(30), wallH: dim(112), extWall: dim(EXT),
      ...Object.fromEntries(Object.entries(TRIM).map(([k, v]) => [k, dim(v)])),
    },
    roof: { pitch: 2.57, eave: 0, overhang: 0 },
    // Accent area at the front door (quote 130082): 8' gable, flat columns, lap siding between, two coach lights.
    // dormer centerline 41'-4 3/4" from corner C on 1-A4
    entry: { door: 'F7', center: 415.25, width: 96, pitch: 9, column: 6, siding: 'lap', lights: 2 },
    siding: { body: 'vertical panel', grooveSpacing: 8 },
    finish: { body: 'f:onyx', trim: 'f:onyx', accent: 'f:onyx', roof: 'f:roof', skirting: 'f:skirt', lights: 'f:coach' },
    locked: false,
  },
  // design updates already folded into this starting plan (so new installs are not offered them)
  openings, structures, rooms: [], objects: [], finishes: [], rulers: [], appliedUpdates: ['2026-12-06-production-drawings'], circuits: [],
};

for (const R of rooms) {
  const inset = insetPoly(R.poly, R.cls.map((c) => c.inset));
  const edges = segs(inset).map(([a, b], i) => ({ dir: Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI * 1000) / 1000, type: R.cls[i].type }));
  const dims = {};
  segs(inset).forEach(([a, b], i) => { dims['e' + i] = dim(r16(len2(sub(b, a)))); });
  dims.h = dim(108);
  const v0 = inset[0];
  let cn = 'A', cd = Infinity;
  for (const [k, c] of Object.entries(CORNERS)) { const dd = len2(sub(v0, c)); if (dd < cd) { cd = dd; cn = k; } }
  const c = CORNERS[cn];
  const dx = v0[0] - c[0], dy = v0[1] - c[1];
  const ext = [Math.abs(Math.abs(dx) - EXT) < 0.6 ? Math.sign(dx) : 0, Math.abs(Math.abs(dy) - EXT) < 0.6 ? Math.sign(dy) : 0];
  const lino = LINO.has(R.src.id);
  const room = {
    id: R.src.id, kind: 'room', name: R.src.name, tiny: !!R.src.tiny,
    anchor: { c: cn, dx: r16(dx), dy: r16(dy), ext },
    lp: R.src.lp ? [r16(R.src.lp[0] - v0[0]), r16(R.src.lp[1] - v0[1])] : null,
    edges, dims,
    finish: { walls: 'f:wall', ceiling: 'f:ceiling', floor: lino ? 'f:lino' : 'f:carpet', trim: 'f:trimint' },
    features: [], locked: false,
  };
  project.rooms.push(room);
}

// place door features on the finished (inset) edges
const M = houseM(project);
for (const room of project.rooms) {
  const g = roomGeom(project, room, M);
  for (const { d, edge, ctr } of features.get(room.id) || []) {
    const e = g.edges[edge];
    const t = dot(sub(ctr, e.a), e.u);
    const s = Math.max(0, t - d.w / 2);
    room.features.push({
      id: d.id, kind: 'feature', type: d.type, name: d.name, edge,
      dims: { fromStart: dim(r16(s)), width: dim(d.w), fromEnd: dim(r16(Math.max(0, e.len - s - d.w))), height: dim(d.h || 80) },
      finish: { door: 'f:door', trim: 'f:trimint' }, locked: false,
    });
  }
}

/* ---------- finishes library (colors to confirm on site) ---------- */
const F = (id, name, hex, type, brand = '', code = '', note = '', sheen = '') => ({ id, name, brand, code, sheen, hex, type, note, confirmed: false });
project.finishes = [
  F('onyx', 'Onyx', '#2B2E33', 'paint', 'Factory exterior', '1011-7', 'Body, trim and accent per quote. Near-black charcoal in the Dec 2026 site photos. Match to a paint chip.'),
  F('roof', 'Charcoal shingle', '#4B4D50', 'roofing', 'GAF Timberline HDZ', '', 'Architectural shingle'),
  F('skirt', 'Skirting (choose)', '#5C5F62', 'material'),
  F('extdoor', 'White exterior doors', '#F2F2EE', 'paint', 'Factory', '', 'Front GW20 fiberglass and back GW4 half-lite. Both white in the site photos.'),
  F('coach', 'Black coach light', '#1C1C1C', 'fixture', '', '', 'Two at the front door'),
  F('winframe', 'White vinyl', '#F3F3F0', 'material', '', '', 'Window and slider frames'),
  F('glass', 'Window glass', '#9FC6DF', 'glass'),
  F('concrete', 'Concrete', '#BAB7AF', 'material'),
  F('wall', 'Interior wall paint (choose)', '#E8E5DE', 'paint', '', '', '', 'Eggshell'),
  F('ceiling', 'Ceiling white', '#F6F5F1', 'paint', '', '', '', 'Flat'),
  F('trimint', 'Interior trim', '#F2F1EC', 'paint', '', '', '', 'Semi-gloss'),
  F('door', 'Interior doors', '#F1EFE9', 'paint', '', '', '', 'Semi-gloss'),
  F('lino', 'Dusky Acorn', '#8B6E54', 'flooring', 'Lino', 'LX350', 'Dining, entry, kitchen, baths, utility'),
  F('carpet', 'Carpet (choose)', '#A49D93', 'flooring'),
  F('cab', 'Cabinets (choose)', '#E7E2D7', 'cabinet'),
  F('walnut', 'Walnut', '#5B3F2C', 'cabinet', '', '', 'Kitchen cabinets: "Walnut" handwritten on sheet 5-A. Drawer over door per order. Confirm on site.'),
  F('mirror', 'Mirror', '#CCDCE2', 'glass'),
  F('counter', 'Black Alicante', '#242426', 'counter', 'Laminate', '4926K-07', 'Kitchen and bath counters'),
  F('subway', 'Arctic White subway', '#F1F2EE', 'tile', '', '', 'Full-height kitchen backsplash'),
  F('ss', 'Stainless steel', '#B9BCBF', 'appliance', 'Samsung', '', 'Gourmet electric package'),
  F('laundry', 'Laundry (choose)', '#EFEFEC', 'appliance'),
  F('fixture', 'Fiberglass white', '#F4F4F1', 'fixture'),
  F('black', 'Matte black', '#232323', 'material'),
];

/* ---------- built-ins and fixtures (positions from the production drawings) ----------
   rot turns an item clockwise on the plan; its front faces +y at rot 0. Against a wall on the
   left of a room the front faces +x (rot 270); against a wall at the bottom of a room, rot 180. */
const CAB = 35.5; // base cabinet height on sheets 5-A, 7-A and 9-A (toe kick 4 1/2 + 31)
// kitchen corner wall: inside face from (248.625, 6.5) on the back wall to (195, 60.125) on the kitchen partition
const KA = [248.625, 6.5], KB = [195, 60.125];
const KM = [(KA[0] + KB[0]) / 2, (KA[1] + KB[1]) / 2], KU = [Math.SQRT1_2, -Math.SQRT1_2], KN = [Math.SQRT1_2, Math.SQRT1_2];
const onAngle = (along, out) => [r16(KM[0] + KU[0] * along + KN[0] * out), r16(KM[1] + KU[1] * along + KN[1] * out)];
const at = (pt) => ({ x: pt[0], y: pt[1] });
const fixtures = [
  // the first eleven keep their ids (fx1 to fx11)
  { id: 'fx1', name: 'Kitchen island', cat: 'cabinet', room: 'kit', x: 312, y: 100.5, w: 96, d: 24, h: CAB, color: 'f:walnut', note: 'Sheet 5-B: 96 x 24 cabinet, MDF covers on all sides. Top is a separate item (98 x 41).' },
  { id: 'fx2', name: 'Sink base cabinets', cat: 'cabinet', room: 'kit', x: 315.125, y: 18.5, w: 111, d: 24, h: CAB, color: 'f:walnut', top: { color: 'f:counter', t: 1.5 }, note: 'Sheet 5-A run A: 13 1/2 corner + 24 + 73 1/2 sink area. Top 122 along the wall, 25 deep. Optional dishwasher.' },
  { id: 'fx3', name: 'Range', cat: 'appliance', room: 'kit', ...at(onAngle(0, 13)), w: 30, d: 26, h: 36, rot: 315, color: 'f:ss', note: '30 1/2 range opening in the angled run (optional gas range on 1-A3).' },
  { id: 'fx4', name: 'Refrigerator', cat: 'appliance', room: 'kit', x: 210, y: 117.125, w: 36, d: 30, h: 70, rot: 270, color: 'f:ss', note: 'Refrigerator area on sheet 5-A run C, cabinet above from 73 in.' },
  { id: 'fx5', name: 'Electric fireplace', cat: 'fixture', room: 'fam', x: 822.5, y: 346.5, w: 70, d: 14, h: 30, rot: 180, color: 'f:black', note: 'Centered on the OSB backing (P43 to P45) on 1-A4.' },
  { id: 'fx6', name: 'Washer', cat: 'appliance', room: 'ut', x: 860.5, y: 103, w: 27, d: 30, h: 38, rot: 180, color: 'f:laundry' },
  { id: 'fx7', name: 'Dryer', cat: 'appliance', room: 'ut', x: 891.5, y: 103, w: 27, d: 30, h: 38, rot: 180, color: 'f:laundry', note: 'Dryer vent 2\'-11" from corner B on 1-A3.' },
  { id: 'fx8', name: 'Primary tub and shower', cat: 'fixture', room: 'pb', x: 59, y: 27.5, w: 60, d: 42, h: 77, color: 'f:fixture', note: '60 x 42 x 77 tub/shower on 1-A4, in a 61 in alcove. Dead space behind its left end.' },
  { id: 'fx9', name: 'Primary vanity (2 sinks)', cat: 'cabinet', room: 'pb', x: 17.5, y: 138.5, w: 78, d: 22, h: CAB, rot: 270, color: 'f:cab', top: { color: 'f:counter', t: 1.5 }, note: 'Sheet 7-A I: 71 cabinet plus 8 chase, top 78 x 22, sinks 16 and 61 from the end.' },
  { id: 'fx10', name: 'Bath 2 tub and shower', cat: 'fixture', room: 'b2a', x: 667.5, y: 22.5, w: 60, d: 32, h: 74, color: 'f:fixture' },
  { id: 'fx11', name: 'Bath 2 vanity', cat: 'cabinet', room: 'b2a', x: 648, y: 86.5, w: 55, d: 22, h: CAB, rot: 270, color: 'f:cab', top: { color: 'f:counter', t: 1.5 }, note: 'Sheet 7-A II: 54 cabinet, top 55 x 22, one sink. Toe kick register.' },
  // kitchen (sheets 5-A and 5-B)
  { id: 'kit-island-top', label: false, name: 'Island top (snack bar)', cat: 'cabinet', room: 'kit', x: 312, y: 108, z: CAB, w: 98, d: 41, h: 1.5, color: 'f:counter', note: 'Sheet 5-B: 98 x 41, overhang on the snack bar side, posts 5 1/2 in from the ends. 56 in from the sink run, 43 in from the side run (1-A4).' },
  { id: 'kit-base-c', name: 'Side base cabinet', cat: 'cabinet', room: 'kit', x: 207, y: 81.625, w: 33, d: 24, h: CAB, rot: 270, color: 'f:walnut', top: { color: 'f:counter', t: 1.5 }, note: 'Sheet 5-A run C.' },
  { id: 'kit-range-l', label: false, name: 'Range base (left)', cat: 'cabinet', room: 'kit', track: false, ...at(onAngle(22.75, 12)), w: 15, d: 24, h: CAB, rot: 315, color: 'f:walnut', top: { color: 'f:counter', t: 1.5 } },
  { id: 'kit-range-r', label: false, name: 'Range base (right)', cat: 'cabinet', room: 'kit', track: false, ...at(onAngle(-22.75, 12)), w: 15, d: 24, h: CAB, rot: 315, color: 'f:walnut', top: { color: 'f:counter', t: 1.5 } },
  { id: 'kit-upper-l', label: false, name: 'Upper cabinet (angled, left)', cat: 'cabinet', room: 'kit', track: false, ...at(onAngle(25, 6)), z: 52, w: 17, d: 12, h: 52, rot: 315, color: 'f:walnut', note: 'Sheet 5-A: uppers 52 tall, top at 104 in.' },
  { id: 'kit-upper-hood', label: false, name: 'Upper cabinet over range', cat: 'cabinet', room: 'kit', track: false, ...at(onAngle(0, 6)), z: 71, w: 33, d: 12, h: 33, rot: 315, color: 'f:walnut' },
  { id: 'kit-upper-r', label: false, name: 'Upper cabinet (angled, right)', cat: 'cabinet', room: 'kit', track: false, ...at(onAngle(-25, 6)), z: 52, w: 17, d: 12, h: 52, rot: 315, color: 'f:walnut' },
  { id: 'kit-upper-c', label: false, name: 'Upper cabinet (side)', cat: 'cabinet', room: 'kit', track: false, x: 201, y: 81.625, z: 52, w: 33, d: 12, h: 52, rot: 270, color: 'f:walnut' },
  { id: 'kit-upper-fridge', label: false, name: 'Cabinet over refrigerator', cat: 'cabinet', room: 'kit', track: false, x: 207, y: 117.125, z: 73, w: 33, d: 24, h: 31, rot: 270, color: 'f:walnut' },
  // baths (sheet 7-A and the mirror schedule on 1-A4)
  { id: 'tr-cabinet', label: false, name: 'Cabinet over toilet', cat: 'cabinet', room: 'tr', track: false, x: 135, y: 174, z: 53, w: 28, d: 8, h: 31, rot: 180, color: 'f:cab', note: 'Sheet 7-A III: 28 wide, 8 deep, 53 to 84 in.' },
  { id: 'tr-toilet', label: false, name: 'Toilet (primary)', cat: 'fixture', room: 'tr', track: false, x: 135, y: 164, w: 20, d: 28, h: 30, rot: 180, color: 'f:fixture' },
  { id: 'b2a-toilet', label: false, name: 'Toilet (bath 2)', cat: 'fixture', room: 'b2a', track: false, x: 713, y: 104, w: 20, d: 28, h: 30, rot: 180, color: 'f:fixture' },
  { id: 'hb-sink', label: false, name: 'Pedestal sink (half bath)', cat: 'fixture', room: 'b2b', track: false, x: 682, y: 191, w: 20, d: 18, h: 34, color: 'f:fixture' },
  { id: 'hb-toilet', label: false, name: 'Toilet (half bath)', cat: 'fixture', room: 'b2b', track: false, x: 715, y: 196, w: 20, d: 28, h: 30, color: 'f:fixture' },
  { id: 'pb-mirror-1', label: false, name: 'Mirror 24 x 40 (primary)', cat: 'decor', room: 'pb', track: false, x: 6.875, y: 116, z: 42, w: 24, d: 0.75, h: 40, rot: 270, color: 'f:mirror', note: 'Mirror schedule: (2) 24 x 40. Bottom height assumed 42 in.' },
  { id: 'pb-mirror-2', label: false, name: 'Mirror 24 x 40 (primary)', cat: 'decor', room: 'pb', track: false, x: 6.875, y: 161, z: 42, w: 24, d: 0.75, h: 40, rot: 270, color: 'f:mirror' },
  { id: 'b2a-mirror', label: false, name: 'Mirror 40 x 40 (bath 2)', cat: 'decor', room: 'b2a', track: false, x: 637.375, y: 86.5, z: 42, w: 40, d: 0.75, h: 40, rot: 270, color: 'f:mirror' },
  { id: 'hb-mirror', label: false, name: 'Mirror 24 x 40 (half bath, optional)', cat: 'decor', room: 'b2b', track: false, x: 682, y: 182.375, z: 42, w: 24, d: 0.75, h: 40, color: 'f:mirror', note: 'Optional on the mirror schedule.' },
  // utility (sheet 9-A)
  { id: 'ut-sink', name: 'Utility sink cabinet', cat: 'cabinet', room: 'ut', x: 827, y: 106, w: 30, d: 24, h: CAB, rot: 180, color: 'f:cab', top: { color: 'f:counter', t: 1.5 }, note: 'Sheet 9-A II: 30 x 24, top 30 1/4 x 25, sink centered. Optional laundry tub on 1-A3.' },
  { id: 'ut-locker', name: 'Sport locker and bench', cat: 'cabinet', room: 'ut', x: 817.5, y: 14, w: 88, d: 15, h: 84, color: 'f:cab', note: 'Sheet 9-A III: two 44 bays, 14 deep, 84 tall; bench seat 88 1/4 x 15 at 19 in; coat hooks; cabinets above. 44 in clear to the end wall for the back door.' },
  // family room (sheet 10-B)
  { id: 'fam-mantel', name: 'Mantel', cat: 'fixture', room: 'fam', x: 822.5, y: 351, z: 40, w: 72, d: 5, h: 6, rot: 180, color: 'f:trimint', note: 'Sheet 10-B: plant built, 72 long, 2x3 on edge, caps on the ends, at 40 in above the floor (bottom assumed).' },
];
const objBB = (o) => {
  const r = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const pts = [[-o.w / 2, -o.d / 2], [o.w / 2, -o.d / 2], [o.w / 2, o.d / 2], [-o.w / 2, o.d / 2]].map(([u, v]) => [o.x + u * c - v * s, o.y + u * s + v * c]);
  return [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))];
};
for (const f of fixtures) {
  const o = Object.assign({ kind: 'object', z: 0, rot: 0, opacity: 1, wire: false, top: null, label: true, track: true, locked: false, pinned: true, note: '' }, f);
  if (o.color === 'f:mirror') o.opacity = 0.9;
  if (o.track) {
    o.note = o.note ? o.note + ' Measure to lock in.' : 'Position from the plan. Measure to lock in.';
    const room = project.rooms.find((r) => r.id === o.room);
    const rb = roomGeom(project, room, M).bbox;
    const bb = objBB(o);
    o.dims = { w: dim(o.w), d: dim(o.d), h: dim(o.h), z: dim(o.z), offL: dim(r16(bb[0] - rb[0])), offB: dim(r16(bb[1] - rb[1])) };
  } else o.dims = null;
  project.objects.push(o);
}

/* ---------- electrical sheet (tools/electrical.mjs writes the update; new installs start with it) ---------- */
const elecFile = new URL('../updates/2026-12-06-electrical.json', import.meta.url);
if (existsSync(elecFile)) {
  project.lists = project.lists || [];
  const res = applyUpdate(project, JSON.parse(readFileSync(elecFile, 'utf8')));
  if (res.skipped.length) console.warn('electrical skipped', res.skipped);
  project.meta.notes = (project.meta.notes || []).filter((n) => n.from !== '2026-12-06-electrical');
  console.log('electrical', res.applied.length, 'added');
  // the follow-up fixes are already in the regenerated sheet: new installs start with both
  const fixFile = new URL('../updates/2026-12-06-electrical-fixes.json', import.meta.url);
  if (existsSync(fixFile)) {
    const r2 = applyUpdate(project, JSON.parse(readFileSync(fixFile, 'utf8')));
    project.meta.notes = (project.meta.notes || []).filter((n) => n.from !== '2026-12-06-electrical-fixes');
    console.log('electrical fixes', r2.applied.length, 'applied,', r2.skipped.length, 'skipped');
  }
}

/* ---------- sanity ---------- */
let area = 0;
for (const r of project.rooms) {
  const g = roomGeom(project, r, M);
  area += g.area;
  if (g.closureLen > 0.5) console.warn('closure', r.id, g.closureLen.toFixed(3));
  for (const e of g.edges) if (e.len <= 0.5) console.warn('tiny edge', r.id, e.i, e.len);
  if (!pointInPoly(g.lp, g.pts)) console.warn('label outside', r.id);
}
console.log('rooms', project.rooms.length, 'interior sq ft', Math.round(area / 144), 'features', project.rooms.reduce((n, r) => n + r.features.length, 0));
writeFileSync(new URL('../data/seed.json', import.meta.url), JSON.stringify(project, null, 1));
console.log('wrote data/seed.json');
