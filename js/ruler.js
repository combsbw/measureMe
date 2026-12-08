// Rulers and span calculations.
// A ruler is a list of points (2 = simple ruler, 3+ = multi-leg span). Each point can attach to
// something real (a wall, corner, window edge, door jamb, item) so it follows changes.
// analyzeRuler() works out which measurements the result depends on, by nudging each related
// dimension and watching the result, and reports what still has to be measured.
import * as m from './model.js';
import { fmtDim } from './measure.js';

export const newRulerId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
export function ensureRulers(p) { return m.migrate(p); }

/* ======================= plan anchors =======================
   {x,y} free · {hc} house corner · {hw, f} outside face of a wall · {op, s, q} window or door edge
   {ft, s} interior door jamb · {rm, e, f} point on a room wall · {ob, fu, fv} point on an item */
export function planPoint(sc, an, drag) {
  const M = sc.M;
  if (an.hc) return M.corner(an.hc);
  if (an.hw) return m.wallPoint(M, an.hw, an.f * (an.hw === 'back' || an.hw === 'front' ? M.L : M.D));
  if (an.op) {
    const o = sc.openings.find((x) => x.item.id === an.op);
    if (o) return m.wallOutPoint(M, o.wall, an.s === 'e' ? o.e : o.s, an.q === 'in' ? -M.ext : 0);
  }
  if (an.ft) {
    const f = sc.features.find((x) => x.item.id === an.ft);
    if (f) return (an.s === 'e' ? f.b : f.a).slice();
  }
  if (an.ob) {
    const so = sc.objects.find((o) => o.item.id === an.ob);
    if (so) {
      const o = drag && drag.id === an.ob ? Object.assign({}, so.item, { x: drag.x, y: drag.y }) : so.item;
      const r = ((o.rot || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
      const lx = an.fu * o.w, ly = an.fv * o.d;
      return [o.x + lx * c - ly * s, o.y + lx * s + ly * c];
    }
  }
  if (an.rm) {
    const r = sc.rooms.find((x) => x.item.id === an.rm);
    const e = r && r.g.edges[an.e];
    if (e) return [e.a[0] + e.u[0] * e.len * an.f, e.a[1] + e.u[1] * e.len * an.f];
  }
  return [an.x || 0, an.y || 0];
}
export const isAttached = (an) => !!(an.ob || an.rm || an.op || an.ft || an.hc || an.hw || an.ta || an.za);
export const planAttached = (an) => !!(an.ob || an.rm || an.op || an.ft || an.hc || an.hw);

/* ======================= 3D anchors =======================
   A plan anchor (above) for where it is on the floor plan, plus a height:
   z (inches above the finished floor) and optionally za, what the height follows:
   {k:'floor'} · {k:'ceil', rm} · {k:'grade'} · {k:'eave'} · {k:'hole', ref, side:'b'|'t'} · {k:'obj', ob, side:'b'|'t'} */
export function heightOf(sc, an, drag) {
  const za = an.za, z = an.z || 0;
  if (!za) return z;
  if (za.k === 'floor') return 0;
  if (za.k === 'ceil') { const r = sc.rooms.find((x) => x.item.id === za.rm); return r ? m.val(r.item.dims.h) : z; }
  if (za.k === 'grade') return -sc.M.floorH;
  if (za.k === 'eave') return sc.M.wallH;
  if (za.k === 'hole') { const o = sc.openings.find((x) => x.ref === za.ref) || sc.features.find((x) => x.ref === za.ref); return o ? (za.side === 't' ? o.z1 : o.z0) : z; }
  if (za.k === 'obj') {
    const so = sc.objects.find((x) => x.item.id === za.ob);
    if (!so) return z;
    const o = so.item, z0 = o.z || 0;
    return za.side === 't' ? z0 + o.h : z0;
  }
  return z;
}
export const point3 = (sc, an, drag) => { const q = planPoint(sc, an, drag); return [q[0], q[1], heightOf(sc, an, drag)]; };
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
export function describeAnchor(p, an) {
  if (an.lbl) return an.lbl;
  if (an.za && !an.ta) {
    const base = describeAnchor(p, Object.assign({}, an, { za: null, lbl: null }));
    const za = an.za, nm = (ref) => { const it = m.getItem(p, ref); return it ? it.name : ''; };
    const h = za.k === 'floor' ? 'floor' : za.k === 'ceil' ? 'ceiling' : za.k === 'grade' ? 'grade' : za.k === 'eave' ? 'eave'
      : za.k === 'hole' ? `${za.side === 't' ? 'top' : 'bottom'} of ${nm(za.ref)}` : za.k === 'obj' ? `${za.side === 't' ? 'top' : 'bottom'} of ${nm('ob:' + za.ob)}` : '';
    return h ? `${base}, ${h}` : base;
  }
  if (an.hc) return 'Corner ' + an.hc;
  if (an.op) { const o = p.openings.find((x) => x.id === an.op); return o ? o.name + ' edge' : 'Opening edge'; }
  if (an.ft) { const f = m.getItem(p, 'ft:' + an.ft); return f ? f.name + ' jamb' : 'Door jamb'; }
  if (an.ob) { const o = p.objects.find((x) => x.id === an.ob); return o ? o.name : 'Item'; }
  if (an.rm) { const r = p.rooms.find((x) => x.id === an.rm); return r ? `${r.name}, wall ${an.e + 1}` : 'Room wall'; }
  return 'Loose point';
}

/* ======================= elevation anchors =======================
   {t, z} plus optional per-axis attachments: ta (along the wall) and za (height).
   ta: {k:'start'|'end'} · {k:'hole', ref, side:'s'|'e'} · {k:'obj', ob, side:'min'|'max'}
   za: {k:'floor'|'ceil'|'grade'|'eave'} · {k:'hole', ref, side:'b'|'t'} · {k:'obj', ob, side:'b'|'t'} */
export function elevFrame(sc, ctx) {
  if (!ctx) return null;
  const M = sc.M;
  if (ctx.room != null) {
    const r = sc.rooms.find((x) => x.item.id === ctx.room);
    const e = r && r.g.edges[ctx.edge];
    if (!e) return null;
    const rv = [e.n[1], -e.n[0]];
    const flip = e.u[0] * rv[0] + e.u[1] * rv[1] < 0;
    return {
      ctx, len: e.len, e, room: r, M, H: m.val(r.item.dims.h),
      X: (t) => (flip ? e.len - t : t), T: (X) => (flip ? e.len - X : X),
      holes: () => m.holesOnEdge(sc, e, M.ext),
      objExt: (id) => {
        const so = sc.objects.find((o) => o.item.id === id);
        if (!so) return null;
        const ts = so.corners.map((c) => (c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]);
        return { t0: Math.min(...ts), t1: Math.max(...ts), z0: so.item.z || 0, z1: (so.item.z || 0) + so.item.h };
      },
    };
  }
  const w = ctx.wall;
  const len = w === 'back' || w === 'front' ? M.L : M.D;
  const flip = w === 'back' || w === 'right';
  return {
    ctx, len, M, wall: w,
    X: (t) => (flip ? len - t : t), T: (X) => (flip ? len - X : X),
    holes: () => sc.openings.filter((o) => o.wall === w).map((o) => ({ t0: o.s, t1: o.e, z0: o.z0, z1: o.z1, ref: o.ref, kind: o.item.type })),
    objExt: () => null,
  };
}
export function elevPoint(F, an) {
  let t = an.t || 0, z = an.z || 0;
  const ta = an.ta, za = an.za;
  if (ta) {
    if (ta.k === 'start') t = 0;
    else if (ta.k === 'end') t = F.len;
    else if (ta.k === 'hole') { const h = F.holes().find((x) => x.ref === ta.ref); if (h) t = ta.side === 'e' ? h.t1 : h.t0; }
    else if (ta.k === 'obj') { const x = F.objExt(ta.ob); if (x) t = ta.side === 'max' ? x.t1 : x.t0; }
  }
  if (za) {
    if (za.k === 'floor') z = 0;
    else if (za.k === 'ceil') z = F.H != null ? F.H : z;
    else if (za.k === 'grade') z = -F.M.floorH;
    else if (za.k === 'eave') z = F.M.wallH;
    else if (za.k === 'hole') { const h = F.holes().find((x) => x.ref === za.ref); if (h) z = za.side === 't' ? h.z1 : h.z0; }
    else if (za.k === 'obj') { const x = F.objExt(za.ob); if (x) z = za.side === 't' ? x.z1 : x.z0; }
  }
  return [t, z];
}
export const sameCtx = (a, b) => !!a && !!b && (a.room != null ? a.room === b.room && a.edge === b.edge : a.wall === b.wall && b.room == null);

/* ======================= geometry of a ruler ======================= */
// Points in native coordinates: plan [x, y]; elevation [t, z].
// The wall or edge line a point sits on (used to keep "square to the wall" points square).
function anchorLine(sc, an, drag) {
  if (an.rm) { const r = sc.rooms.find((x) => x.item.id === an.rm); const e = r && r.g.edges[an.e]; return e ? [e.a, e.b] : null; }
  if (an.hw) { const W = m.WALLS[an.hw]; return [sc.M.corner(W.a), sc.M.corner(W.b)]; }
  if (an.ob) {
    const eu = Math.abs(Math.abs(an.fu) - 0.5) < 1e-6, ev = Math.abs(Math.abs(an.fv) - 0.5) < 1e-6;
    if (eu && !ev) return [planPoint(sc, { ob: an.ob, fu: an.fu, fv: -0.5 }, drag), planPoint(sc, { ob: an.ob, fu: an.fu, fv: 0.5 }, drag)];
    if (ev && !eu) return [planPoint(sc, { ob: an.ob, fu: -0.5, fv: an.fv }, drag), planPoint(sc, { ob: an.ob, fu: 0.5, fv: an.fv }, drag)];
  }
  return null;
}
export function rulerPts(sc, r, drag) {
  if (r.view === '3d') return r.pts.map((an) => point3(sc, an, drag));
  if (r.view === 'plan') {
    const out = [];
    r.pts.forEach((an, i) => {
      let q = planPoint(sc, an, drag);
      if (an.perp && i > 0) {
        const L = anchorLine(sc, an, drag);
        if (L) { const f = footOnLine(out[i - 1], L[0], L[1]); if (f.t >= -0.02 && f.t <= 1.02) q = f.q; }
      }
      out.push(q);
    });
    return out;
  }
  const F = elevFrame(sc, r.ctx);
  return F ? r.pts.map((an) => elevPoint(F, an)) : r.pts.map((an) => [an.t || 0, an.z || 0]);
}
export function legsOf(pts) {
  const legs = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = (b[2] || 0) - (a[2] || 0);
    legs.push({ a, b, dx, dy, dz, len: Math.hypot(dx, dy, dz) });
  }
  return legs;
}
export function rulerEnds(app, r) {
  const pts = rulerPts(app.scene, r, app.dragTemp);
  const legs = legsOf(pts);
  const a = pts[0], b = pts[pts.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = (b[2] || 0) - (a[2] || 0);
  const total = legs.reduce((s, l) => s + l.len, 0);
  const ang = r.view === 'plan' ? (Math.atan2(dy, dx) * 180) / Math.PI : r.view === '3d' ? (Math.atan2(dz, Math.hypot(dx, dy)) * 180) / Math.PI : (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI;
  return { pts, legs, a, b, dx, dy, dz, len: total, total, straight: Math.hypot(dx, dy, dz), ang };
}
export function rulerWhere(p, r) {
  if (r.view === 'plan') return 'Plan';
  if (r.view === '3d') return '3D';
  if (r.ctx && r.ctx.room != null) { const rm = p.rooms.find((x) => x.id === r.ctx.room); return `${rm ? rm.name : 'Room'}, wall ${r.ctx.edge + 1}`; }
  return ({ front: 'Front', back: 'Back', left: 'Left end', right: 'Right end' }[r.ctx && r.ctx.wall] || '') + ' elevation';
}
export function refreshRulerCache(p, sc) {
  for (const r of p.rulers || []) {
    if ((r.view !== 'plan' && r.view !== '3d') || !r.pts) continue;
    for (const an of r.pts) {
      if (planAttached(an)) { const pt = planPoint(sc, an); an.x = pt[0]; an.y = pt[1]; }
      if (r.view === '3d' && an.za) an.z = heightOf(sc, an);
    }
  }
}

/* ======================= snapping ======================= */
function nearestOnSeg(pt, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]];
  const L2 = d[0] * d[0] + d[1] * d[1] || 1;
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * d[0] + (pt[1] - a[1]) * d[1]) / L2));
  return { t, q: [a[0] + d[0] * t, a[1] + d[1] * t] };
}
function footOnLine(from, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]];
  const L2 = d[0] * d[0] + d[1] * d[1] || 1;
  const t = ((from[0] - a[0]) * d[0] + (from[1] - a[1]) * d[1]) / L2;
  return { t, q: [a[0] + d[0] * t, a[1] + d[1] * t] };
}
export function snapGeneric(pt, from, tol, points, lines, free) {
  let best = null;
  for (const c of points) {
    const d = m.dist(pt, c.pt);
    if (d <= tol && (!best || d < best.d)) best = { d, pt: c.pt, an: c.an, lbl: c.lbl, kind: 'point' };
  }
  if (best) return best;
  for (const L of lines) {
    const n = nearestOnSeg(pt, L.a, L.b);
    const d = m.dist(n.q, pt);
    if (d > tol) continue;
    // near the line: prefer the spot square to it from the previous point when that is close by
    if (from) {
      const f = footOnLine(from, L.a, L.b);
      if (f.t >= -0.001 && f.t <= 1.001 && m.dist(f.q, pt) <= tol * 2 && m.dist(f.q, from) > 0.5) {
        const dp = d * 0.5;
        if (!best || dp < best.d) best = { d: dp, pt: f.q, an: L.an(Math.max(0, Math.min(1, f.t))), lbl: '⊥ ' + L.lbl, kind: 'perp', line: L };
        continue;
      }
    }
    if (!best || d < best.d) best = { d, pt: n.q, an: L.an(n.t), lbl: L.lbl, kind: 'line', line: L };
  }
  if (best) return best;
  let q = pt.slice(), lbl = '', kind = 'free';
  if (from) {
    const dx = q[0] - from[0], dy = q[1] - from[1];
    const ang = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    if (Math.hypot(dx, dy) > tol && (ang < 3 || ang > 177)) { q = [q[0], from[1]]; lbl = 'Level'; kind = 'axis'; }
    else if (Math.hypot(dx, dy) > tol && Math.abs(ang - 90) < 3) { q = [from[0], q[1]]; lbl = 'Plumb'; kind = 'axis'; }
  }
  return { d: 0, pt: q, an: free(q), lbl, kind };
}

