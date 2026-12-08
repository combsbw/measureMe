// measureMe data model. Pure functions, no DOM, so they run in Node too.
import { makeItem } from './listmodel.js';
import { KEY_PLAN } from './keyplan.js';
// Coordinates: inches. x runs along the house from the left end wall (A–D),
// y runs from the back wall (A–B) toward the front, z is up from the finished floor.
// Corners: A back-left, B back-right, C front-right, D front-left.

export const SCHEMA = 'measureme/1';

export const WALLS = {
  back:  { key: 'back',  a: 'A', b: 'B', name: 'Back wall' },
  right: { key: 'right', a: 'B', b: 'C', name: 'Right end wall' },
  front: { key: 'front', a: 'D', b: 'C', name: 'Front wall' },
  left:  { key: 'left',  a: 'A', b: 'D', name: 'Left end wall' },
};
export const WALL_ORDER = ['back', 'right', 'front', 'left'];
export const OUT = { back: [0, -1], right: [1, 0], front: [0, 1], left: [-1, 0] };

export const val = (d) => (d == null ? null : d.val != null ? d.val : d.plan);
export const isMeasured = (d) => !!d && d.val != null;
export const dim = (plan) => ({ plan, val: null, at: null });

/* ---------------- refs ---------------- */
export function refOf(it) {
  switch (it.kind) {
    case 'house': return 'house';
    case 'opening': return 'op:' + it.id;
    case 'structure': return 'st:' + it.id;
    case 'room': return 'rm:' + it.id;
    case 'feature': return 'ft:' + it.id;
    case 'object': return 'ob:' + it.id;
    case 'ruler': return 'ru:' + it.id;
    case 'circuit': return 'ci:' + it.id;
  }
  return null;
}
export function getItem(p, ref) {
  if (!ref) return null;
  if (ref === 'house') return p.house;
  const i = ref.indexOf(':');
  const t = ref.slice(0, i), id = ref.slice(i + 1);
  if (t === 'op') return p.openings.find((o) => o.id === id) || null;
  if (t === 'st') return p.structures.find((o) => o.id === id) || null;
  if (t === 'rm') return p.rooms.find((o) => o.id === id) || null;
  if (t === 'ob') return p.objects.find((o) => o.id === id) || null;
  if (t === 'ru') return (p.rulers || []).find((o) => o.id === id) || null;
  if (t === 'li') return (p.lists || []).find((o) => o.id === id) || null;
  if (t === 'ci') return (p.circuits || []).find((o) => String(o.id) === id) || null;
  if (t === 'ft') {
    for (const r of p.rooms) { const f = (r.features || []).find((x) => x.id === id); if (f) return f; }
  }
  return null;
}
export function featureRoom(p, fid) {
  return p.rooms.find((r) => (r.features || []).some((f) => f.id === fid)) || null;
}
export function itemName(p, ref) {
  const it = getItem(p, ref);
  if (!it) return '';
  return it.name || it.id;
}

