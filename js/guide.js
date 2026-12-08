// Where a measurement is taken: the line to tape, on the plan or on a wall elevation.
// Used to highlight it on the drawing while its keypad is open, and for the small
// locator picture inside the keypad.
//   plan guide: { view: 'plan', lines: [[a, b]], ghost: [[a, b]] }            plan coords (inches)
//   elev guide: { view: 'elev', ctx, lines: [[[X, z], [X, z]]], ghost: [...] } X along the drawn wall, z up
//   sketch:     { view: 'sketch', box, rects: [[x0, z0, x1, z1, fill]], lines, where }  keypad picture only
import * as m from './model.js';

const FLIP = { back: true, right: true, front: false, left: false };
const extX = (M, w) => { const len = w === 'back' || w === 'front' ? M.L : M.D; return (t) => (FLIP[w] ? len - t : t); };
// a room wall as drawn from inside: edge-local t -> drawn X
function roomT(e) {
  const rv = [e.n[1], -e.n[0]];
  const du = e.u[0] * rv[0] + e.u[1] * rv[1];
  return (t) => (du < 0 ? e.len - t : t);
}
// Which room walls show this window, door or interior door from inside.
function insideViews(sc, ref) {
  const out = [];
  for (const r of sc.rooms) {
    for (const e of r.g.edges) {
      if (e.type === 'open') continue;
      const h = m.holesOnEdge(sc, e, sc.M.ext).find((x) => x.ref === ref);
      if (h) out.push({ ctx: { room: r.item.id, edge: e.i }, e, h, T: roomT(e) });
    }
  }
  return out;
}
const same = (a, b) => !!a && !!b && (a.room != null ? a.room === b.room && a.edge === b.edge : a.wall === b.wall && b.room == null);