export function snapPlan(app, pt, tol, fromRes) {
  const sc = app.scene, M = sc.M;
  const from = fromRes ? fromRes.pt : null;
  const points = [], lines = [];
  if (app.ui.objects !== false) {
    for (const so of sc.objects) {
      const o = so.item;
      const at = (fu, fv) => planPoint(sc, { ob: o.id, fu, fv });
      const C = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
      C.forEach(([fu, fv]) => points.push({ pt: at(fu, fv), an: { ob: o.id, fu, fv, lbl: `${o.name} corner` }, lbl: `${o.name} corner` }));
      [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]].forEach(([fu, fv]) => points.push({ pt: at(fu, fv), an: { ob: o.id, fu, fv, lbl: `${o.name} edge middle` }, lbl: `${o.name} edge middle` }));
      points.push({ pt: at(0, 0), an: { ob: o.id, fu: 0, fv: 0, lbl: `${o.name} center` }, lbl: `${o.name} center` });
      C.forEach(([fu0, fv0], i) => {
        const [fu1, fv1] = C[(i + 1) % 4];
        lines.push({ a: at(fu0, fv0), b: at(fu1, fv1), lbl: `${o.name} edge`, an: (t) => ({ ob: o.id, fu: fu0 + (fu1 - fu0) * t, fv: fv0 + (fv1 - fv0) * t, lbl: `${o.name} edge` }) });
      });
    }
  }
  for (const { item: r, g } of sc.rooms) {
    if (app.room && app.room !== r.id) continue;
    g.pts.forEach((q, i) => points.push({ pt: q, an: { rm: r.id, e: i, f: 0, lbl: `${r.name} corner ${i + 1}` }, lbl: `${r.name} corner ${i + 1}` }));
    for (const e of g.edges) {
      if (e.type === 'open') continue;
      lines.push({ a: e.a, b: e.b, lbl: `${r.name} wall ${e.i + 1}`, an: (t) => ({ rm: r.id, e: e.i, f: t, lbl: `${r.name} wall ${e.i + 1}` }) });
    }
  }
  for (const f of sc.features) {
    points.push({ pt: f.a, an: { ft: f.item.id, s: 's', lbl: `${f.item.name} jamb` }, lbl: `${f.item.name} jamb` });
    points.push({ pt: f.b, an: { ft: f.item.id, s: 'e', lbl: `${f.item.name} jamb` }, lbl: `${f.item.name} jamb` });
  }
  for (const o of sc.openings) {
    for (const [s, sv] of [['s', o.s], ['e', o.e]]) {
      for (const [q, qv] of [['out', 0], ['in', -M.ext]]) {
        const lbl = `${o.item.name} edge, ${q === 'out' ? 'outside' : 'inside'}`;
        points.push({ pt: m.wallOutPoint(M, o.wall, sv, qv), an: { op: o.item.id, s, q, lbl }, lbl });
      }
    }
  }
  for (const k of ['A', 'B', 'C', 'D']) points.push({ pt: M.corner(k), an: { hc: k, lbl: `Corner ${k}` }, lbl: `Corner ${k}` });
  for (const w of m.WALL_ORDER) {
    const W = m.WALLS[w], a = M.corner(W.a), b = M.corner(W.b);
    lines.push({ a, b, lbl: `Outside of ${W.name.toLowerCase()}`, an: (t) => ({ hw: w, f: t, lbl: `Outside of ${W.name.toLowerCase()}` }) });
  }
  const res = snapGeneric(pt, from, tol, points, lines, (q) => ({ x: q[0], y: q[1] }));
  res.an = Object.assign({}, res.an, { x: res.pt[0], y: res.pt[1] });
  if (res.kind === 'axis') res.an.lbl = res.lbl;
  if (res.kind === 'perp') { res.an.perp = true; res.an.lbl = res.lbl; }
  return res;
}