/* ---------------- geometry helpers ---------------- */
export function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  return [x0, y0, x1, y1];
}
export function pointInPoly(pt, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* ---------------- house ---------------- */
export function houseM(p) {
  const d = p.house.dims;
  const mean = (a, b) => (a.val != null && b.val != null ? (a.val + b.val) / 2 : a.val != null ? a.val : b.val != null ? b.val : a.plan);
  const L = mean(d.back, d.front), D = mean(d.left, d.right);
  return {
    L, D,
    ext: val(d.extWall), floorH: val(d.floorH), wallH: val(d.wallH),
    wallLen: (w) => val(d[w]),
    corner: (k) => ({ A: [0, 0], B: [L, 0], C: [L, D], D: [0, D] }[k]),
  };
}
// Interior trim: flat casing around windows and doors (head taller), flat baseboard.
export const TRIM_DEFAULTS = { caseW: 2, caseHead: 3.5, caseT: 0.5, baseH: 3.5, baseT: 0.5 };
export function trimSpec(p) {
  const d = (p.house && p.house.dims) || {};
  const g = (k) => (d[k] ? val(d[k]) : TRIM_DEFAULTS[k]);
  return { cw: g('caseW'), ch: g('caseHead'), ct: g('caseT'), bh: g('baseH'), bt: g('baseT') };
}
// Covering sizes for an opening: inside mount (drywall opening) and outside mount (outside of casing).
export function coverSizes(p, op) {
  const T = trimSpec(p), d = op.dims;
  const ow = d.opW ? val(d.opW) : val(d.width), oh = d.opH ? val(d.opH) : val(d.height);
  const win = op.type === 'window';
  return {
    inside: [ow, oh],
    outside: [d.inW ? val(d.inW) : ow + 2 * T.cw, d.inH ? val(d.inH) : oh + T.ch + (win ? T.cw : 0)],
  };
}
// Keep unmeasured covering sizes in step with the opening and the trim spec.
function syncTrimPlans(p) {
  const T = trimSpec(p);
  for (const op of p.openings || []) {
    const d = op.dims;
    if (!d || !d.width || !d.height) continue;
    const win = op.type === 'window';
    const set = (k, v) => { if (!d[k]) d[k] = dim(v); else if (d[k].val == null) d[k].plan = Math.round(v * 16) / 16; };
    set('opW', val(d.width));
    set('opH', val(d.height));
    set('inW', val(d.opW) + 2 * T.cw);
    set('inH', val(d.opH) + T.ch + (win ? T.cw : 0));
  }
}
export function wallPoint(M, w, s) {
  if (w === 'back') return [s, 0];
  if (w === 'right') return [M.L, s];
  if (w === 'front') return [s, M.D];
  return [0, s];
}
export function wallOutPoint(M, w, s, q) {
  if (w === 'back') return [s, -q];
  if (w === 'right') return [M.L + q, s];
  if (w === 'front') return [s, M.D + q];
  return [-q, s];
}
export const wallDir = (w) => (w === 'back' || w === 'front' ? [1, 0] : [0, 1]);

// Span along a line from its start corner, from the three lock-in measurements.
export function spanOnLine(dims, len, kA = 'fromA', kB = 'fromB', kW = 'width') {
  const w = val(dims[kW]);
  let s;
  if (dims[kA] && dims[kA].val != null) s = dims[kA].val;
  else if (dims[kB] && dims[kB].val != null) s = len - dims[kB].val - w;
  else s = dims[kA] ? dims[kA].plan : 0;
  const all = isMeasured(dims[kA]) && isMeasured(dims[kW]) && isMeasured(dims[kB]);
  const closure = all ? dims[kA].val + dims[kW].val + dims[kB].val - len : null;
  return { s, w, e: s + w, closure };
}

/* ---------------- rooms ---------------- */
// Rooms hang off a house corner, so measuring the house moves them with it.
export function roomAnchor(p, room, M = houseM(p)) {
  const an = room.anchor;
  if (Array.isArray(an)) return an.slice();
  const c = M.corner(an.c);
  const ex = p.house.dims.extWall;
  const dExt = ex && ex.val != null ? ex.val - ex.plan : 0;
  const s = an.ext || [0, 0];
  return [c[0] + an.dx + s[0] * dExt, c[1] + an.dy + s[1] * dExt];
}
// raw: the plan shape before the warp that key measurements apply (see solveWarp).
export function roomGeom(p, room, M, raw = false) {
  const start = roomAnchor(p, room, M);
  const pts = [start.slice()];
  const edges = [];
  let x = start[0], y = start[1];
  room.edges.forEach((e, i) => {
    const len = val(room.dims['e' + i]);
    const r = (e.dir * Math.PI) / 180;
    const u = [Math.cos(r), Math.sin(r)];
    const a = [x, y];
    x += u[0] * len; y += u[1] * len;
    edges.push({ i, a, b: [x, y], u, len, type: e.type });
    if (i < room.edges.length - 1) pts.push([x, y]);
  });
  const closure = [x - start[0], y - start[1]];
  const A0 = polyArea(pts);
  for (const e of edges) e.n = A0 > 0 ? [-e.u[1], e.u[0]] : [e.u[1], -e.u[0]];
  let lp0 = room.lp ? add(start, room.lp) : null;
  const W = !raw && hasWarp(p) ? warpMaps(p) : null;
  if (W) {
    const f = (q) => [W.fx(q[0]), W.fy(q[1])];
    for (let i = 0; i < pts.length; i++) pts[i] = f(pts[i]);
    for (const e of edges) {
      e.a = f(e.a); e.b = f(e.b);
      const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], l = Math.hypot(dx, dy);
      if (l > 1e-9) { e.u = [dx / l, dy / l]; e.len = l; }
      e.n = A0 > 0 ? [-e.u[1], e.u[0]] : [e.u[1], -e.u[0]];
    }
    if (lp0) lp0 = f(lp0);
  }
  const A = polyArea(pts);
  const bb = bbox(pts);
  const lp = lp0 || [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  return { pts, edges, closure, closureLen: Math.hypot(closure[0], closure[1]), area: Math.abs(A), bbox: bb, lp };
}

/* ---------------- key measurements: spans and the warp ---------------- */
// The fewest measurements that set the plan: each room's length and width, wall to wall, one
// ceiling height for the house, one window of each size. A span ties two parallel walls. Measuring
// it stretches the plan along that axis through a piecewise-linear "warp" whose knots are the walls
// that measured spans touch: walls stay shared between rooms, and walls between knots move in
// proportion. The house's outside length and depth stay put (measure them to change them).
//   p.warp = { x: [[planX, x], ...], y: [[planY, y], ...] }, recomputed by refreshDerived.
function interp(kn, v, back) {
  if (!kn || kn.length < 2) return v;
  const A = back ? 1 : 0, B = back ? 0 : 1;
  if (v <= kn[0][A]) return v + kn[0][B] - kn[0][A];
  const n = kn.length - 1;
  if (v >= kn[n][A]) return v + kn[n][B] - kn[n][A];
  let i = 0;
  while (i < n - 1 && kn[i + 1][A] < v) i++;
  const t = (v - kn[i][A]) / (kn[i + 1][A] - kn[i][A] || 1);
  return kn[i][B] + t * (kn[i + 1][B] - kn[i][B]);
}
const hasWarp = (p) => !!p.warp && ((p.warp.x && p.warp.x.length) || (p.warp.y && p.warp.y.length));
export function warpMaps(p) {
  const w = p.warp || {};
  return { fx: (v) => interp(w.x, v), fy: (v) => interp(w.y, v), ix: (v) => interp(w.x, v, true), iy: (v) => interp(w.y, v, true) };
}
const AX = { x: 0, y: 1 };
// A span's two walls in the raw plan: their coordinates along the axis and where they overlap.
function spanWalls(sp, G) {
  const ga = G.get(sp.a[0]), gb = G.get(sp.b[0]);
  const ea = ga && ga.edges[sp.a[1]], eb = gb && gb.edges[sp.b[1]];
  if (!ea || !eb) return null;
  const i = AX[sp.axis], j = 1 - i;
  let ca = ea.a[i], cb = eb.a[i];
  let ra = [Math.min(ea.a[j], ea.b[j]), Math.max(ea.a[j], ea.b[j])], rb = [Math.min(eb.a[j], eb.b[j]), Math.max(eb.a[j], eb.b[j])];
  if (ca > cb) { [ca, cb] = [cb, ca]; [ra, rb] = [rb, ra]; }
  const lo = Math.max(ra[0], rb[0]), hi = Math.min(ra[1], rb[1]);
  const at = Math.min(Math.max(sp.at != null ? sp.at : (lo + hi) / 2, Math.min(lo, hi)), Math.max(lo, hi));
  return { ca, cb, at, len: cb - ca };
}
function rawGeoms(p, M = houseM(p)) { return new Map(p.rooms.map((r) => [r.id, roomGeom(p, r, M, true)])); }
// The line to tape for a span, on the drawing (warped): [[x, y], [x, y]]
export function spanLine(p, room, key) {
  const sp = (room.spans || []).find((s) => s.key === key);
  if (!sp) return null;
  const w = spanWalls(sp, rawGeoms(p));
  if (!w) return null;
  const W = warpMaps(p);
  const P = (c) => (sp.axis === 'x' ? [W.fx(c), W.fy(w.at)] : [W.fx(w.at), W.fy(c)]);
  return [P(w.ca), P(w.cb)];
}
const SIDE = { x: ['left', 'right'], y: ['back', 'front'] };
export function spanLabel(p, room, sp) {
  if (sp.label) return sp.label;
  const nm = (rid) => { const r = p.rooms.find((x) => x.id === rid); return r ? r.name.toLowerCase() : rid; };
  const own = sp.a[0] === room.id && sp.b[0] === room.id;
  const [s0, s1] = SIDE[sp.axis];
  return own ? `${s0[0].toUpperCase() + s0.slice(1)} wall to ${s1} wall` : `${nm(sp.a[0])} ${s0} wall to ${nm(sp.b[0])} ${s1} wall`.replace(/^./, (c) => c.toUpperCase());
}
// Spans for a room with none: the farthest pair of its own parallel walls that face each other
// along a line at least a foot long. Small rooms (closets) get optional ones.
export function autoSpans(p, room, G = rawGeoms(p)) {
  const g = G.get(room.id);
  if (!g) return [];
  const out = [];
  for (const ax of ['x', 'y']) {
    const i = AX[ax], j = 1 - i;
    const ws = g.edges.filter((e) => e.type !== 'open' && Math.abs(e.u[i]) < 0.01).map((e) => ({ e, c: e.a[i], lo: Math.min(e.a[j], e.b[j]), hi: Math.max(e.a[j], e.b[j]), n: e.n[i] }));
    let best = null;
    for (const a of ws.filter((w) => w.n > 0)) for (const b of ws.filter((w) => w.n < 0)) {
      const ov = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
      if (b.c <= a.c + 12 || ov < 12) continue;
      const sc = b.c - a.c + ov / 4;
      if (!best || sc > best.sc) best = { a, b, sc, at: (Math.max(a.lo, b.lo) + Math.min(a.hi, b.hi)) / 2 };
    }
    if (best) out.push({ key: 'k' + ax, axis: ax, a: [room.id, best.a.e.i], b: [room.id, best.b.e.i], at: Math.round(best.at), req: g.area >= 30 * 144 });
  }
  return out;
}
// Least-squares warp along each axis: measured spans hold (heavily weighted), every stretch of
// plan between knots changes as little as it can (weighted by its length, so long runs take most of
// a difference), and the house keeps its outside size.
function solveWarp(p) {
  const M = houseM(p), G = rawGeoms(p, M), res = {};
  for (const ax of ['x', 'y']) {
    const L = ax === 'x' ? M.L : M.D;
    const cons = [];
    for (const r of p.rooms) for (const sp of r.spans || []) {
      if (sp.axis !== ax || !isMeasured(r.dims[sp.key])) continue;
      const w = spanWalls(sp, G);
      if (w && w.len > 1) cons.push({ a: w.ca, b: w.cb, m: r.dims[sp.key].val });
    }
    if (!cons.length) { res[ax] = []; continue; }
    // the outside walls keep their thickness: knots at their inside faces, held stiff
    const ext = M.ext || 0;
    const raw = [0, ext, L - ext, L, ...cons.flatMap((c) => [c.a, c.b])].filter((v) => v >= 0 && v <= L).sort((a, b) => a - b);
    const kn = [];
    for (const v of raw) if (!kn.length || v - kn[kn.length - 1] > 0.05) kn.push(v);
    const n = kn.length - 1;
    if (n < 1) { res[ax] = []; continue; }
    const idx = (v) => kn.reduce((bi, k, i) => (Math.abs(k - v) < Math.abs(kn[bi] - v) ? i : bi), 0);
    const H = Array.from({ length: n }, () => new Array(n).fill(0)), g = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const outside = kn[i + 1] <= ext + 0.05 || kn[i] >= L - ext - 0.05;
      H[i][i] += outside ? 1e3 : 1 / Math.max(kn[i + 1] - kn[i], 0.5);
    }
    const Wc = 1e4, Wl = 1e6;
    for (const c of cons) {
      const i0 = idx(c.a), i1 = idx(c.b);
      const r = c.m - (kn[i1] - kn[i0]);
      for (let i = i0; i < i1; i++) { g[i] += Wc * r; for (let k = i0; k < i1; k++) H[i][k] += Wc; }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) H[i][k] += Wl;
    const d = solveLin(H, g);
    const out = [[kn[0], kn[0]]];
    let acc = 0;
    for (let i = 0; i < n; i++) {
      acc += d[i];
      // never fold the plan over itself (a mistyped measurement): each stretch keeps at least a tenth
      const lo = out[i][1] + Math.max(0.1, (kn[i + 1] - kn[i]) * 0.1);
      out.push([kn[i + 1], Math.max(lo, Math.round((kn[i + 1] + acc) * 1e4) / 1e4)]);
    }
    res[ax] = out.every(([a, b]) => Math.abs(a - b) < 1e-4) ? [] : out;
  }
  return res;
}
function solveLin(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}


// Key measurements: one ceiling for the house (the most common planned room height), each room's
// spans (from the plan's key list, else picked from its walls), key built-in positions, window groups.
function ensureKeys(p) {
  const d = p.house && p.house.dims;
  if (d && !d.ceilH) {
    const hs = p.rooms.map((r) => r.dims.h && pl0(r.dims.h)).filter((v) => v != null);
    const cnt = new Map(); for (const v of hs) cnt.set(v, (cnt.get(v) || 0) + 1);
    d.ceilH = dim(hs.length ? [...cnt].sort((a, b) => b[1] - a[1])[0][0] : 96);
  }
  const KP = KEY_PLAN && KEY_PLAN.model.test(`${(p.meta && p.meta.model) || ''} ${p.name || ''}`) ? KEY_PLAN : null;
  let G = null;
  for (const r of p.rooms) {
    if (r.spans) continue;
    if (KP && KP.rooms[r.id]) r.spans = KP.rooms[r.id].map((x) => Object.assign({}, x));
    else { G = G || rawGeoms(p); r.spans = autoSpans(p, r, G); }
  }
  if (KP) for (const [id, keys] of Object.entries(KP.objects || {})) { const o = p.objects.find((x) => x.id === id); if (o && o.key == null) o.key = keys.slice(); }
  for (const o of p.openings) if (!o.group) o.group = groupKey(o);
}