// prefer: the elevation on screen, so a measurement there is shown there when it can be
export function measureGuide(app, ref, key, prefer) {
  const p = app.p, sc = app.scene, M = sc.M, it = m.getItem(p, ref);
  if (!it) return null;
  const P = (lines, ghost = []) => ({ view: 'plan', lines, ghost });
  const E = (ctx, lines, ghost = []) => ({ view: 'elev', ctx, lines, ghost });
  const T = m.trimSpec(p);

  if (it.kind === 'house') {
    const W = m.WALLS[key];
    if (W && prefer && prefer.wall === key) return E(prefer, [[[0, 0], [M.wallLen(key), 0]]]);
    if (W) return P([[M.corner(W.a), M.corner(W.b)]]);
    const SQ = { sqA: ['A', [1, 0], [0, 1]], sqB: ['B', [-1, 0], [0, 1]], sqC: ['C', [-1, 0], [0, -1]], sqD: ['D', [1, 0], [0, -1]] };
    if (SQ[key]) {
      const [c, u8, u6] = SQ[key], o = M.corner(c);
      const a = [o[0] + u8[0] * 96, o[1] + u8[1] * 96], b = [o[0] + u6[0] * 72, o[1] + u6[1] * 72];
      return P([[a, b]], [[o, a], [o, b]]);
    }
    if (key === 'ceilH') {
      // on the wall on screen, else the family room's longest wall
      const rr = (prefer && prefer.room != null && sc.rooms.find((x) => x.item.id === prefer.room)) || sc.rooms.find((x) => x.item.id === app.room) || sc.rooms.slice().sort((a, b) => b.g.area - a.g.area)[0];
      if (!rr) return null;
      const edge = prefer && prefer.room === rr.item.id ? prefer.edge : rr.g.edges.filter((x) => x.type !== 'open').sort((a, b) => b.len - a.len)[0].i;
      const e = rr.g.edges[edge], x = Math.min(30, e.len * 0.2);
      return E({ room: rr.item.id, edge }, [[[x, 0], [x, m.val(it.dims.ceilH)]]]);
    }
    if (key === 'diagAC') return P([[M.corner('A'), M.corner('C')]]);
    if (key === 'diagBD') return P([[M.corner('B'), M.corner('D')]]);
    const door = sc.openings.find((o) => p.house.entry && o.item.id === p.house.entry.door) || sc.openings.find((o) => o.item.type !== 'window');
    if (key === 'floorH' || key === 'wallH') {
      const w = door ? door.wall : 'front', X = extX(M, w);
      const x = door ? Math.min(X(door.s), X(door.e)) - 30 : 30;
      return E({ wall: w }, [key === 'floorH' ? [[x, -M.floorH], [x, 0]] : [[x, 0], [x, M.wallH]]]);
    }
    if (key === 'caseT') {
      // section through a casing beside an opening, seen from above
      return { view: 'sketch', where: 'casing beside an opening, seen from above', box: [-12, -5, 6, 1.6], rects: [[-12, -4.5, 0, 0, 'wall'], [0, -4.5, 6, -4.4, 'none'], [-T.cw, 0, 0, T.ct, 'trim']], lines: [[[-T.cw - 0.9, 0], [-T.cw - 0.9, T.ct]]], ghost: [] };
    }
    if (key === 'baseT') {
      return { view: 'sketch', where: 'baseboard seen from the side', box: [-7, -1, 6, 8], rects: [[-6.5, 0, 0, 8, 'wall'], [0, 0, T.bt, T.bh, 'trim'], [-7, -1, 6, 0, 'floor']], lines: [[[0, T.bh + 0.9], [T.bt, T.bh + 0.9]]], ghost: [] };
    }
    if (key === 'extWall' && door) return P([[m.wallOutPoint(M, door.wall, door.s, 0), m.wallOutPoint(M, door.wall, door.s, -M.ext)]]);
    if (key === 'caseW' || key === 'caseHead' || key === 'baseH') {
      const f = sc.features[0];
      if (!f) return null;
      const Tm = roomT(f.edge), xl = Math.min(Tm(f.s), Tm(f.e)), xr = Math.max(Tm(f.s), Tm(f.e)), ctx = { room: f.room.id, edge: f.edge.i };
      if (key === 'caseW') return E(ctx, [[[xr, f.z1 * 0.55], [xr + T.cw, f.z1 * 0.55]]]);
      if (key === 'caseHead') return E(ctx, [[[(xl + xr) / 2, f.z1], [(xl + xr) / 2, f.z1 + T.ch]]]);
      const x = xl - T.cw > 30 ? xl - T.cw - 14 : xr + T.cw + 14;
      return E(ctx, [[[x, 0], [x, T.bh]]]);
    }
    return null;
  }

  if (it.kind === 'opening') {
    const o = sc.openings.find((x) => x.ref === ref);
    if (!o) return null;
    const W = m.WALLS[o.wall];
    const out = (t) => m.wallOutPoint(M, o.wall, t, 0);
    // along the wall, drawn on the outside elevation when that is on screen
    if (prefer && prefer.wall === o.wall && (key === 'fromA' || key === 'width' || key === 'fromB')) {
      const X = extX(M, o.wall), len = M.wallLen(o.wall);
      const seg = { fromA: [0, o.s], width: [o.s, o.e], fromB: [o.e, len] }[key];
      return E(prefer, [[[X(seg[0]), 0], [X(seg[1]), 0]]]);
    }
    if (key === 'fromA') return P([[M.corner(W.a), out(o.s)]]);
    if (key === 'width') return P([[out(o.s), out(o.e)]]);
    if (key === 'fromB') return P([[out(o.e), M.corner(W.b)]]);
    const ext = () => { const X = extX(M, o.wall), xr = Math.max(X(o.s), X(o.e)); return { ctx: { wall: o.wall }, xl: Math.min(X(o.s), X(o.e)), xr, z0: o.z0, z1: o.z1 }; };
    const ins = insideViews(sc, ref).map((v) => ({ ctx: v.ctx, xl: Math.min(v.T(v.h.t0), v.T(v.h.t1)), xr: Math.max(v.T(v.h.t0), v.T(v.h.t1)), z0: v.h.z0, z1: v.h.z1 }));
    // the frame height reads best from outside; the rest are taken inside
    let V = key === 'height' ? ext() : ins[0] || ext();
    if (prefer) { const pv = [ext(), ...ins].find((x) => same(x.ctx, prefer)); if (pv) V = pv; }
    const { ctx, xl, xr, z0, z1 } = V, cx = (xl + xr) / 2;
    const floor = z0 < 1;
    if (key === 'height') return E(ctx, [[[xr, z0], [xr, z1]]]);
    if (key === 'sill') return E(ctx, [[[cx, 0], [cx, z0]]]);
    if (key === 'opW') return E(ctx, [[[xl, (z0 + z1) / 2], [xr, (z0 + z1) / 2]]]);
    if (key === 'opH') return E(ctx, [[[cx, z0], [cx, z1]]]);
    if (key === 'inW') { const z = z0 + (z1 - z0) * 0.3; return E(ctx, [[[xl - T.cw, z], [xr + T.cw, z]]]); }
    if (key === 'inH') return E(ctx, [[[xl - T.cw, floor ? 0 : z0 - T.cw], [xl - T.cw, z1 + T.ch]]]);
    return null;
  }

  if (it.kind === 'structure') {
    const st = sc.structures.find((x) => x.ref === ref);
    if (!st) return null;
    const W = m.WALLS[it.wall], q = st.o, at = (t, qq) => m.wallOutPoint(M, it.wall, t, qq), len = M.wallLen(it.wall);
    if (key === 'fromA') return P([[at(0, q), at(st.s, q)]], q > 0 ? [[M.corner(W.a), at(0, q)]] : []);
    if (key === 'width') return P([[at(st.s, q), at(st.e, q)]]);
    if (key === 'fromB') return P([[at(st.e, q), at(len, q)]], q > 0 ? [[M.corner(W.b), at(len, q)]] : []);
    const cs = (st.s + st.e) / 2;
    if (key === 'depth') return P([[at(cs, q), at(cs, q + st.d)]]);
    if (key === 'out') return P([[at(cs, 0), at(cs, q)]]);
    if (key === 'height') { const X = extX(M, it.wall), x = X(cs); return E({ wall: it.wall }, [[[x, -M.floorH], [x, (st.top || 4) - M.floorH]]]); }
    return null;
  }

  if (it.kind === 'room') {
    const r = sc.rooms.find((x) => x.ref === ref);
    if (!r) return null;
    const sl = m.spanLine(p, it, key);
    if (sl) return P([sl]);
    const mt = /^e(\d+)$/.exec(key);
    if (mt) {
      const e = r.g.edges[+mt[1]];
      if (!e) return null;
      if (prefer && prefer.room === it.id && prefer.edge === e.i) return E(prefer, [[[0, 0], [e.len, 0]]]);
      return P([[e.a, e.b]]);
    }
    if (key === 'h') {
      // the wall on screen, else the longest wall of the room
      const longest = r.g.edges.filter((x) => x.type !== 'open').sort((a, b) => b.len - a.len)[0] || r.g.edges[0];
      const edge = prefer && prefer.room === it.id ? prefer.edge : app.view === 'elev' && app.room === it.id ? Math.min(app.ui.elevEdge || 0, r.g.edges.length - 1) : longest.i;
      const e = r.g.edges[edge];
      const x = Math.min(30, e.len * 0.2);
      return E({ room: it.id, edge }, [[[x, 0], [x, m.val(it.dims.h)]]]);
    }
    return null;
  }

  if (it.kind === 'feature') {
    const f = sc.features.find((x) => x.ref === ref);
    if (!f) return null;
    const e = f.edge;
    if (prefer && prefer.room === f.room.id && prefer.edge === e.i && (key === 'fromStart' || key === 'width' || key === 'fromEnd')) {
      const Tm = roomT(e), seg = { fromStart: [0, f.s], width: [f.s, f.e], fromEnd: [f.e, e.len] }[key];
      return E(prefer, [[[Tm(seg[0]), 0], [Tm(seg[1]), 0]]]);
    }
    if (key === 'fromStart') return P([[e.a, f.a]]);
    if (key === 'width') return P([[f.a, f.b]]);
    if (key === 'fromEnd') return P([[f.b, e.b]]);
    if (key === 'height') {
      let ctx = { room: f.room.id, edge: e.i }, Tm = roomT(e), t0 = f.s, t1 = f.e;
      // seen from the other room through the doorway, when that is the wall on screen
      if (prefer && !same(prefer, ctx)) { const v = insideViews(sc, ref).find((x) => same(x.ctx, prefer)); if (v) { ctx = v.ctx; Tm = v.T; t0 = v.h.t0; t1 = v.h.t1; } }
      const xr = Math.max(Tm(t0), Tm(t1));
      return E(ctx, [[[xr, 0], [xr, f.z1]]]);
    }
    return null;
  }

  if (it.kind === 'object') {
    const so = sc.objects.find((x) => x.ref === ref);
    if (!so) return null;
    const C = so.corners, bb = so.box, rb = m.objRoomBox(p, it);
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    if (key.startsWith('gap:')) { const c = m.clearances(p, sc, it).find((x) => x.dir === key.slice(4)); return c ? P([[c.from, c.to]]) : null; }
    if (key === 'w') return P([[C[0], C[1]]]);
    if (key === 'd') return P([[C[1], C[2]]]);
    if (key === 'offL') return P([[[rb[0], cy], [bb[0], cy]]]);
    if (key === 'offR') return P([[[bb[2], cy], [rb[2], cy]]]);
    if (key === 'offB') return P([[[cx, rb[1]], [cx, bb[1]]]]);
    if (key === 'offF') return P([[[cx, bb[3]], [cx, rb[3]]]]);
    if (key === 'h' || key === 'z') {
      // the room wall the item stands nearest to
      const r = sc.rooms.find((x) => x.item.id === it.room) || sc.rooms.find((x) => m.pointInPoly([it.x, it.y], x.g.pts));
      if (!r) return null;
      let best = null;
      for (const e of r.g.edges) {
        if (e.type === 'open') continue;
        const ds = C.map((c) => (c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
        const ts = C.map((c) => (c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]);
        if (Math.max(...ts) < 0 || Math.min(...ts) > e.len) continue;
        const d = Math.min(...ds);
        if (d < -1 || d > 60) continue;
        if (!best || d < best.d) best = { e, d, t0: Math.min(...ts), t1: Math.max(...ts) };
      }
      if (!best) {
        // free-standing (an island): a side view of the item alone
        const z = it.z || 0, w = it.w;
        return { view: 'sketch', where: `${it.name}, seen from the side`, box: [-w * 0.35, -6, w * 1.35, z + it.h + 8], rects: [[-w * 0.35, -6, w * 1.35, 0, 'floor'], [0, z, w, z + it.h, 'obj']],
          lines: key === 'h' ? [[[w + 4, z], [w + 4, z + it.h]]] : [[[w + 4, 0], [w + 4, z]]], ghost: [] };
      }
      const Tm = roomT(best.e), xr = Math.min(best.e.len, Math.max(Tm(best.t0), Tm(best.t1)));
      const z = it.z || 0;
      const ctx = { room: r.item.id, edge: best.e.i };
      return key === 'h' ? E(ctx, [[[xr, z], [xr, z + it.h]]]) : E(ctx, [[[xr, 0], [xr, z]]]);
    }
    return null;
  }
  return null;
}

// The highlight, in drawing coords (elevations flip z). k = inches per screen pixel.
export function guideSvg(g, k, pal) {
  if (!g) return '';
  const D = g.view === 'plan' ? (q) => q : (q) => [q[0], -q[1]];
  let h = '<g class="mguide" pointer-events="none">';
  for (const [a0, b0] of g.ghost || []) {
    const a = D(a0), b = D(b0);
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${pal.sel}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${5 * k}" opacity="0.8"/>`;
  }
  for (const [a0, b0] of g.lines) {
    const a = D(a0), b = D(b0);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = L > 1e-6 ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0], n = [-u[1], u[0]];
    const t = 11 * k;
    h += `<line class="mg-glow" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${pal.sel}" stroke-opacity="0.28" stroke-width="${18 * k}" stroke-linecap="round"/>`;
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#15201A" stroke-opacity="0.7" stroke-width="${7.5 * k}" stroke-linecap="round"/>`;
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${pal.sel}" stroke-width="${4.5 * k}" stroke-linecap="round"/>`;
    for (const q of [a, b]) {
      h += `<line x1="${q[0] - n[0] * t}" y1="${q[1] - n[1] * t}" x2="${q[0] + n[0] * t}" y2="${q[1] + n[1] * t}" stroke="#15201A" stroke-opacity="0.7" stroke-width="${6 * k}" stroke-linecap="round"/>`;
      h += `<line x1="${q[0] - n[0] * t}" y1="${q[1] - n[1] * t}" x2="${q[0] + n[0] * t}" y2="${q[1] + n[1] * t}" stroke="${pal.sel}" stroke-width="${3.4 * k}" stroke-linecap="round"/>`;
    }
  }
  return h + '</g>';
}
export function guideBox(g) {
  if (g.box) return [g.box[0], -g.box[3], g.box[2], -g.box[1]];
  const pts = [...g.lines, ...(g.ghost || [])].flat().map((q) => (g.view === 'plan' ? q : [q[0], -q[1]]));
  return m.bbox(pts);
}
export const guideCtxMatches = (g, ctx) => !!g && g.view === 'elev' && same(g.ctx, ctx);