// Snap targets on the current elevation, in (X, z) with per-axis attachments.
export function elevTargets(app, ctx) {
  const sc = app.scene, p = app.p;
  const F = elevFrame(sc, ctx);
  const points = [], lines = [];
  if (!F) return { F, points, lines };
  const P = (X, z, ta, za, lbl) => points.push({ pt: [X, z], an: { ta, za }, lbl });
  const H = (X0, X1, z, za, lbl) => lines.push({ a: [X0, z], b: [X1, z], axis: 'h', lbl, an: () => ({ za }) });
  const V = (X, z0, z1, ta, lbl) => lines.push({ a: [X, z0], b: [X, z1], axis: 'v', lbl, an: () => ({ ta }) });
  const rect = (t0, t1, z0, z1, taS, taE, zaB, zaT, name) => {
    const x0 = F.X(t0), x1 = F.X(t1);
    P(x0, z0, taS, zaB, name + ' corner'); P(x1, z0, taE, zaB, name + ' corner'); P(x0, z1, taS, zaT, name + ' corner'); P(x1, z1, taE, zaT, name + ' corner');
    H(Math.min(x0, x1), Math.max(x0, x1), z0, zaB, name + ' bottom'); H(Math.min(x0, x1), Math.max(x0, x1), z1, zaT, name + ' top');
    V(x0, z0, z1, taS, name + ' side'); V(x1, z0, z1, taE, name + ' side');
  };
  const S = { k: 'start' }, E = { k: 'end' };
  if (ctx.wall) {
    const M = F.M, fh = M.floorH, wh = M.wallH, len = F.len;
    const zs = [[-fh, { k: 'grade' }, 'Grade'], [0, { k: 'floor' }, 'Floor line'], [wh, { k: 'eave' }, 'Eave']];
    for (const [ta, nm] of [[S, 'start'], [E, 'end']]) { const X = F.X(ta === S ? 0 : len); for (const [z, za, zl] of zs) P(X, z, ta, za, `${zl} at corner`); V(X, -fh, wh, ta, `House corner (${nm})`); }
    for (const [z, za, zl] of zs) H(z === -fh ? -200 : 0, z === -fh ? len + 200 : len, z, za, zl);
  } else {
    const len = F.len, Hh = F.H;
    for (const ta of [S, E]) { const X = F.X(ta === S ? 0 : len); P(X, 0, ta, { k: 'floor' }, 'Floor at corner'); P(X, Hh, ta, { k: 'ceil' }, 'Ceiling at corner'); V(X, 0, Hh, ta, 'Room corner'); }
    H(0, len, 0, { k: 'floor' }, 'Floor'); H(0, len, Hh, { k: 'ceil' }, 'Ceiling');
  }
  for (const ho of F.holes()) {
    const it = m.getItem(p, ho.ref);
    const nm = it ? it.name : 'Opening';
    rect(ho.t0, ho.t1, ho.z0, ho.z1, { k: 'hole', ref: ho.ref, side: 's' }, { k: 'hole', ref: ho.ref, side: 'e' },
      ho.z0 > 0.01 ? { k: 'hole', ref: ho.ref, side: 'b' } : { k: 'floor' }, { k: 'hole', ref: ho.ref, side: 't' }, nm);
  }
  if (ctx.room != null) {
    const e = F.e;
    for (const so of sc.objects) {
      const ds = so.corners.map((c) => (c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
      if (Math.max(...ds) < -1 || Math.min(...ds) > 60) continue;
      const x = F.objExt(so.item.id);
      if (!x || x.t1 < 0 || x.t0 > F.len) continue;
      const o = so.item;
      rect(x.t0, x.t1, x.z0, x.z1, { k: 'obj', ob: o.id, side: 'min' }, { k: 'obj', ob: o.id, side: 'max' },
        x.z0 > 0.01 ? { k: 'obj', ob: o.id, side: 'b' } : { k: 'floor' }, { k: 'obj', ob: o.id, side: 't' }, o.name);
    }
  }
  return { F, points, lines };
}
// pt is [X, z]. fromRes is the previous point's snap result (with .pt [X,z] and .an).
export function snapElev(app, ctx, pt, tol, fromRes) {
  const T = elevTargets(app, ctx);
  const res = snapGeneric(pt, fromRes ? fromRes.pt : null, tol, T.points, T.lines, () => ({}));
  const an = Object.assign({}, res.an || {});
  if (fromRes && fromRes.an) {
    if (res.kind === 'perp') { if (res.line.axis === 'h') an.ta = fromRes.an.ta; else an.za = fromRes.an.za; }
    if (res.kind === 'axis') { if (res.lbl === 'Level') an.za = fromRes.an.za; else an.ta = fromRes.an.ta; }
  }
  const t = T.F ? T.F.T(res.pt[0]) : res.pt[0];
  return { pt: res.pt, kind: res.kind, lbl: res.lbl, ctx, an: { t, z: res.pt[1], ta: an.ta || null, za: an.za || null, lbl: res.lbl || '' } };
}

/* ======================= shared tool gestures =======================
   ad (adapter from the view): { view, ctx(), toPt(world), toDisp(pt), snap(pt, fromRes), s } */
function draftOf(app, ad) {
  const d = app.mdraft;
  if (d && d.view === ad.view && (ad.view === 'plan' || sameCtx(d.ctx, ad.ctx()))) return d;
  return null;
}
function resOfPoint(app, ad, r, i) {
  if (r.view === 'plan') return { pt: planPoint(app.scene, r.pts[i]), an: r.pts[i] };
  const F = elevFrame(app.scene, r.ctx);
  const q = elevPoint(F, r.pts[i]);
  return { pt: [F.X(q[0]), q[1]], an: r.pts[i] };
}
// Gestures with a ruler or span tool on:
//   tap: add a point (start, then end) · press and hold, drag, release: a whole ruler in one go
//   one-finger drag: moves the view (with a mouse, dragging draws straight away)
// On any shown ruler: tap an end to pick it, then drag it or tap where it should go.
export function toolDown(app, ad, target, w, e) {
  const hd = target.closest && target.closest('[data-handle]');
  if (hd && app.sel && app.sel.startsWith('ru:')) {
    const r = m.getItem(app.p, app.sel);
    if (r && r.view === ad.view) { app.rulerEdit = { id: r.id, i: +hd.getAttribute('data-handle'), res: null, raw: ad.toPt(w), moved: false }; return true; }
  }
  if (app.tool !== 'ruler' && app.tool !== 'span') return false;
  if (e && e.pointerType && e.pointerType !== 'mouse') return false;
  return startDraw(app, ad, target, w, false);
}
function startDraw(app, ad, target, w, held) {
  const d = draftOf(app, ad);
  if (app.mdraft && !d) app.mdraft = null;
  const last = d && d.pts.length ? d.pts[d.pts.length - 1] : null;
  const pt = ad.toPt(w);
  app.mstart = { raw: pt, res: ad.snap(pt, last), target, moved: false, held, view: ad.view };
  return true;
}
export function toolHold(app, ad, target, w) {
  if (app.tool !== 'ruler' && app.tool !== 'span') return false;
  return startDraw(app, ad, target, w, true);
}
// A tap that the ruler tools take. Returns true when handled.
export function toolTap(app, ad, target, w) {
  const tool = app.tool === 'ruler' || app.tool === 'span';
  const end = target.closest && target.closest('[data-end]');
  if (end && !(tool && app.mdraft)) {
    const g = end.closest('[data-ref^="ru:"]');
    const ref = g && g.getAttribute('data-ref');
    if (ref) { app.rulerPick = { id: ref.slice(3), i: +end.getAttribute('data-end') }; app.select(ref, { keepView: true }); return true; }
  }
  const pk = app.rulerPick;
  if (pk) {
    const r = m.getItem(app.p, 'ru:' + pk.id);
    if (r && r.view === ad.view && (ad.view === 'plan' || sameCtx(r.ctx, ad.ctx()))) {
      const nb = pk.i > 0 ? pk.i - 1 : r.pts.length > 1 ? 1 : null;
      const res = ad.snap(ad.toPt(w), nb != null ? resOfPoint(app, ad, r, nb) : null);
      app.commit('Move ruler point', (p) => { m.getItem(p, 'ru:' + pk.id).pts[pk.i] = res.an; });
      if (res.lbl) app.toast('Point moved to ' + res.lbl);
      return true;
    }
    app.rulerPick = null;
  }
  if (!tool) return false;
  startDraw(app, ad, target, w, false);
  toolUp(app, ad, false);
  return true;
}
export function toolMove(app, ad, w) {
  const pt = ad.toPt(w);
  if (app.rulerEdit) {
    const r = m.getItem(app.p, 'ru:' + app.rulerEdit.id);
    const i = app.rulerEdit.i;
    if (!app.rulerEdit.moved && app.rulerEdit.raw && m.dist(pt, app.rulerEdit.raw) * ad.s < 5) return false;
    app.rulerEdit.moved = true;
    const nb = i > 0 ? i - 1 : r.pts.length > 1 ? 1 : null;
    app.rulerEdit.res = ad.snap(pt, nb != null ? resOfPoint(app, ad, r, nb) : null);
    return true;
  }
  const st = app.mstart;
  if (!st) return false;
  if (!st.moved && m.dist(pt, st.raw) * ad.s < 6) return false;
  st.moved = true;
  const d = draftOf(app, ad);
  const from = d && d.pts.length ? d.pts[d.pts.length - 1] : st.res;
  app.mpreview = { from, res: ad.snap(pt, from) };
  return true;
}
export function toolUp(app, ad, cancel) {
  if (app.rulerEdit) {
    const ed = app.rulerEdit; app.rulerEdit = null;
    if (ed.res && ed.moved && !cancel) { app.commit('Move ruler point', (p) => { const r = m.getItem(p, 'ru:' + ed.id); r.pts[ed.i] = ed.res.an; }); app.rulerPick = { id: ed.id, i: ed.i }; app.render(); }
    else {
      // a tap on an end: pick it (tap again to let go)
      if (!cancel) app.rulerPick = app.rulerPick && app.rulerPick.id === ed.id && app.rulerPick.i === ed.i ? null : { id: ed.id, i: ed.i };
      app.render();
    }
    return;
  }
  const st = app.mstart; app.mstart = null;
  const pv = app.mpreview; app.mpreview = null;
  if (!st) return;
  if (cancel) { app.render(); return; }
  let d = draftOf(app, ad);
  if (!st.moved) {
    const rt = st.target.closest && st.target.closest('[data-ref^="ru:"]');
    if (!d && rt && app.tool === 'ruler') { app.select(rt.getAttribute('data-ref'), { keepView: true }); return; }
    const last = d && d.pts.length ? d.pts[d.pts.length - 1] : null;
    if (last && m.dist(last.pt, st.raw) * ad.s < 14) {
      if (app.tool === 'span' && d.pts.length >= 2) app.finishDraft();
      else app.render();
      return;
    }
  }
  if (!d) { d = app.mdraft = { view: ad.view, ctx: ad.view === 'plan' ? null : ad.ctx(), pts: [] }; }
  if (st.moved && pv) { if (!d.pts.length) d.pts.push(pv.from); d.pts.push(pv.res); }
  else d.pts.push(st.res);
  if (app.tool === 'ruler' && d.pts.length >= 2) { app.finishDraft(); return; }
  app.render();
}

/* ======================= SVG ======================= */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// unv: the figure rests on at least one value that has not been measured (≈, italic, dashed edge)
function tag(c, txt, k, col, ink, unv) {
  const w = (txt.length * 6.9 + 14) * k, hh = 19 * k;
  return `<g pointer-events="none"><rect x="${c[0] - w / 2}" y="${c[1] - hh / 2}" width="${w}" height="${hh}" rx="${4 * k}" fill="${col}" stroke="#15201A" stroke-opacity="${unv ? 0.85 : 0.6}" stroke-width="${(unv ? 1.3 : 1) * k}" ${unv ? `stroke-dasharray="${3.5 * k} ${2.5 * k}"` : ''}/>` +
    `<text x="${c[0]}" y="${c[1] + 0.6 * k}" font-size="${12.5 * k}" text-anchor="middle" dominant-baseline="central" fill="${ink}" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" ${unv ? 'font-style="italic"' : ''}>${esc(txt)}</text></g>`;
}
// pts: display points. o: {id, sel, name, draft, flags: Set of point indexes to flag, legState: ['ok'|'est'|'sketch']}
export function rulerSvg(pts, k, pal, o = {}) {
  const col = o.sel ? pal.sel : '#F2C230';
  const tick = 7 * k;
  let h = `<g ${o.id ? `data-ref="ru:${o.id}"` : 'pointer-events="none"'}>`;
  const d = 'M' + pts.map((q) => `${q[0]} ${q[1]}`).join('L');
  h += `<path d="${d}" fill="none" stroke="transparent" stroke-width="${22 * k}" stroke-linecap="round" stroke-linejoin="round"/>`;
  h += `<path d="${d}" fill="none" stroke="#15201A" stroke-opacity="0.55" stroke-width="${5 * k}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
  h += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${2.6 * k}" stroke-linecap="round" stroke-linejoin="round" ${o.draft ? `stroke-dasharray="${6 * k} ${4 * k}"` : ''} pointer-events="none"/>`;
  const legs = legsOf(pts);
  const total = legs.reduce((s, l) => s + l.len, 0);
  const screenTotal = total / k;
  // ends of a ruler that is not selected: tap one to pick it
  const ends = () => (o.id && !o.sel && !o.draft ? pts.map((q, i) => `<circle data-end="${i}" cx="${q[0]}" cy="${q[1]}" r="${14 * k}" fill="transparent"/>`).join('') : '');
  if (!o.sel && !o.draft && screenTotal < 34) {
    for (const q of pts) h += `<circle cx="${q[0]}" cy="${q[1]}" r="${2.6 * k}" fill="#15201A" pointer-events="none"/>`;
    return h + ends() + '</g>';
  }
  pts.forEach((q, i) => {
    const l = legs[Math.min(i, legs.length - 1)] || { dx: 1, dy: 0, len: 1 };
    const u = l.len > 1e-9 ? [l.dx / l.len, l.dy / l.len] : [1, 0], n = [-u[1], u[0]];
    h += `<line x1="${q[0] - n[0] * tick}" y1="${q[1] - n[1] * tick}" x2="${q[0] + n[0] * tick}" y2="${q[1] + n[1] * tick}" stroke="#15201A" stroke-opacity="0.55" stroke-width="${4.5 * k}" pointer-events="none"/>`;
    h += `<line x1="${q[0] - n[0] * tick}" y1="${q[1] - n[1] * tick}" x2="${q[0] + n[0] * tick}" y2="${q[1] + n[1] * tick}" stroke="${col}" stroke-width="${2.2 * k}" pointer-events="none"/>`;
  });
  legs.forEach((l, i) => {
    if (l.len < 1e-6) return;
    const u = [l.dx / l.len, l.dy / l.len], n = [-u[1], u[0]];
    const txt = (legs.length === 1 && o.name ? o.name + ' · ' : '') + fmtDim(l.len);
    const w = (txt.length * 6.9 + 14) * k;
    const off = l.len < w + 12 * k ? 16 * k : 0;
    const c = [(l.a[0] + l.b[0]) / 2 + n[0] * off, (l.a[1] + l.b[1]) / 2 + n[1] * off];
    // until the basis is known a figure counts as unverified
    const unv = !o.draft && (!o.legState || o.legState[i] !== 'ok');
    h += tag(c, (unv ? '≈ ' : '') + txt, k, col, '#1B1A10', unv);
  });
  if (legs.length > 1) {
    const last = pts[pts.length - 1];
    const unv = !o.draft && (!o.legState || o.legState.some((x) => x !== 'ok'));
    h += tag([last[0], last[1] - 28 * k], `${o.name ? o.name + ' · ' : ''}Total ${unv ? '≈ ' : ''}${fmtDim(total)}`, k, o.sel ? pal.sel : '#15201A', o.sel ? '#1B1A10' : '#F2C230', unv);
  }
  if (o.flags) for (const i of o.flags) { const q = pts[i]; if (q) h += `<g pointer-events="none"><circle cx="${q[0]}" cy="${q[1]}" r="${12 * k}" fill="${pal.surface}" stroke="${pal.need || pal.warn}" stroke-width="${3 * k}" stroke-dasharray="${4 * k} ${3 * k}"/><text x="${q[0]}" y="${q[1] + 0.5 * k}" font-size="${15 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.need || pal.warn}" font-family="Barlow Condensed, sans-serif" font-weight="700">?</text></g>`; }
  if (o.sel && o.id) pts.forEach((q, i) => {
    if (o.pick === i) {
      h += `<circle class="rpick" cx="${q[0]}" cy="${q[1]}" r="${20 * k}" fill="${pal.sel}" fill-opacity="0.22" stroke="${pal.sel}" stroke-width="${1.6 * k}" pointer-events="none"/>`;
      h += `<circle data-handle="${i}" cx="${q[0]}" cy="${q[1]}" r="${13 * k}" fill="${pal.sel}" stroke="#15201A" stroke-opacity="0.7" stroke-width="${2 * k}"/>`;
      h += `<circle cx="${q[0]}" cy="${q[1]}" r="${3 * k}" fill="#fff" pointer-events="none"/>`;
    } else h += `<circle data-handle="${i}" cx="${q[0]}" cy="${q[1]}" r="${11 * k}" fill="${pal.surface}" fill-opacity="0.9" stroke="${pal.sel}" stroke-width="${2.4 * k}"/>`;
  });
  return h + ends() + '</g>';
}
export const dragRing = (q, k, pal) => `<circle cx="${q[0]}" cy="${q[1]}" r="${30 * k}" fill="none" stroke="${pal.sel}" stroke-width="${2 * k}" stroke-dasharray="${5 * k} ${4 * k}" pointer-events="none"/>`;
export function snapMarker(pt, lbl, k, pal) {
  let h = `<g pointer-events="none"><circle cx="${pt[0]}" cy="${pt[1]}" r="${9 * k}" fill="none" stroke="${pal.sel}" stroke-width="${2 * k}"/><circle cx="${pt[0]}" cy="${pt[1]}" r="${2.5 * k}" fill="${pal.sel}"/>`;
  if (lbl) h += `<text x="${pt[0] + 13 * k}" y="${pt[1] - 12 * k}" font-size="${11.5 * k}" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" paint-order="stroke" stroke="${pal.surface}" stroke-width="${3 * k}">${esc(lbl)}</text>`;
  return h + '</g>';
}
// Draft (being drawn) in display coords.
export function draftSvg(app, ad, k, pal) {
  const d = draftOf(app, ad);
  const pv = app.mpreview;
  const pts = d ? d.pts.map((r) => ad.toDisp(r.pt)) : [];
  if (pv && (!d || !d.pts.length)) pts.push(ad.toDisp(pv.from.pt));
  if (pv) pts.push(ad.toDisp(pv.res.pt));
  let h = '';
  if (pts.length >= 2) h += rulerSvg(pts, k, pal, { draft: true });
  for (const q of pts) h += snapMarker(q, '', k, pal);
  const st = app.mstart;
  if (st && st.held && st.view === ad.view && !pv) {
    const q = ad.toDisp(st.res.pt);
    h += `<circle class="rpick" cx="${q[0]}" cy="${q[1]}" r="${22 * k}" fill="${pal.sel}" fill-opacity="0.18" stroke="${pal.sel}" stroke-width="${2 * k}" pointer-events="none"/>`;
    h += snapMarker(q, 'Start' + (st.res.lbl ? ' · ' + st.res.lbl : '') + ' · now drag', k, pal);
  }
  const lastRes = pv ? pv.res : d && d.pts.length ? d.pts[d.pts.length - 1] : null;
  if (lastRes) h += snapMarker(ad.toDisp(lastRes.pt), lastRes.lbl || (d && d.pts.length === 1 && !pv ? 'Start' : ''), k, pal);
  return h;
}

/* ======================= calculation basis ======================= */
function candidates(p, r) {
  const out = new Map();
  const add = (ref, key) => { const it = m.getItem(p, ref); if (it && it.dims && it.dims[key]) out.set(ref + '|' + key, { ref, key }); };
  ['back', 'front', 'left', 'right', 'extWall'].forEach((k) => add('house', k));
  const roomAll = (rid, withH) => { const rr = p.rooms.find((x) => x.id === rid); if (!rr) return; rr.edges.forEach((e, i) => add('rm:' + rid, 'e' + i)); if (withH) add('rm:' + rid, 'h'); };
  const opAll = (id) => ['fromA', 'width', 'fromB', 'sill', 'height'].forEach((k) => add('op:' + id, k));
  const ftAll = (id) => { ['fromStart', 'width', 'fromEnd', 'height'].forEach((k) => add('ft:' + id, k)); const rr = m.featureRoom(p, id); if (rr) roomAll(rr.id); };
  const obAll = (id) => { const o = p.objects.find((x) => x.id === id); if (!o) return; if (o.room) roomAll(o.room, true); if (o.track) ['w', 'd', 'h', 'z', 'offL', 'offB'].forEach((k) => add('ob:' + id, k)); };
  const refAll = (ref) => { if (!ref) return; if (ref.startsWith('op:')) opAll(ref.slice(3)); else if (ref.startsWith('ft:')) ftAll(ref.slice(3)); };
  if (r.view === 'plan' || r.view === '3d') {
    for (const an of r.pts) { if (an.rm) roomAll(an.rm); if (an.ob) obAll(an.ob); if (an.op) opAll(an.op); if (an.ft) ftAll(an.ft); }
    if (r.view === '3d') {
      for (const an of r.pts) {
        const za = an.za;
        if (!za) continue;
        if (za.k === 'grade' || za.k === 'eave') add('house', za.k === 'grade' ? 'floorH' : 'wallH');
        if (za.k === 'ceil') add('rm:' + za.rm, 'h');
        if (za.k === 'hole') refAll(za.ref);
        if (za.k === 'obj') obAll(za.ob);
      }
    }
  } else {
    ['floorH', 'wallH'].forEach((k) => add('house', k));
    if (r.ctx.room != null) roomAll(r.ctx.room, true);
    for (const an of r.pts) for (const a of [an.ta, an.za]) { if (!a) continue; refAll(a.ref); if (a.ob) obAll(a.ob); }
  }
  return [...out.values()];
}
function legLens(p, r) {
  const sc = m.derive(p);
  return legsOf(rulerPts(sc, r)).map((l) => l.len);
}
function depLabel(p, ref, key) {
  const it = m.getItem(p, ref);
  const sl = m.slots(p, ref).find((s) => s.key === key);
  const nm = it ? (it.kind === 'house' ? 'House' : it.name) : ref;
  return { name: nm, label: sl ? sl.label : key };
}
// Either end works for these: the position comes from whichever corner is measured.
const ALT = { fromA: 'fromB', fromB: 'fromA', fromStart: 'fromEnd', fromEnd: 'fromStart', back: 'front', front: 'back', left: 'right', right: 'left' };
// Everything a ruler's result can depend on. A change elsewhere in the house keeps its analysis.
function depsKey(p, r, cands) {
  const items = [...new Set(cands.map((c) => c.ref))].map((ref) => {
    const it = m.getItem(p, ref);
    return it ? [ref, it.dims, it.anchor, it.edges && it.edges.map((e) => [e.dir, e.type]), it.wall, it.edge, it.x, it.y, it.w, it.d, it.h, it.z, it.rot, it.type, it.room] : [ref];
  });
  const obs = r.pts.flatMap((an) => [an.ob, an.ta && an.ta.ob, an.za && an.za.ob]).filter(Boolean)
    .map((id) => { const o = p.objects.find((x) => x.id === id); return o ? [id, o.x, o.y, o.w, o.d, o.h, o.z, o.rot, o.room, o.track] : [id]; });
  return JSON.stringify([r.view, r.ctx, r.pts, items, obs, p.house.dims]);
}
const cache = new Map(); // ruler id -> { key, res }
// The result always uses the best value on hand for every dimension: the tape measurement where
// there is one, the plan value where there is not. The analysis only says which of the two it used.
export function analyzeRuler(p, r) {
  const cands = candidates(p, r);
  const key = depsKey(p, r, cands);
  const hit = cache.get(r.id);
  if (hit && hit.key === key) return hit.res;
  const base = legLens(p, r);
  const deps = [];
  // one working copy: nudge each value up an inch, then put the value and the items back exactly
  const q = JSON.parse(JSON.stringify(p));
  const objs = JSON.stringify(q.objects);
  for (const c of cands) {
    const d0 = m.getItem(q, c.ref).dims[c.key], v0 = d0.val, p0 = d0.plan;
    m.nudgeDim(q, c.ref, c.key, 1);
    const L = legLens(q, r);
    q.objects = JSON.parse(objs);
    const d1 = m.getItem(q, c.ref).dims[c.key];
    d1.val = v0; d1.plan = p0;
    const legs = L.map((v, i) => Math.abs(v - base[i]) > 0.02);
    if (legs.some(Boolean)) {
      const it = m.getItem(p, c.ref), d = it.dims[c.key];
      const ak = ALT[c.key];
      const alt = ak && it.dims[ak] ? depLabel(p, c.ref, ak).label : null;
      deps.push(Object.assign({}, c, depLabel(p, c.ref, c.key), { legs, measured: m.isMeasured(d), plan: d.plan, val: d.val, locked: !!it.locked, alt, altKey: alt ? ak : null }));
    }
  }
  // points that are not tied to anything real
  const loose = new Set();
  const legLoose = base.map(() => false);
  if (r.view === '3d') {
    const sc = m.derive(p);
    const pts = rulerPts(sc, r);
    for (let i = 1; i < pts.length; i++) {
      const dxy = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), dz = Math.abs(pts[i][2] - pts[i - 1][2]);
      for (const j of [i - 1, i]) {
        const an = r.pts[j];
        if ((dxy > 0.25 && !planAttached(an)) || (dz > 0.25 && !an.za)) { loose.add(j); legLoose[i - 1] = true; }
      }
    }
  } else if (r.view === 'plan') {
    r.pts.forEach((an, i) => {
      if (isAttached(an)) return;
      loose.add(i);
      if (i > 0) legLoose[i - 1] = true;
      if (i < base.length) legLoose[i] = true;
    });
  } else {
    const sc = m.derive(p);
    const pts = rulerPts(sc, r);
    for (let i = 1; i < pts.length; i++) {
      const dt = Math.abs(pts[i][0] - pts[i - 1][0]), dz = Math.abs(pts[i][1] - pts[i - 1][1]);
      for (const j of [i - 1, i]) {
        const an = r.pts[j];
        if ((dt > 0.25 && !an.ta) || (dz > 0.25 && !an.za)) { loose.add(j); legLoose[i - 1] = true; }
      }
    }
  }
  // items whose position is a plan choice, not a measurement
  const planned = [...new Set(r.pts.flatMap((an) => [an.ob, an.ta && an.ta.ob, an.za && an.za.ob]).filter(Boolean))]
    .map((id) => p.objects.find((o) => o.id === id)).filter((o) => o && !o.track).map((o) => o.name);
  // checks that fail on items the result depends on
  const fails = [];
  for (const ref of [...new Set(deps.map((d) => d.ref))]) for (const c of m.checks(p, ref)) if (c.ok === false) fails.push({ ref, label: `${depLabel(p, ref, '').name}: ${c.label}`, diff: c.diff });
  const firstLeg = (d) => { const i = d.legs.indexOf(true); return i < 0 ? 99 : i; };
  const needs = deps.filter((d) => !d.measured).sort((a, b) => firstLeg(a) - firstLeg(b));
  const legState = base.map((_, i) => (legLoose[i] ? 'sketch' : needs.some((d) => d.legs[i]) ? 'est' : 'ok'));
  const basis = loose.size ? 'sketch' : needs.length ? 'estimate' : 'verified';
  const res = { base, total: base.reduce((s, v) => s + v, 0), deps, needs, measured: deps.filter((d) => d.measured), loose: [...loose], planned, fails, legState, basis, verified: basis === 'verified' };
  if (cache.size > 200) cache.clear();
  cache.set(r.id, { key, res });
  return res;
}

// For drawing every ruler: the analysis if it is current, else the last one (or null) while a
// fresh one runs in the background, a few at a time, and redraws when a figure's status changes.
const pending = new Set();
let timer = null;
export function rulerBasis(app, r) {
  const hit = cache.get(r.id);
  if (hit && hit.key === depsKey(app.p, r, candidates(app.p, r))) return hit.res;
  pending.add(r.id);
  if (!timer) timer = setTimeout(() => runPending(app), 30);
  return hit ? hit.res : null;
}
function runPending(app) {
  timer = null;
  let changed = false;
  const t0 = Date.now();
  for (const id of [...pending]) {
    pending.delete(id);
    const r = (app.p.rulers || []).find((x) => x.id === id);
    if (!r) continue;
    const before = cache.get(id);
    const res = analyzeRuler(app.p, r);
    if (!before || JSON.stringify([before.res.legState, before.res.basis]) !== JSON.stringify([res.legState, res.basis])) changed = true;
    if (Date.now() - t0 > 40 && pending.size) { timer = setTimeout(() => runPending(app), 0); break; }
  }
  if (changed) app.render();
}