/* ---------------- same-size windows and doors, one ceiling height ---------------- */
// Openings of one type and planned size form a group: measure one and the rest follow (their plan
// value takes the measured one; the original plan is kept in p0 and comes back if it is cleared).
export const GROUP_KEYS = ['width', 'height', 'sill'];
const pl0 = (d) => (d ? (d.p0 != null ? d.p0 : d.plan) : '');
export const groupKey = (o) => `${o.type}:${pl0(o.dims.width)}x${pl0(o.dims.height)}${o.type === 'window' ? ':' + pl0(o.dims.sill) : ''}`;
export const groupOf = (p, o) => (o && o.kind === 'opening' && o.group ? p.openings.filter((x) => x.group === o.group) : o ? [o] : []);
// The item whose measurement this value uses: itself, or a same-size window or door.
export function doneBy(p, it, key) {
  const d = it.dims && it.dims[key];
  if (isMeasured(d)) return it;
  if (it.kind === 'opening' && it.group && GROUP_KEYS.includes(key)) return p.openings.find((o) => o !== it && o.group === it.group && isMeasured(o.dims[key])) || null;
  return null;
}
function syncGroups(p) {
  const by = new Map();
  for (const o of p.openings) { if (!o.group) o.group = groupKey(o); if (!by.has(o.group)) by.set(o.group, []); by.get(o.group).push(o); }
  for (const list of by.values()) {
    for (const k of GROUP_KEYS) {
      const src = list.filter((o) => isMeasured(o.dims[k])).sort((a, b) => String(b.dims[k].at || '').localeCompare(String(a.dims[k].at || '')))[0];
      for (const o of list) {
        const d = o.dims[k];
        if (!d || isMeasured(d)) continue;
        if (src) { if (d.p0 == null) d.p0 = d.plan; d.plan = src.dims[k].val; d.from = src.id; }
        else if (d.p0 != null) { d.plan = d.p0; delete d.p0; delete d.from; }
      }
    }
  }
}
// Rooms whose planned ceiling is the house's follow the house ceiling height once it is measured.
function syncCeiling(p) {
  const c = p.house && p.house.dims.ceilH;
  if (!c) return;
  for (const r of p.rooms) {
    const d = r.dims.h;
    if (!d || isMeasured(d) || Math.abs(pl0(d) - c.plan) > 0.01) continue;
    if (isMeasured(c)) { if (d.p0 == null) d.p0 = d.plan; d.plan = c.val; d.from = 'house'; }
    else if (d.p0 != null) { d.plan = d.p0; delete d.p0; delete d.from; }
  }
}
// Everything worked out from measurements: same-size groups, ceilings, trim sizes, span plan
// values and the warp. Run after any change to measurements or to the plan.
export function refreshDerived(p) {
  if (!p.house) return;
  ensureKeys(p);
  syncGroups(p);
  syncCeiling(p);
  syncTrimPlans(p);
  const G = rawGeoms(p);
  for (const r of p.rooms) for (const sp of r.spans || []) {
    const w = spanWalls(sp, G);
    if (!r.dims[sp.key]) r.dims[sp.key] = dim(0);
    if (w) r.dims[sp.key].plan = Math.round(w.len * 16) / 16;
  }
  p.warp = solveWarp(p);
}

export function sideName(n) {
  // n is the inward normal; the wall sits on the opposite side
  const o = [-n[0], -n[1]];
  if (Math.abs(o[0]) < 0.2) return o[1] < 0 ? 'back side' : 'front side';
  if (Math.abs(o[1]) < 0.2) return o[0] < 0 ? 'left-end side' : 'right-end side';
  return 'angled';
}

/* ---------------- objects ---------------- */
export function objCorners(o) {
  const r = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const hw = o.w / 2, hd = o.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [o.x + u * c - v * s, o.y + u * s + v * c]);
}
export function objBox(o) { return bbox(objCorners(o)); }
export function roomOfPoint(p, pt) {
  const M = houseM(p);
  for (const r of p.rooms) { if (pointInPoly(pt, roomGeom(p, r, M).pts)) return r; }
  return null;
}
export function objRoomBox(p, o) {
  const r = o.room ? p.rooms.find((x) => x.id === o.room) : null;
  if (r) return roomGeom(p, r).bbox;
  const M = houseM(p);
  return [M.ext, M.ext, M.L - M.ext, M.D - M.ext];
}
// Keep tracked-object dims in step with geometry (plan side only)
export function syncObjDims(p, o) {
  if (!o.track || !o.dims) return;
  const bb = objBox(o), rb = objRoomBox(p, o);
  const set = (k, v) => { if (o.dims[k]) o.dims[k].plan = Math.round(v * 16) / 16; };
  set('w', o.w); set('d', o.d); set('h', o.h); set('z', o.z || 0);
  set('offL', bb[0] - rb[0]); set('offB', bb[1] - rb[1]);
}
export function makeTracked(p, o) {
  o.track = true;
  o.dims = o.dims || { w: dim(o.w), d: dim(o.d), h: dim(o.h), z: dim(o.z || 0), offL: dim(0), offB: dim(0) };
  syncObjDims(p, o);
}
function applyObjDim(p, o, key) {
  const d = o.dims[key];
  const v = val(d);
  if (key === 'w' || key === 'd' || key === 'h') o[key] = v;
  else if (key === 'z') o.z = v;
  else if (key === 'offL' || key === 'offB') {
    const bb = objBox(o), rb = objRoomBox(p, o);
    if (key === 'offL') o.x += rb[0] + v - bb[0];
    else o.y += rb[1] + v - bb[1];
  }
  syncObjDims(p, o);
}

