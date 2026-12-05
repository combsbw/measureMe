// Rulers: measure anything on the plan (any angle) or on an elevation (heights and diagonals).
// Ends can attach to items, room walls and corners, so a ruler keeps measuring as things move.
// Pure geometry here plus SVG markup. No DOM access.
import * as m from './model.js';
import { fmtDim } from './measure.js';

export function ensureRulers(p) {
  p.rulers = p.rulers || [];
  p.settings = p.settings || {};
  if (p.settings.showRulers == null) p.settings.showRulers = true;
  return p;
}
export const newRulerId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/* ---------- plan anchors ---------- */
// {x,y} free point · {ob, fu, fv} fraction of an item's width/depth from its center · {rm, e, f} fraction along a room wall
export function planPoint(sc, an, drag) {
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
export function describeAnchor(p, an) {
  if (an.ob) { const o = p.objects.find((x) => x.id === an.ob); if (o) return an.lbl || o.name; }
  if (an.rm) { const r = p.rooms.find((x) => x.id === an.rm); if (r) return an.lbl || `${r.name}, wall ${an.e + 1}`; }
  return an.lbl || 'Free point';
}
export const isAttached = (an) => !!(an.ob || an.rm);

/* ---------- elevation context ---------- */
// Elevation rulers store {t, z}: distance along the wall from its start corner, and height above the floor.
export function elevFrame(sc, ctx) {
  if (!ctx) return null;
  if (ctx.room != null) {
    const r = sc.rooms.find((x) => x.item.id === ctx.room);
    const e = r && r.g.edges[ctx.edge];
    if (!e) return null;
    const rv = [e.n[1], -e.n[0]];
    const flip = e.u[0] * rv[0] + e.u[1] * rv[1] < 0;
    return { len: e.len, X: (t) => (flip ? e.len - t : t), T: (X) => (flip ? e.len - X : X), e, room: r };
  }
  const w = ctx.wall;
  const len = w === 'back' || w === 'front' ? sc.M.L : sc.M.D;
  const flip = w === 'back' || w === 'right';
  return { len, X: (t) => (flip ? len - t : t), T: (X) => (flip ? len - X : X), wall: w };
}
export const sameCtx = (a, b) => !!a && !!b && (a.room != null ? a.room === b.room && a.edge === b.edge : a.wall === b.wall && b.room == null);

/* ---------- measurement of a ruler ---------- */
export function rulerEnds(app, r) {
  const sc = app.scene;
  if (r.view === 'plan') {
    const a = planPoint(sc, r.a, app.dragTemp), b = planPoint(sc, r.b, app.dragTemp);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    return { a, b, dx, dy, len: Math.hypot(dx, dy), ang: (Math.atan2(dy, dx) * 180) / Math.PI };
  }
  const dt = r.b.t - r.a.t, dz = r.b.z - r.a.z;
  return { a: [r.a.t, r.a.z], b: [r.b.t, r.b.z], dx: dt, dy: dz, len: Math.hypot(dt, dz), ang: (Math.atan2(dz, Math.abs(dt)) * 180) / Math.PI };
}
export function rulerWhere(p, r) {
  if (r.view === 'plan') return 'Plan';
  if (r.ctx && r.ctx.room != null) { const rm = p.rooms.find((x) => x.id === r.ctx.room); return `${rm ? rm.name : 'Room'}, wall ${r.ctx.edge + 1}`; }
  return { front: 'Front', back: 'Back', left: 'Left end', right: 'Right end' }[r.ctx && r.ctx.wall] + ' elevation';
}

// Remember where attached ends are, so a ruler survives if its item is deleted.
export function refreshRulerCache(p, sc) {
  for (const r of p.rulers || []) {
    if (r.view !== 'plan') continue;
    for (const an of [r.a, r.b]) if (isAttached(an)) { const pt = planPoint(sc, an); an.x = pt[0]; an.y = pt[1]; }
  }
}

/* ---------- snapping ---------- */
function nearestOnSeg(pt, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]];
  const L2 = d[0] * d[0] + d[1] * d[1] || 1;
  let t = ((pt[0] - a[0]) * d[0] + (pt[1] - a[1]) * d[1]) / L2;
  t = Math.max(0, Math.min(1, t));
  return { t, q: [a[0] + d[0] * t, a[1] + d[1] * t] };
}
function footOnLine(from, a, b) {
  const d = [b[0] - a[0], b[1] - a[1]];
  const L2 = d[0] * d[0] + d[1] * d[1] || 1;
  const t = ((from[0] - a[0]) * d[0] + (from[1] - a[1]) * d[1]) / L2;
  return { t, q: [a[0] + d[0] * t, a[1] + d[1] * t] };
}
// points: [{pt, an, lbl}], lines: [{a, b, an(t), lbl}]
export function snapGeneric(pt, from, tol, points, lines, free) {
  let best = null;
  for (const c of points) {
    const d = m.dist(pt, c.pt);
    if (d <= tol && (!best || d < best.d)) best = { d, pt: c.pt, an: c.an, lbl: c.lbl, kind: 'point' };
  }
  if (best) return best;
  for (const L of lines) {
    if (from) {
      const f = footOnLine(from, L.a, L.b);
      if (f.t >= -0.001 && f.t <= 1.001 && m.dist(f.q, pt) <= tol * 2.5 && m.dist(f.q, from) > 0.5) {
        const d = m.dist(f.q, pt) * 0.5;
        if (!best || d < best.d) best = { d, pt: f.q, an: L.an(Math.max(0, Math.min(1, f.t))), lbl: '⊥ ' + L.lbl, kind: 'perp' };
        continue;
      }
    }
    const n = nearestOnSeg(pt, L.a, L.b);
    const d = m.dist(n.q, pt);
    if (d <= tol && (!best || d < best.d)) best = { d, pt: n.q, an: L.an(n.t), lbl: L.lbl, kind: 'line' };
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

export function snapPlan(app, pt, tol, from) {
  const sc = app.scene, p = app.p;
  const points = [], lines = [];
  const objOn = app.ui.objects !== false;
  if (objOn) {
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
    const e = f.edge;
    for (const [q, s] of [[f.a, f.s], [f.b, f.e]]) points.push({ pt: q, an: { rm: f.room.id, e: e.i, f: s / e.len, lbl: `${f.item.name} jamb` }, lbl: `${f.item.name} jamb` });
  }
  const M = sc.M;
  for (const o of sc.openings) {
    for (const s of [o.s, o.e]) {
      for (const q of [0, -M.ext]) { const pt2 = m.wallOutPoint(M, o.wall, s, q); points.push({ pt: pt2, an: { x: pt2[0], y: pt2[1], lbl: `${o.item.name} edge` }, lbl: `${o.item.name} edge` }); }
    }
  }
  const HC = { A: [0, 0], B: [M.L, 0], C: [M.L, M.D], D: [0, M.D] };
  for (const [k, q] of Object.entries(HC)) points.push({ pt: q, an: { x: q[0], y: q[1], lbl: `Corner ${k}` }, lbl: `Corner ${k}` });
  for (const [k1, k2] of [['A', 'B'], ['B', 'C'], ['D', 'C'], ['A', 'D']]) {
    const a = HC[k1], b = HC[k2];
    lines.push({ a, b, lbl: `Outside wall ${k1}–${k2}`, an: (t) => { const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return { x: q[0], y: q[1], lbl: `Outside wall ${k1}–${k2}` }; } });
  }
  void p;
  const res = snapGeneric(pt, from, tol, points, lines, (q) => ({ x: q[0], y: q[1] }));
  res.an = Object.assign({}, res.an, { x: res.pt[0], y: res.pt[1] });
  return res;
}

/* ---------- SVG markup ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// a, b in SVG coords. k = world units per screen px.
export function rulerSvg(a, b, len, k, pal, o = {}) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const u = L > 1e-9 ? [dx / L, dy / L] : [1, 0], n = [-u[1], u[0]];
  const col = o.sel ? pal.sel : '#F2C230';
  const tick = 7 * k;
  let h = `<g ${o.id ? `data-ref="ru:${o.id}"` : 'pointer-events="none"'}>`;
  h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="${22 * k}" stroke-linecap="round"/>`;
  h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#15201A" stroke-opacity="0.55" stroke-width="${5 * k}" stroke-linecap="round" pointer-events="none"/>`;
  h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="${2.6 * k}" stroke-linecap="round" ${o.draft ? `stroke-dasharray="${6 * k} ${4 * k}"` : ''} pointer-events="none"/>`;
  for (const q of [a, b]) {
    h += `<line x1="${q[0] - n[0] * tick}" y1="${q[1] - n[1] * tick}" x2="${q[0] + n[0] * tick}" y2="${q[1] + n[1] * tick}" stroke="#15201A" stroke-opacity="0.55" stroke-width="${4.5 * k}" pointer-events="none"/>`;
    h += `<line x1="${q[0] - n[0] * tick}" y1="${q[1] - n[1] * tick}" x2="${q[0] + n[0] * tick}" y2="${q[1] + n[1] * tick}" stroke="${col}" stroke-width="${2.2 * k}" pointer-events="none"/>`;
  }
  if (!o.sel && !o.draft && L / k < 34) {
    for (const q of [a, b]) h += `<circle cx="${q[0]}" cy="${q[1]}" r="${2.6 * k}" fill="#15201A" pointer-events="none"/>`;
    return h + '</g>';
  }
  const txt = (o.name ? o.name + ' · ' : '') + fmtDim(len);
  const w = (txt.length * 6.9 + 14) * k, hh = 19 * k;
  const segPx = L / k;
  const off = segPx < w / k + 12 ? 16 * k : 0;
  const c = [(a[0] + b[0]) / 2 + n[0] * off, (a[1] + b[1]) / 2 + n[1] * off];
  h += `<g pointer-events="none"><rect x="${c[0] - w / 2}" y="${c[1] - hh / 2}" width="${w}" height="${hh}" rx="${4 * k}" fill="${col}" stroke="#15201A" stroke-opacity="0.6" stroke-width="${1 * k}"/>` +
    `<text x="${c[0]}" y="${c[1] + 0.6 * k}" font-size="${12.5 * k}" text-anchor="middle" dominant-baseline="central" fill="#1B1A10" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700">${esc(txt)}</text></g>`;
  if (o.sel && o.id) {
    for (const [q, w2] of [[a, 'a'], [b, 'b']]) h += `<circle data-handle="${w2}" cx="${q[0]}" cy="${q[1]}" r="${11 * k}" fill="${pal.surface}" fill-opacity="0.9" stroke="${pal.sel}" stroke-width="${2.4 * k}"/>`;
  }
  return h + '</g>';
}
export function snapMarker(pt, lbl, k, pal) {
  let h = `<g pointer-events="none"><circle cx="${pt[0]}" cy="${pt[1]}" r="${9 * k}" fill="none" stroke="${pal.sel}" stroke-width="${2 * k}"/><circle cx="${pt[0]}" cy="${pt[1]}" r="${2.5 * k}" fill="${pal.sel}"/>`;
  if (lbl) h += `<text x="${pt[0] + 13 * k}" y="${pt[1] - 12 * k}" font-size="${11.5 * k}" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" paint-order="stroke" stroke="${pal.surface}" stroke-width="${3 * k}">${esc(lbl)}</text>`;
  return h + '</g>';
}