/* ---------------- slots (lock-in measurements) ---------------- */
export function slots(p, ref) {
  const it = getItem(p, ref);
  if (!it) return [];
  const S = (key, label, req, group, hint) => ({ key, label, req, group, hint });
  if (it.kind === 'house') {
    return [
      S('ceilH', 'Ceiling height', true, 'Key measurements', 'Floor to ceiling, once for the whole house. Every room uses it unless you measure that room.'),
      S('back', 'Back wall, corner A to B', false, 'Outside walls (optional)', 'Outside face to outside face'),
      S('right', 'Right end, corner B to C', false, 'Outside walls (optional)', 'Outside face to outside face'),
      S('front', 'Front wall, corner D to C', false, 'Outside walls (optional)', 'Outside face to outside face'),
      S('left', 'Left end, corner A to D', false, 'Outside walls (optional)', 'Outside face to outside face'),
      S('sqA', 'Corner A: 8\' back mark to 6\' end mark', false, 'Corner square checks (6-8-10)', 'Mark 8\' along the back wall and 6\' along the left end from corner A. The marks are 10\' apart when the corner is square.'),
      S('sqB', 'Corner B: 8\' back mark to 6\' end mark', false, 'Corner square checks (6-8-10)', 'Mark 8\' along the back wall and 6\' along the right end from corner B.'),
      S('sqC', 'Corner C: 8\' front mark to 6\' end mark', false, 'Corner square checks (6-8-10)', 'Mark 8\' along the front wall and 6\' along the right end from corner C.'),
      S('sqD', 'Corner D: 8\' front mark to 6\' end mark', false, 'Corner square checks (6-8-10)', 'Mark 8\' along the front wall and 6\' along the left end from corner D.'),
      S('diagAC', 'Diagonal, corner A to C', false, 'Full diagonals (optional)', 'Only if you can get a clear line, for example with a laser outside the skirting'),
      S('diagBD', 'Diagonal, corner B to D', false, 'Full diagonals (optional)'),
      S('floorH', 'Grade to finished floor', false, 'Elevation', 'At the front door'),
      S('wallH', 'Floor to eave', false, 'Elevation', 'Outside, floor line to underside of eave'),
      S('extWall', 'Exterior wall thickness', false, 'Construction', 'Inside drywall face to outside siding face, at a door jamb'),
      S('caseW', 'Casing width (sides)', false, 'Interior trim', 'Flat casing around windows and doors, face width'),
      S('caseHead', 'Head casing height', false, 'Interior trim', 'Flat casing across the top of windows and doors'),
      S('caseT', 'Casing thickness', false, 'Interior trim', 'How far the casing stands off the wall'),
      S('baseH', 'Baseboard height', false, 'Interior trim', 'Flat baseboard, floor to top'),
      S('baseT', 'Baseboard thickness', false, 'Interior trim', 'How far the baseboard stands off the wall'),
    ].filter((x) => it.dims[x.key]);
  }
  if (it.kind === 'opening') {
    const W = WALLS[it.wall];
    const door = it.type !== 'window';
    // one of each size is a key measurement (low windows: width and sill; sliding doors: width);
    // the rest of that size follow it, and positions come from the plan unless you check them
    const grp = groupOf(p, it), lead = grp[0] === it, n = grp.length;
    const keyGrp = lead && (it.type === 'window' ? pl0(it.dims.sill) < 60 : it.type === 'slider');
    const lbl = (s) => (n > 1 ? `${s}, all ${n} this size` : s);
    const fol = (k) => { const src = doneBy(p, it, k); return src && src !== it ? `Same size as ${src.id}, measured there` : n > 1 ? (lead ? 'Measure this one; the others this size follow' : `Same size as ${grp[0].id}: measuring any one sets all ${n}`) : null; };
    const sz = keyGrp ? 'Key measurements' : 'Size (optional)';
    const out = [
      S('width', lbl(door ? 'Inside width of opening' : 'Window width'), keyGrp, sz, fol('width') || (door ? 'Jamb to jamb' : 'Outside edge of frame to edge of frame')),
    ];
    if (!door) out.push(S('sill', lbl('Floor to sill'), keyGrp, sz, fol('sill') || 'Inside, finished floor to top of sill'));
    out.push(S('height', lbl(door ? 'Opening height' : 'Window height'), false, sz, fol('height')));
    out.push(S('fromA', `Corner ${W.a} to near edge`, false, 'Position (optional)', `Along the ${W.name.toLowerCase()}, outside`));
    out.push(S('fromB', `Corner ${W.b} to far edge`, false, 'Position (optional)', `Along the ${W.name.toLowerCase()}, outside`));
    out.push(S('opW', 'Inside opening width', false, 'Inside, for coverings', 'Drywall to drywall, for an inside mount'));
    out.push(S('opH', 'Inside opening height', false, 'Inside, for coverings', door ? 'Floor to top of opening' : 'Sill to top of opening, for an inside mount'));
    out.push(S('inW', 'Outside of casing, width', false, 'Inside, for coverings', 'Outer edge of left casing to outer edge of right casing, for an outside mount'));
    out.push(S('inH', 'Outside of casing, height', false, 'Inside, for coverings', door ? 'Floor to top of head casing' : 'Bottom of lower casing to top of head casing'));
    return out.filter((s) => it.dims[s.key]);
  }
  if (it.kind === 'structure') {
    const W = WALLS[it.wall];
    const out = [
      S('fromA', `Corner ${W.a} to near edge`, true, 'Position'),
      S('width', 'Width along the wall', true, 'Size'),
      S('fromB', `Corner ${W.b} to far edge`, true, 'Position'),
      S('depth', 'Depth out from the house', true, 'Size'),
      S('out', 'House wall to near edge', (it.dims.out && it.dims.out.plan > 0) || false, 'Position'),
      S('height', 'Top above grade', false, 'Elevation'),
    ];
    return out.filter((s) => it.dims[s.key] && !(s.key === 'out' && it.dims.out.plan === 0 && !isMeasured(it.dims.out)));
  }
  if (it.kind === 'room') {
    const g = roomGeom(p, it);
    const out = (it.spans || []).map((sp) => S(sp.key, spanLabel(p, it, sp), sp.req !== false, sp.req !== false ? 'Key measurements' : 'Size (optional)', sp.hint || 'Wall to wall, along the line shown'));
    for (const e of g.edges) {
      const open = e.type === 'open';
      if (open) continue;
      out.push(S('e' + e.i, `Wall ${e.i + 1}, ${sideName(e.n)}`, false, 'Each wall (optional)', `Corner ${e.i + 1} to corner ${((e.i + 1) % g.edges.length) + 1}, finished face to face`));
    }
    const ch = p.house.dims.ceilH;
    const follows = it.dims.h && it.dims.h.from === 'house';
    out.push(S('h', 'Ceiling height', false, 'Height (optional)', follows ? 'Uses the house ceiling height' : ch && Math.abs(pl0(it.dims.h) - ch.plan) < 0.01 ? 'Uses the house ceiling height once that is measured' : 'Finished floor to ceiling'));
    return out;
  }
  if (it.kind === 'feature') {
    const room = featureRoom(p, it.id);
    const n = room ? room.edges.length : 1;
    const s0 = it.edge + 1, s1 = ((it.edge + 1) % n) + 1;
    return [
      S('fromStart', `Corner ${s0} to near jamb`, false, 'Position (optional)'),
      S('width', 'Opening width', false, 'Position (optional)', 'Jamb to jamb'),
      S('fromEnd', `Corner ${s1} to far jamb`, false, 'Position (optional)'),
      S('height', 'Opening height', false, 'Size (optional)'),
    ];
  }
  if (it.kind === 'object') {
    if (!it.track || !it.dims) return [];
    const key = it.key || [];
    const K = (k) => key.includes(k);
    const grp = (k) => (K(k) ? 'Key measurements' : ['w', 'd', 'h', 'z'].includes(k) ? 'Size (optional)' : 'Position (optional)');
    return [
      S('offB', 'Back side wall to item', K('offB'), grp('offB'), K('offB') ? 'Room wall to the nearest edge of the item, above any counter in the way' : 'Room face to the nearest edge of the item'),
      S('offL', 'Left-end side wall to item', K('offL'), grp('offL'), 'Room face to the nearest edge of the item'),
      S('w', 'Width', K('w'), grp('w')), S('d', 'Depth', K('d'), grp('d')), S('h', 'Height', K('h'), grp('h')),
      S('z', 'Bottom above floor', false, grp('z')),
    ].sort((a, b) => (b.req ? 1 : 0) - (a.req ? 1 : 0));
  }
  return [];
}

export function status(p, ref) {
  const it = getItem(p, ref);
  const sl = slots(p, ref);
  if (!it || !sl.length) return { state: 'none', done: 0, total: 0 };
  const req = sl.filter((s) => s.req);
  const done = req.filter((s) => doneBy(p, it, s.key)).length;
  const any = sl.some((s) => doneBy(p, it, s.key));
  const fails = checks(p, ref).filter((c) => c.ok === false).length;
  // nothing required (a closet, a window that follows another of its size): measured once anything is
  const state = it.locked ? 'locked' : req.length ? (done === req.length ? 'complete' : any ? 'partial' : 'plan') : any ? 'complete' : 'plan';
  return { state, done, total: req.length, fails };
}

/* ---------------- checks ---------------- */
export function checks(p, ref) {
  const it = getItem(p, ref);
  if (!it) return [];
  const tol = (p.settings && p.settings.tol) || 0.25;
  const out = [];
  const mk = (label, diff, note) => out.push({ label, diff, ok: Math.abs(diff) <= tol + 1e-9, note });
  if (it.kind === 'house') {
    const d = it.dims;
    if (isMeasured(d.back) && isMeasured(d.front)) mk('Back vs front wall', d.back.val - d.front.val);
    if (isMeasured(d.left) && isMeasured(d.right)) mk('Left vs right end', d.left.val - d.right.val);
    for (const c of ['A', 'B', 'C', 'D']) if (isMeasured(d['sq' + c])) mk(`Corner ${c} is square (10' between marks)`, d['sq' + c].val - 120, 'Over 1/8" off means the corner is out of square');
    if (isMeasured(d.diagAC) && isMeasured(d.diagBD)) mk('Diagonals match (square)', d.diagAC.val - d.diagBD.val);
    const all = ['back', 'front', 'left', 'right', 'diagAC'].every((k) => isMeasured(d[k]));
    if (all) {
      const M = houseM(p);
      mk('Diagonal vs sides', d.diagAC.val - Math.hypot(M.L, M.D), 'Measured diagonal minus the diagonal the sides predict');
    }
  } else if (it.kind === 'opening' || it.kind === 'structure') {
    const M = houseM(p);
    const len = M.wallLen(it.wall);
    const sp = spanOnLine(it.dims, len);
    if (sp.closure != null) {
      const wallM = isMeasured(p.house.dims[it.wall]);
      mk(wallM ? 'Corner + width + corner = wall' : 'Corner + width + corner = wall (plan length)', sp.closure,
        wallM ? null : 'Measure the wall for a true check');
    }
  } else if (it.kind === 'feature') {
    const room = featureRoom(p, it.id);
    if (room) {
      const e = roomGeom(p, room).edges[it.edge];
      const sp = spanOnLine(it.dims, e.len, 'fromStart', 'fromEnd');
      if (sp.closure != null) mk('Corner + width + corner = wall', sp.closure, isMeasured(room.dims['e' + it.edge]) ? null : 'Measure the wall for a true check');
    }
  } else if (it.kind === 'room') {
    for (const sp of it.spans || []) {
      const d = it.dims[sp.key];
      if (isMeasured(d)) out.push({ label: `${spanLabel(p, it, sp)}: plan said ${Math.round(d.plan * 8) / 8}"`, diff: d.val - d.plan, ok: null, note: 'The plan stretches to match' });
    }
    const all = it.edges.every((e, i) => isMeasured(it.dims['e' + i]));
    if (all) mk('Walls close the room', roomGeom(p, it).closureLen, 'Gap left after walking all the walls');
  }
  return out;
}

/* ---------------- migration ---------------- */
// Bring a saved project up to date with the current data model.
export function migrate(p) {
  for (const k of ['openings', 'structures', 'rooms', 'objects', 'finishes', 'rulers', 'lists', 'appliedUpdates', 'circuits']) p[k] = p[k] || [];
  // Position lock ("pinned"), separate from the measurement lock. Built-ins and other items that came
  // with the plan start pinned so they are not dragged by accident; items made on this device do not.
  for (const o of p.objects) if (o.pinned == null) o.pinned = !!o.dev || !USER_ID.test(o.id || '');
  for (const c of p.circuits) { c.kind = 'circuit'; c.id = String(c.id); }
  // list lines from any source get every field they need
  p.lists = p.lists.filter((x) => x && x.id).map((x) => makeItem(x));
  p.settings = p.settings || {};
  if (p.settings.showRulers == null) p.settings.showRulers = true;
  const d = p.house && p.house.dims;
  if (d) for (const c of ['A', 'B', 'C', 'D']) if (!d['sq' + c]) d['sq' + c] = dim(120);
  if (d) for (const [k, v] of Object.entries(TRIM_DEFAULTS)) if (!d[k]) d[k] = dim(v);
  refreshDerived(p);
  for (const r of p.rulers) { if (!r.pts) { r.pts = [r.a, r.b].filter(Boolean); delete r.a; delete r.b; } }
  return p;
}

// Shift one dimension's current value (measured or plan) and let rooms and items follow.
// Used to find which measurements a calculation depends on. Ignores locks.
export function nudgeDim(p, ref, key, delta) {
  return followRooms(p, () => {
    const it = getItem(p, ref);
    if (!it || !it.dims || !it.dims[key]) return;
    const d = it.dims[key];
    if (d.val != null) d.val += delta; else d.plan += delta;
    if (it.kind === 'object') applyObjDim(p, it, key);
  });
}

/* ---------------- mutations ---------------- */
// Run a change and carry each room's objects along if the room moved.
// opt.skip: object ids placed explicitly during fn; opt.skipRooms: room ids whose shape fn redefined
// (their anchor moved because the plan changed, not because the house did, so nothing is carried).
export function followRooms(p, fn, opt = {}) {
  const M0 = houseM(p);
  const before = new Map(p.rooms.map((r) => [r.id, roomAnchor(p, r, M0)]));
  // positions on the plan before the warp, so items keep their place between walls when it changes
  const W0 = warpMaps(p), w0 = JSON.stringify(p.warp || {});
  const raw = new Map(p.objects.map((o) => [o, [W0.ix(o.x), W0.iy(o.y)]]));
  const loose = (p.rulers || []).flatMap((r) => (r.pts || []).filter((an) => typeof an.x === 'number' && typeof an.y === 'number' && !an.hc && !an.hw && !an.op && !an.ft && !an.ob && !an.rm));
  const rawPts = new Map(loose.map((an) => [an, [W0.ix(an.x), W0.iy(an.y)]]));
  const res = fn();
  refreshDerived(p);
  const M1 = houseM(p);
  const moved = new Set();
  for (const r of p.rooms) {
    const a0 = before.get(r.id), a1 = roomAnchor(p, r, M1);
    if (!a0) continue;
    const dx = a1[0] - a0[0], dy = a1[1] - a0[1];
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) continue;
    if (opt.skipRooms && opt.skipRooms.has(r.id)) continue;
    for (const o of p.objects) if (o.room === r.id && !(opt.skip && opt.skip.has(o.id))) { const q = raw.get(o); if (q) { q[0] += dx; q[1] += dy; moved.add(o); } }
  }
  const warped = JSON.stringify(p.warp || {}) !== w0;
  if (warped || moved.size) {
    const W1 = warpMaps(p);
    for (const o of p.objects) {
      if (opt.skip && opt.skip.has(o.id)) continue;
      if (!warped && !moved.has(o)) continue;
      const q = raw.get(o);
      if (!q) continue;
      o.x = Math.round(W1.fx(q[0]) * 1e4) / 1e4; o.y = Math.round(W1.fy(q[1]) * 1e4) / 1e4;
      syncObjDims(p, o);
    }
    if (warped) for (const [an, q] of rawPts) { an.x = W1.fx(q[0]); an.y = W1.fy(q[1]); }
  }
  // Built-ins with a measured distance to the room's wall faces stay that far from them.
  for (const o of p.objects) {
    if (!o.track || !o.dims || !o.room) continue;
    const mL = isMeasured(o.dims.offL), mB = isMeasured(o.dims.offB);
    if (!mL && !mB) continue;
    const rb = objRoomBox(p, o), bb = objBox(o);
    if (mL) o.x += rb[0] + o.dims.offL.val - bb[0];
    if (mB) o.y += rb[1] + o.dims.offB.val - bb[1];
    syncObjDims(p, o);
  }
  syncTrimPlans(p);
  return res;
}
/* ---------------- repeated elements ---------------- */
// Sizes (not positions) that can be copied between items that are the same element:
// windows of one size, the same interior door, cabinets of one model, ceiling heights.
export const SIZE_KEYS = { opening: ['width', 'height', 'sill', 'opW', 'opH', 'inW', 'inH'], feature: ['width', 'height'], room: ['h'], object: ['w', 'd', 'h', 'z'], structure: ['width', 'depth', 'height'] };
export function sizeKeys(p, ref) {
  const it = getItem(p, ref);
  if (!it || !it.dims) return [];
  return (SIZE_KEYS[it.kind] || []).filter((k) => it.dims[k]);
}
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.13;
// Other items of the same kind, best matches first: same schedule tag, same spec, same planned size.
export function sameKind(p, ref) {
  const it = getItem(p, ref);
  if (!it || !it.dims) return [];
  let pool = [];
  if (it.kind === 'opening') pool = p.openings.filter((o) => o.type === it.type);
  else if (it.kind === 'feature') pool = p.rooms.flatMap((r) => r.features || []);
  else if (it.kind === 'room') pool = p.rooms;
  else if (it.kind === 'object') pool = p.objects.filter((o) => o.track && o.dims && (o.cat || '') === (it.cat || ''));
  else if (it.kind === 'structure') pool = p.structures.filter((o) => o.type === it.type);
  const pw = (x, k) => x.dims && x.dims[k] ? x.dims[k].plan : null;
  const wk = it.kind === 'object' ? 'w' : 'width', hk = it.kind === 'object' ? 'h' : it.kind === 'room' ? 'h' : 'height';
  return pool.filter((o) => o !== it && o.dims).map((o) => {
    let score = 0;
    if (it.tag && o.tag === it.tag) score += 3;
    if (it.spec && o.spec === it.spec) score += 2;
    if (it.kind === 'feature' && o.type === it.type) score += 1;
    if (near(pw(o, wk), pw(it, wk)) && (it.kind === 'room' || near(pw(o, hk), pw(it, hk)))) score += 2;
    return { ref: refOf(o), it: o, score };
  }).sort((a, b) => b.score - a.score || String(a.it.name).localeCompare(String(b.it.name)));
}
// Measured values of one key on matching items, grouped by value: [{ v, names, refs, score }]
export function copySuggestions(p, ref, key, max = 4) {
  const groups = [];
  for (const c of sameKind(p, ref)) {
    const d = c.it.dims[key];
    if (!isMeasured(d)) continue;
    const g = groups.find((x) => near(x.v, d.val));
    const short = c.it.kind === 'opening' ? c.it.id : c.it.name;
    if (g) { g.names.push(short); g.refs.push(c.ref); g.score = Math.max(g.score, c.score); }
    else groups.push({ v: d.val, names: [short], refs: [c.ref], score: c.score });
  }
  return groups.sort((a, b) => b.score - a.score || b.refs.length - a.refs.length).slice(0, max);
}

export function setMeasure(p, ref, key, inches, note) {
  return followRooms(p, () => setMeasureRaw(p, ref, key, inches, note));
}
function setMeasureRaw(p, ref, key, inches, note) {
  const it = getItem(p, ref);
  if (!it || !it.dims || !it.dims[key]) throw new Error('No such measurement');
  if (it.locked) throw new Error('Unlock this item first');
  const d = it.dims[key];
  d.hist = d.hist || [];
  if (d.val != null) d.hist.push({ v: d.val, at: d.at });
  if (d.hist.length > 20) d.hist.shift();
  d.val = inches;
  d.at = new Date().toISOString();
  if (note) d.note = note;
  if (it.kind === 'object') applyObjDim(p, it, key);
  touch(p);
}
export function clearMeasure(p, ref, key) {
  return followRooms(p, () => clearMeasureRaw(p, ref, key));
}
function clearMeasureRaw(p, ref, key) {
  const it = getItem(p, ref);
  if (!it || it.locked) return;
  const d = it.dims[key];
  if (d.val != null) { d.hist = d.hist || []; d.hist.push({ v: d.val, at: d.at, cleared: new Date().toISOString() }); }
  d.val = null; d.at = null;
  if (it.kind === 'object') applyObjDim(p, it, key);
  touch(p);
}
export function setLock(p, ref, on) {
  const it = getItem(p, ref);
  if (!it) return;
  it.locked = !!on;
  it.lockedAt = on ? new Date().toISOString() : null;
  touch(p);
}
export function touch(p) {
  p.meta = p.meta || {};
  p.meta.rev = (p.meta.rev || 0) + 1;
  p.meta.updated = new Date().toISOString();
}

/* ---------------- measure queue ---------------- */
export function allRefs(p) {
  const refs = ['house'];
  const M = houseM(p);
  p.rooms.forEach((r) => {
    refs.push('rm:' + r.id);
    (r.features || []).forEach((f) => refs.push('ft:' + f.id));
  });
  for (const w of WALL_ORDER) {
    p.openings.filter((o) => o.wall === w)
      .sort((a, b) => spanOnLine(a.dims, M.wallLen(w)).s - spanOnLine(b.dims, M.wallLen(w)).s)
      .forEach((o) => refs.push('op:' + o.id));
  }
  p.structures.forEach((s) => refs.push('st:' + s.id));
  p.objects.filter((o) => o.track).forEach((o) => refs.push('ob:' + o.id));
  return refs;
}
export function queue(p) {
  const out = [];
  for (const ref of allRefs(p)) {
    const it = getItem(p, ref);
    if (it.locked) continue;
    for (const s of slots(p, ref)) if (s.req && !doneBy(p, it, s.key)) out.push({ ref, key: s.key });
  }
  return out;
}
export function nextInItem(p, ref, afterKey) {
  const it = getItem(p, ref);
  const sl = slots(p, ref).filter((s) => s.req);
  const i = sl.findIndex((s) => s.key === afterKey);
  const rest = sl.slice(i + 1).concat(sl.slice(0, Math.max(i, 0)));
  const nx = rest.find((s) => !doneBy(p, it, s.key));
  return nx ? nx.key : null;
}
export function totals(p) {
  let dims = 0, done = 0, items = 0, locked = 0;
  for (const ref of allRefs(p)) {
    const st = status(p, ref);
    if (st.state === 'none') continue;
    items++; dims += st.total; done += st.done;
    if (st.state === 'locked') locked++;
  }
  return { dims, done, items, locked };
}

/* ---------------- finishes and colors ---------------- */
export const SURFACES = {
  house: [['body', 'Siding (body)'], ['trim', 'Trim and fascia'], ['accent', 'Entry accent (lap siding)'], ['roof', 'Roof'], ['skirting', 'Skirting'], ['lights', 'Coach lights']],
  door: [['door', 'Door'], ['frame', 'Frame and trim']],
  window: [['frame', 'Frame'], ['trim', 'Inside trim'], ['glass', 'Glass']],
  structure: [['surface', 'Surface']],
  room: [['walls', 'Walls'], ['ceiling', 'Ceiling'], ['floor', 'Floor'], ['trim', 'Trim and baseboard']],
  feature: [['door', 'Door'], ['trim', 'Casing']],
  object: [['color', 'Body'], ['top', 'Top']],
};
export function surfacesFor(it) {
  if (it.kind === 'opening') return it.type === 'window' ? SURFACES.window : SURFACES.door;
  return SURFACES[it.kind] || [];
}
export function finishById(p, id) { return (p.finishes || []).find((f) => f.id === id) || null; }
export function resolveColor(p, ref, fallback = '#999999') {
  if (!ref) return fallback;
  if (typeof ref === 'string' && ref.startsWith('f:')) { const f = finishById(p, ref.slice(2)); return f ? f.hex : fallback; }
  return ref;
}
export function colorLabel(p, ref) {
  if (!ref) return 'Not set';
  if (ref.startsWith('f:')) { const f = finishById(p, ref.slice(2)); return f ? f.name : 'Missing finish'; }
  return ref.toUpperCase();
}
export function getSurface(it, key) {
  if (it.kind === 'object') return key === 'top' ? (it.top ? it.top.color : null) : it.color;
  return it.finish ? it.finish[key] : null;
}
export function setSurface(p, it, key, ref) {
  if (it.kind === 'object') {
    if (key === 'top') { if (!ref) it.top = null; else it.top = Object.assign({ t: 1.5 }, it.top || {}, { color: ref }); }
    else it.color = ref;
  } else { it.finish = it.finish || {}; it.finish[key] = ref; }
  touch(p);
}
export function wallColorRef(p, room, edgeIdx) {
  const e = room.edges[edgeIdx];
  return (e && e.finish) || (room.finish && room.finish.walls) || 'f:wall';
}
export function finishUsage(p, fid) {
  const ref = 'f:' + fid, uses = [];
  const chk = (it, label) => { for (const [k, v] of Object.entries(it.finish || {})) if (v === ref) uses.push(label + ' · ' + k); };
  chk(p.house, 'House');
  p.openings.forEach((o) => chk(o, o.name));
  p.structures.forEach((s) => chk(s, s.name));
  p.rooms.forEach((r) => {
    chk(r, r.name);
    r.edges.forEach((e, i) => { if (e.finish === ref) uses.push(`${r.name} · wall ${i + 1}`); });
    (r.features || []).forEach((f) => chk(f, f.name));
  });
  p.objects.forEach((o) => { if (o.color === ref) uses.push(o.name); if (o.top && o.top.color === ref) uses.push(o.name + ' · top'); });
  return uses;
}

/* ---------------- derived scene for views ---------------- */
export function derive(p) {
  const M = houseM(p);
  const openings = p.openings.map((op) => {
    const len = M.wallLen(op.wall);
    const sp = spanOnLine(op.dims, len);
    const h = val(op.dims.height), sill = op.type === 'window' ? val(op.dims.sill) : 0;
    return { item: op, ref: 'op:' + op.id, wall: op.wall, len, ...sp, a: wallPoint(M, op.wall, sp.s), b: wallPoint(M, op.wall, sp.e), z0: sill, z1: sill + h };
  });
  const structures = p.structures.map((st) => {
    const len = M.wallLen(st.wall);
    const sp = spanOnLine(st.dims, len);
    const o = val(st.dims.out) || 0, dd = val(st.dims.depth);
    const corners = [wallOutPoint(M, st.wall, sp.s, o), wallOutPoint(M, st.wall, sp.e, o), wallOutPoint(M, st.wall, sp.e, o + dd), wallOutPoint(M, st.wall, sp.s, o + dd)];
    return { item: st, ref: 'st:' + st.id, ...sp, o, d: dd, corners, top: val(st.dims.height) };
  });
  const rooms = p.rooms.map((r) => ({ item: r, ref: 'rm:' + r.id, g: roomGeom(p, r, M) }));
  const features = [];
  rooms.forEach(({ item: r, g }) => {
    (r.features || []).forEach((f) => {
      const e = g.edges[f.edge];
      if (!e) return;
      const sp = spanOnLine(f.dims, e.len, 'fromStart', 'fromEnd');
      features.push({ item: f, ref: 'ft:' + f.id, room: r, edge: e, ...sp, a: add(e.a, mul(e.u, sp.s)), b: add(e.a, mul(e.u, sp.e)), z0: 0, z1: val(f.dims.height) });
    });
  });
  const objects = p.objects.map((o) => ({ item: o, ref: 'ob:' + o.id, corners: objCorners(o), box: objBox(o) }));
  return { M, openings, structures, rooms, features, objects };
}

// Openings and doors that sit on a given room edge, as holes in edge-local coords.
export function holesOnEdge(scene, edge, tolExt, tolInt = 7) {
  const holes = [];
  const lineHits = (a, b, tol) => {
    const d = sub(b, a);
    const L = Math.hypot(d[0], d[1]);
    if (L < 0.5) return null;
    const u = [d[0] / L, d[1] / L];
    if (Math.abs(cross(u, edge.u)) > 0.03) return null;
    const off = Math.abs(cross(sub(a, edge.a), edge.u));
    if (off > tol) return null;
    let t0 = dot(sub(a, edge.a), edge.u), t1 = dot(sub(b, edge.a), edge.u);
    if (t0 > t1) [t0, t1] = [t1, t0];
    t0 = Math.max(0, t0); t1 = Math.min(edge.len, t1);
    return t1 - t0 > 1 ? [t0, t1] : null;
  };
  for (const o of scene.openings) {
    const h = lineHits(o.a, o.b, tolExt + 4);
    if (h) holes.push({ t0: h[0], t1: h[1], z0: o.z0, z1: o.z1, ref: o.ref, kind: o.item.type });
  }
  for (const f of scene.features) {
    const h = lineHits(f.a, f.b, tolInt);
    if (h) holes.push({ t0: h[0], t1: h[1], z0: f.z0, z1: f.z1, ref: f.ref, kind: 'door' });
  }
  return holes;
}

// The stretches of a room wall free for furniture: the wall minus its doorways (and their casing).
// Windows stay part of the wall space. Returns [[t0, t1], ...] in edge-local inches.
export function wallSpaces(p, scene, edge) {
  const cw = trimSpec(p).cw;
  const doors = holesOnEdge(scene, edge, scene.M.ext).filter((h) => h.kind !== 'window').map((h) => [h.t0 - cw, h.t1 + cw]).sort((a, b) => a[0] - b[0]);
  const out = [];
  let t = 0;
  for (const [a, b] of doors) { if (a > t + 0.5) out.push([t, Math.min(a, edge.len)]); t = Math.max(t, b); }
  if (edge.len > t + 0.5) out.push([t, edge.len]);
  return out;
}
// Where to center an item of a given width along a wall: the middle of the free stretch it is in,
// else of the nearest one it fits in.
export function wallCenter(p, scene, edge, tc, w) {
  const sp = wallSpaces(p, scene, edge);
  if (!sp.length) return edge.len / 2;
  const fits = sp.filter(([a, b]) => b - a >= w - 0.01);
  const pool = fits.length ? fits : sp;
  const inSeg = pool.find(([a, b]) => tc >= a && tc <= b);
  const seg = inSeg || pool.slice().sort((x, y) => Math.min(Math.abs(tc - x[0]), Math.abs(tc - x[1])) - Math.min(Math.abs(tc - y[0]), Math.abs(tc - y[1])))[0];
  return (seg[0] + seg[1]) / 2;
}

/* ---------------- snapping ---------------- */
export function snapObject(p, scene, o, x, y, opt = {}) {
  const grid = opt.grid || 0, tol = opt.tol || 3;
  const test = Object.assign({}, o, { x, y });
  const rot = (((o.rot || 0) % 360) + 360) % 360;
  const axis = rot % 90 === 0;
  const guides = [];
  // Loose furniture on the floor stops at the baseboard; built-ins and wall-hung items go to the wall.
  const T = trimSpec(p);
  const off = !o.track && (o.z || 0) < T.bh ? T.bt : 0;
  if (axis) {
    const bb = objBox(test);
    const xs = [], ys = [];
    for (const { g } of scene.rooms) {
      for (const e of g.edges) {
        if (e.type === 'open') continue;
        if (Math.abs(e.u[1]) < 0.01) ys.push({ v: e.a[1] + e.n[1] * off, r: [Math.min(e.a[0], e.b[0]), Math.max(e.a[0], e.b[0])] });
        if (Math.abs(e.u[0]) < 0.01) xs.push({ v: e.a[0] + e.n[0] * off, r: [Math.min(e.a[1], e.b[1]), Math.max(e.a[1], e.b[1])] });
      }
    }
    for (const so of scene.objects) {
      if (so.item.id === o.id || !!so.item.dev !== !!o.dev) continue; // wall devices only line up with each other
      xs.push({ v: so.box[0], r: [so.box[1], so.box[3]] }, { v: so.box[2], r: [so.box[1], so.box[3]] });
      ys.push({ v: so.box[1], r: [so.box[0], so.box[2]] }, { v: so.box[3], r: [so.box[0], so.box[2]] });
    }
    const near = (lines, lo, hi, rlo, rhi) => {
      let best = null;
      for (const L of lines) {
        if (L.r[1] < rlo - 24 || L.r[0] > rhi + 24) continue;
        for (const edgeV of [lo, hi]) {
          const dd = L.v - edgeV;
          if (Math.abs(dd) <= tol && (!best || Math.abs(dd) < Math.abs(best.dd))) best = { dd, v: L.v };
        }
      }
      return best;
    };
    const sx = near(xs, bb[0], bb[2], bb[1], bb[3]);
    const sy = near(ys, bb[1], bb[3], bb[0], bb[2]);
    if (sx) { x += sx.dd; guides.push({ axis: 'x', v: sx.v }); }
    else if (grid) { const nx = Math.round(bb[0] / grid) * grid; x += nx - bb[0]; }
    if (sy) { y += sy.dd; guides.push({ axis: 'y', v: sy.v }); }
    else if (grid) { const ny = Math.round(bb[1] / grid) * grid; y += ny - bb[1]; }
  } else if (grid) {
    x = Math.round(x / grid) * grid; y = Math.round(y / grid) * grid;
  }
  return { x, y, guides };
}

/* ---------------- clearances ---------------- */
// What is around an item, in its own four directions (L/R along its width, B/F along its depth):
// the nearest wall face or other item at an overlapping height, and the gap to it.
// [{ dir, gap, from, to, n, target: { kind: 'wall'|'item', ref, name, e } }] in plan coords.
export function clearances(p, scene, o, opt = {}) {
  const max = opt.max || 600;
  const a = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const toL = (q) => { const dx = q[0] - o.x, dy = q[1] - o.y; return [dx * c + dy * s, -dx * s + dy * c]; };
  const toW = (q) => [o.x + q[0] * c - q[1] * s, o.y + q[0] * s + q[1] * c];
  const vecW = (q) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
  const z0 = o.z || 0, z1 = z0 + o.h, flat = o.h < 1.5;
  const segs = [];
  for (const { item: r, g } of scene.rooms) for (const e of g.edges) {
    if (e.type === 'open') continue;
    segs.push({ a: toL(e.a), b: toL(e.b), t: { kind: 'wall', ref: 'rm:' + r.id, e: e.i, name: `${r.name} wall ${e.i + 1}` } });
  }
  if (!flat) {
    for (const so of scene.objects) {
      const q = so.item;
      if (q.id === o.id || q.h < 1.5) continue; // rugs lie under things
      if (!!q.dev !== !!o.dev) continue; // outlets and vents never block furniture, and furniture is not measured to them
      const qz0 = q.z || 0, qz1 = qz0 + q.h;
      if (qz1 <= z0 + 0.5 || qz0 >= z1 - 0.5) continue; // different heights: an upper cabinet over a counter
      const C = so.corners.map(toL);
      for (let i = 0; i < 4; i++) segs.push({ a: C[i], b: C[(i + 1) % 4], t: { kind: 'item', ref: so.ref, name: q.name } });
    }
  }
  const hw = o.w / 2, hd = o.d / 2, out = [];
  for (const [dir, ax, sg] of [['L', 0, -1], ['R', 0, 1], ['B', 1, -1], ['F', 1, 1]]) {
    const face = sg * (ax === 0 ? hw : hd), half = ax === 0 ? hd : hw;
    let best = null;
    const consider = (gap, other, t) => {
      if (gap < -0.5 || gap > max) return;
      gap = Math.max(0, gap);
      if (!best || gap < best.gap - 1e-6 || (Math.abs(gap - best.gap) <= 1e-6 && Math.abs(other) < Math.abs(best.other))) best = { gap, other, t };
    };
    for (const S of segs) {
      const oa = S.a[1 - ax], ob = S.b[1 - ax], pa = S.a[ax], pb = S.b[ax];
      let t0 = 0, t1 = 1;
      if (Math.abs(ob - oa) < 1e-9) { if (oa < -half || oa > half) continue; }
      else {
        let ta = (-half - oa) / (ob - oa), tb = (half - oa) / (ob - oa);
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(0, ta); t1 = Math.min(1, tb);
        if (t0 > t1) continue;
      }
      const o0 = oa + (ob - oa) * t0, o1 = oa + (ob - oa) * t1;
      if (Math.abs(pb - pa) < 1e-6) consider((pa - face) * sg, Math.max(Math.min(o0, o1), Math.min(Math.max(o0, o1), 0)), S.t); // square to the line: aim at the middle
      else for (const t of [t0, t1]) consider((pa + (pb - pa) * t - face) * sg, oa + (ob - oa) * t, S.t);
    }
    if (!best) continue;
    const f = ax === 0 ? [face, best.other] : [best.other, face];
    const to = ax === 0 ? [face + sg * best.gap, best.other] : [best.other, face + sg * best.gap];
    out.push({ dir, gap: best.gap, from: toW(f), to: toW(to), n: vecW(ax === 0 ? [sg, 0] : [0, sg]), target: best.t });
  }
  return out;
}
/* ---------------- no overlap ---------------- */
// Things an item cannot pass through, as convex outlines on the plan: other items at an
// overlapping height, wall bodies (open through doorways), baseboards for floor-level items,
// and window and door casings at their heights. Window coverings, wireframes and rugs are exempt.
// Electrical devices and vents sit on or in a wall, floor or ceiling, so they never block anything.
export const physical = (o) => !o.wire && !o.dev && o.cat !== 'covering' && o.h >= 1.5;
export function obstacles(p, scene, o) {
  const out = [];
  if (!physical(o)) return out;
  const z0 = o.z || 0, z1 = z0 + o.h;
  const over = (a, b) => b > z0 + 0.25 && a < z1 - 0.25;
  for (const so of scene.objects) {
    const q = so.item;
    if (q.id === o.id || !physical(q)) continue;
    const qz = q.z || 0;
    if (!over(qz, qz + q.h)) continue;
    out.push({ poly: so.corners, kind: 'item', name: q.name });
  }
  const T = trimSpec(p), M = scene.M;
  const trim = !o.track; // built-ins are scribed to the wall; furniture meets the trim
  for (const { item: r, g } of scene.rooms) {
    for (const e of g.edges) {
      if (e.type === 'open') continue;
      const th = e.type === 'ext' ? M.ext : 4.5;
      const band = (t0, t1, q0, q1) => {
        t0 = Math.max(0, t0); t1 = Math.min(e.len, t1);
        if (t1 - t0 < 0.01) return null;
        const P = (t, q) => [e.a[0] + e.u[0] * t + e.n[0] * q, e.a[1] + e.u[1] * t + e.n[1] * q];
        return [P(t0, q0), P(t1, q0), P(t1, q1), P(t0, q1)];
      };
      const holes = holesOnEdge(scene, e, M.ext).slice().sort((a, b) => a.t0 - b.t0);
      // the wall itself, open through doorways up to their head
      let t = 0;
      const doors = holes.filter((h) => h.z0 < 1 && z0 < h.z1 - 0.25);
      for (const h of doors) { const b = band(t, h.t0, -th, 0); if (b) out.push({ poly: b, kind: 'wall', name: `${r.name} wall ${e.i + 1}` }); t = Math.max(t, h.t1); }
      const b = band(t, e.len, -th, 0); if (b) out.push({ poly: b, kind: 'wall', name: `${r.name} wall ${e.i + 1}` });
      if (!trim) continue;
      if (z0 < T.bh) {
        let s0 = 0;
        for (const h of holes.filter((x) => x.z0 < 1)) { const bb = band(s0, h.t0 - T.cw, 0, T.bt); if (bb) out.push({ poly: bb, kind: 'trim', name: 'baseboard' }); s0 = Math.max(s0, h.t1 + T.cw); }
        const bb = band(s0, e.len, 0, T.bt); if (bb) out.push({ poly: bb, kind: 'trim', name: 'baseboard' });
      }
      for (const h of holes) {
        const door = h.z0 < 1, top = h.z1 + T.ch, bot = door ? 0 : h.z0 - T.cw;
        const push = (t0, t1, a, c) => { if (!over(a, c)) return; const bb = band(t0, t1, 0, T.ct); if (bb) out.push({ poly: bb, kind: 'trim', name: 'casing' }); };
        push(h.t0 - T.cw, h.t0, bot, top); push(h.t1, h.t1 + T.cw, bot, top); // sides
        push(h.t0 - T.cw, h.t1 + T.cw, h.z1, top); // head
        if (!door) push(h.t0 - T.cw, h.t1 + T.cw, bot, h.z0); // under a window
      }
    }
  }
  return out;
}
// Separating-axis test of two convex outlines: null when apart, else the shortest push for a out of b.
function sat(a, b) {
  let best = null;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i], p1 = poly[(i + 1) % poly.length];
      let nx = -(p1[1] - p0[1]), ny = p1[0] - p0[0];
      const L = Math.hypot(nx, ny);
      if (L < 1e-9) continue;
      nx /= L; ny /= L;
      let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
      for (const q of a) { const v = q[0] * nx + q[1] * ny; amin = Math.min(amin, v); amax = Math.max(amax, v); }
      for (const q of b) { const v = q[0] * nx + q[1] * ny; bmin = Math.min(bmin, v); bmax = Math.max(bmax, v); }
      const o = Math.min(amax, bmax) - Math.max(amin, bmin);
      if (o <= 0.01) return null;
      if (!best || o < best.d) best = { d: o, n: [nx, ny] };
    }
  }
  return best;
}
const centroid = (poly) => [poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length];
export function overlapAt(p, scene, o, x, y, obs) {
  const C = objCorners(Object.assign({}, o, { x, y }));
  for (const ob of obs || obstacles(p, scene, o)) if (sat(C, ob.poly)) return ob;
  return null;
}
// Push an item at (x, y) out of whatever it overlaps, toward the side `from` was on.
function pushOut(o, x, y, obs, from) {
  for (let it = 0; it < 12; it++) {
    const C = objCorners(Object.assign({}, o, { x, y }));
    let hit = null;
    for (const ob of obs) { const r = sat(C, ob.poly); if (r && (!hit || r.d > hit.r.d)) hit = { ob, r }; }
    if (!hit) return { x, y, ok: true };
    const oc = centroid(hit.ob.poly), ref = from || [x, y];
    const sg = (ref[0] - oc[0]) * hit.r.n[0] + (ref[1] - oc[1]) * hit.r.n[1] >= 0 ? 1 : -1;
    x += hit.r.n[0] * sg * (hit.r.d + 0.002); y += hit.r.n[1] * sg * (hit.r.d + 0.002);
  }
  return { x, y, ok: !obs.some((ob) => sat(objCorners(Object.assign({}, o, { x, y })), ob.poly)) };
}
// Move an item from where it is toward (x, y) without passing through anything: small steps,
// each pushed out of what it touches, so it slides along walls and stops at items.
// Returns { x, y, blocked: obstacle or null }.
export function moveClear(p, scene, o, x, y, opt = {}) {
  let obs = opt.obs || obstacles(p, scene, o);
  let cx = o.x, cy = o.y;
  // whatever it already overlaps where it starts does not hold it, so it can be moved clear
  const C0 = objCorners(o);
  obs = obs.filter((ob) => !sat(C0, ob.poly));
  if (!obs.length) return { x, y, blocked: null };
  const step = Math.max(0.5, Math.min(3, Math.min(o.w, o.d) / 3));
  let tx = x, ty = y, blocked = null;
  for (let guard = 0; guard < 800; guard++) {
    const dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy);
    if (d < 1e-4) break;
    const k = Math.min(1, step / d), nx = cx + dx * k, ny = cy + dy * k;
    const hit = overlapAt(p, scene, o, nx, ny, obs);
    if (!hit) { cx = nx; cy = ny; continue; }
    blocked = hit;
    const r = pushOut(o, nx, ny, obs, [cx, cy]);
    if (!r.ok || Math.hypot(r.x - cx, r.y - cy) > step * 2) break;
    const px = r.x - nx, py = r.y - ny, pl = Math.hypot(px, py);
    const moved = Math.hypot(r.x - cx, r.y - cy);
    cx = r.x; cy = r.y;
    // slide: drop the part of the remaining move that goes into what it hit
    if (pl > 1e-9) { const ux = px / pl, uy = py / pl, into = (tx - cx) * ux + (ty - cy) * uy; if (into < 0) { tx -= ux * into; ty -= uy * into; } }
    if (moved < 1e-4 && Math.hypot(tx - cx, ty - cy) > 1e-4 && guard > 4) {
      // wedged in a corner: stop here
      const t2 = overlapAt(p, scene, o, cx + (tx - cx) * Math.min(1, step / Math.hypot(tx - cx, ty - cy)), cy + (ty - cy) * Math.min(1, step / Math.hypot(tx - cx, ty - cy)), obs);
      if (t2) break;
    }
  }
  return { x: cx, y: cy, blocked };
}
// After a turn or a size change: nudge it out of anything it now overlaps.
export function settleInPlace(p, scene, o) {
  const obs = obstacles(p, scene, o);
  if (!overlapAt(p, scene, o, o.x, o.y, obs)) return null;
  const r = pushOut(o, o.x, o.y, obs, null);
  if (r.ok) { o.x = Math.round(r.x * 16) / 16; o.y = Math.round(r.y * 16) / 16; }
  return r.ok ? 'moved' : 'stuck';
}

// Loose floor items stop at the baseboard, the rest go to the wall face.
export function wallStop(p, o) { const T = trimSpec(p); return !o.track && (o.z || 0) < T.bh ? T.bt : 0; }

// ids made by newId('o') on a device: 'o' + time + random
export const USER_ID = /^o[0-9a-z]{10,}$/;
export function newId(prefix = 'o') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

export function newObject(p, init = {}) {
  const o = Object.assign({
    id: newId('o'), kind: 'object', name: 'New item', cat: 'furniture', room: null,
    x: 0, y: 0, z: 0, w: 36, d: 24, h: 30, rot: 0,
    color: '#7E95AD', opacity: 0.9, wire: false, top: null, label: true,
    track: false, dims: null, locked: false, pinned: false, note: '',
  }, init);
  if (!o.room) { const r = roomOfPoint(p, [o.x, o.y]); o.room = r ? r.id : null; }
  return o;
}
