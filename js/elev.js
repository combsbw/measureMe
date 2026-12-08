// Elevations: exterior walls seen from outside, or a room's wall seen from inside.
// World units are inches; screen y is -z.
import * as m from './model.js';
import { plateSvg } from './elecdraw.js';
import { DEV, deviceShown } from './elec.js';
import { fmtDim } from './measure.js';
import { PanZoom } from './panzoom.js';
import { gridSvg } from './grid.js';
import { palette, dimChain, dimState } from './plan.js';
import { dragRing, elevFrame, sameCtx, rulerSvg, snapMarker, snapElev, rulerPts, draftSvg, toolDown, toolMove, toolUp, toolHold, toolTap, rulerBasis } from './ruler.js';
import { measureGuide, guideSvg, guideCtxMatches } from './guide.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const FLIP = { back: true, right: true, front: false, left: false };
const SEEN = { back: ['B', 'A'], right: ['C', 'B'], front: ['D', 'C'], left: ['A', 'D'] };

function rect(x0, z0, x1, z1, attrs) {
  return `<rect x="${Math.min(x0, x1)}" y="${-Math.max(z0, z1)}" width="${Math.abs(x1 - x0)}" height="${Math.abs(z1 - z0)}" ${attrs}/>`;
}

export function exteriorModel(app, w) {
  const sc = app.scene, M = sc.M;
  const len = w === 'back' || w === 'front' ? M.L : M.D;
  const X = (t) => (FLIP[w] ? len - t : t);
  return { len, X };
}

export function roomWallModel(app, roomId, idx) {
  const r = app.scene.rooms.find((x) => x.item.id === roomId);
  if (!r) return null;
  const e = r.g.edges[idx];
  if (!e) return null;
  const rv = [e.n[1], -e.n[0]];
  const du = e.u[0] * rv[0] + e.u[1] * rv[1];
  const X = (pt) => (pt[0] - e.a[0]) * rv[0] + (pt[1] - e.a[1]) * rv[1] + (du < 0 ? e.len : 0);
  const T = (t) => (du < 0 ? e.len - t : t);
  return { r, e, X, T, len: e.len, h: m.val(r.item.dims.h) };
}

export function drawElev(app, s, pal) {
  const k = 1 / s;
  const p = app.p, sc = app.scene, M = sc.M;
  const sel = app.sel;
  let h = '', bb;
  const ds = (ref, key) => dimState(app, ref, key);

  if (!app.room) {
    const w = app.ui.elevWall;
    const { len, X } = exteriorModel(app, w);
    const fh = M.floorH, wh = M.wallH;
    const body = m.resolveColor(p, p.house.finish.body, '#555');
    const trim = m.resolveColor(p, p.house.finish.trim, '#333');
    const skirt = m.resolveColor(p, p.house.finish.skirting, '#666');
    const roofC = m.resolveColor(p, p.house.finish.roof, '#444');
    const pitch = (p.house.roof && p.house.roof.pitch) || 2.57;
    const rise = (M.D / 2) * (pitch / 12);
    // ground
    h += `<line x1="${-200}" y1="${fh}" x2="${len + 200}" y2="${fh}" stroke="${pal.muted}" stroke-width="${1.4 * k}"/>`;
    h += rect(-200, -fh, len + 200, -fh - 18, `fill="${pal.line}" opacity="0.5"`);
    h += rect(0, -fh, len, 0, `fill="${skirt}" data-ref="house"`);
    h += rect(0, 0, len, wh, `fill="${body}" data-ref="house" stroke="${sel === 'house' ? pal.sel : 'none'}" stroke-width="${2 * k}"`);
    // vertical panel grooves
    const gs = (p.house.siding && p.house.siding.grooveSpacing) || 8;
    if (gs * s > 3) {
      let d = '';
      for (let x = gs; x < len; x += gs) d += `M${x} 0V${-wh}`;
      h += `<path d="${d}" stroke="#000" stroke-opacity="0.18" stroke-width="${Math.max(0.6, 0.8 * k)}" pointer-events="none"/>`;
    }
    if (w === 'back' || w === 'front') {
      h += `<polygon points="0,${-wh} ${len},${-wh} ${len},${-wh - rise} 0,${-wh - rise}" fill="${roofC}"/>`;
      h += rect(0, wh - 6, len, wh, `fill="${trim}"`);
      const en = p.house.entry;
      const door = en && sc.openings.find((o) => o.item.id === en.door && o.wall === w);
      if (door) {
        const accent = m.resolveColor(p, p.house.finish.accent, body);
        // the gable is centered on its own line (the dormer centerline) when the plan gives one
        const cx = X(en.center != null ? en.center : (door.s + door.e) / 2), half = en.width / 2, col = en.column || 6;
        const ge = 12, grise = (half + ge) * ((en.pitch || 9) / 12);
        h += `<g pointer-events="none">`;
        h += rect(cx - half, 0, cx + half, wh, `fill="${accent}"`);
        let d = '';
        for (let z = 7; z < wh; z += 7) d += `M${cx - half + col} ${-z}H${cx + half - col}`;
        h += `<path d="${d}" stroke="#000" stroke-opacity="0.22" stroke-width="${Math.max(0.6, 0.8 * k)}"/>`;
        h += rect(cx - half, 0, cx - half + col, wh, `fill="${trim}" stroke="#000" stroke-opacity=".25" stroke-width="${0.8 * k}"`);
        h += rect(cx + half - col, 0, cx + half, wh, `fill="${trim}" stroke="#000" stroke-opacity=".25" stroke-width="${0.8 * k}"`);
        h += `<polygon points="${cx - half - ge},${-wh + 2} ${cx},${-wh - grise} ${cx + half + ge},${-wh + 2}" fill="${accent}" stroke="${roofC}" stroke-width="7" stroke-linejoin="round"/>`;
        const lc = m.resolveColor(p, p.house.finish.lights, '#1c1c1c');
        for (const sx of [-1, 1]) { const lx = cx + sx * (door.w / 2 + 12); h += rect(lx - 3.5, 66, lx + 3.5, 78, `fill="${lc}"`); }
        h += `</g>`;
      }
    } else {
      h += `<polygon points="0,${-wh} ${len / 2},${-wh - rise} ${len},${-wh}" fill="${body}" stroke="${trim}" stroke-width="${5}"/>`;
    }
    for (const o of sc.openings.filter((x) => x.wall === w)) {
      const isSel = sel === o.ref, st = m.status(p, o.ref).state, it = o.item;
      const x0 = X(o.s), x1 = X(o.e);
      const isWin = it.type === 'window';
      const frame = m.resolveColor(p, it.finish && it.finish.frame, '#eee');
      const fill = isWin ? m.resolveColor(p, it.finish && it.finish.glass, '#9fc6df') : m.resolveColor(p, it.finish && it.finish.door, '#3a3e44');
      h += `<g data-ref="${o.ref}">`;
      h += rect(x0 - 4, o.z0 - (isWin ? 4 : 0), x1 + 4, o.z1 + 4, `fill="${trim}"`);
      h += rect(x0, o.z0, x1, o.z1, `fill="${fill}" stroke="${isSel ? pal.sel : frame}" stroke-width="${(isSel ? 3 : 2) * k}" ${st === 'plan' && !isSel ? `stroke-dasharray="${4 * k} ${3 * k}"` : ''}`);
      if (it.type === 'slider') h += `<line x1="${(x0 + x1) / 2}" y1="${-o.z0}" x2="${(x0 + x1) / 2}" y2="${-o.z1}" stroke="${frame}" stroke-width="${2}"/>`;
      if (isWin && /XOX/.test(it.spec || '')) for (const f of [1 / 3, 2 / 3]) h += `<line x1="${x0 + (x1 - x0) * f}" y1="${-o.z0}" x2="${x0 + (x1 - x0) * f}" y2="${-o.z1}" stroke="${frame}" stroke-width="2"/>`;
      if (isWin && /vertical/.test(it.spec || '')) h += `<line x1="${x0}" y1="${-(o.z0 + o.z1) / 2}" x2="${x1}" y2="${-(o.z0 + o.z1) / 2}" stroke="${frame}" stroke-width="2"/>`;
      if ((o.e - o.s) * s > 34 || isSel) h += `<text x="${(x0 + x1) / 2}" y="${-o.z1 - 10 * k}" font-size="${10.5 * k}" text-anchor="middle" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" pointer-events="none">${esc(it.id)}</text>`;
      h += '</g>';
    }
    for (const st of sc.structures.filter((x) => x.item.wall === w)) {
      const x0 = X(st.s), x1 = X(st.e), top = (st.top || 4) - fh;
      const col = m.resolveColor(p, st.item.finish && st.item.finish.surface, '#bab7af');
      if (st.item.type === 'awning') h += `<g data-ref="${st.ref}">${rect(x0, top, x1, top + 5, `fill="${col}" opacity="0.85"`)}</g>`;
      else h += `<g data-ref="${st.ref}">${rect(x0, -fh, x1, top, `fill="${col}" stroke="${sel === st.ref ? pal.sel : pal.faint}" stroke-width="${1.4 * k}"`)}</g>`;
    }
    // outdoor lights and receptacles on this face (Electrical layer)
    {
      for (const so of sc.objects) {
        const o = so.item;
        if (!o.dev || (o.mount || DEV[o.dev].mount) !== 'ext') continue;
        if (!deviceShown(p, o, { sel })) continue;
        const face = o.y <= 0.5 ? 'back' : o.y >= M.D - 0.5 ? 'front' : o.x <= 0.5 ? 'left' : o.x >= M.L - 0.5 ? 'right' : null;
        if (face !== w) continue;
        const t = w === 'back' || w === 'front' ? o.x : o.y, cx = X(t);
        h += `<g data-ref="${so.ref}">${plateSvg(o, cx - o.w / 2, cx + o.w / 2, o.z || 0, (o.z || 0) + o.h, k, pal, sel === so.ref)}</g>`;
      }
    }
    const [cl, cr] = SEEN[w];
    for (const [c, x] of [[cl, 0], [cr, len]]) {
      h += `<g pointer-events="none"><circle cx="${x}" cy="${fh + 26 * k}" r="${10 * k}" fill="${pal.ink}"/><text x="${x}" y="${fh + 26.5 * k}" font-size="${12 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.surface}" font-family="Barlow Condensed, system-ui" font-weight="700">${c}</text></g>`;
    }
    // dims
    h += dimChain(null, [-2, fh], [0, -1], [-1, 0], 30, [
      { t0: 0, t1: fh, label: fmtDim(fh), ref: 'house', key: 'floorH', state: ds('house', 'floorH') },
      { t0: fh, t1: fh + wh, label: fmtDim(wh), ref: 'house', key: 'wallH', state: ds('house', 'wallH') },
    ], s, pal);
    const openingDims = (selO) => {
      const ref = selO.ref, it = selO.item;
      const left = FLIP[w] ? { key: 'fromB', v: selO.len - selO.e } : { key: 'fromA', v: selO.s };
      const right = FLIP[w] ? { key: 'fromA', v: selO.s } : { key: 'fromB', v: selO.len - selO.e };
      const x0 = X(selO.s), x1 = X(selO.e), xl = Math.min(x0, x1), xr = Math.max(x0, x1);
      let o = dimChain(null, [0, fh], [1, 0], [0, 1], 48, [
        { t0: 0, t1: xl, label: fmtDim(left.v), ref, key: left.key, state: ds(ref, left.key) },
        { t0: xl, t1: xr, label: fmtDim(selO.w), ref, key: 'width', state: ds(ref, 'width') },
        { t0: xr, t1: len, label: fmtDim(right.v), ref, key: right.key, state: ds(ref, right.key) },
      ], s, pal);
      const segs = [];
      if (it.type === 'window') segs.push({ t0: 0, t1: selO.z0, label: fmtDim(selO.z0), ref, key: 'sill', state: ds(ref, 'sill') });
      segs.push({ t0: selO.z0, t1: selO.z1, label: fmtDim(selO.z1 - selO.z0), ref, key: 'height', state: ds(ref, 'height') });
      o += dimChain(null, [xr, 0], [0, -1], [1, 0], 26, segs, s, pal);
      return o;
    };
    const selO = sc.openings.find((o) => o.ref === sel && o.wall === w);
    const needO = sc.openings.filter((o) => o.wall === w && o.ref !== sel && needsRef(app, o.ref));
    if (selO) h += openingDims(selO);
    else if (!needO.length || needsRef(app, 'house')) h += dimChain(null, [0, fh], [1, 0], [0, 1], needO.length ? 96 : 48, [{ t0: 0, t1: len, label: fmtDim(M.wallLen(w)), ref: 'house', key: w, state: ds('house', w) }], s, pal);
    for (const o of needO) h += openingDims(o);
    h += elevRulers(app, k, pal);
    bb = [-60, -(wh + rise + 30), len + 60, fh + 90];
    return { h, bb };
  }

  // ---- room wall, seen from inside ----
  const idx = Math.min(app.ui.elevEdge || 0, (app.scene.rooms.find((x) => x.item.id === app.room) || { g: { edges: [1] } }).g.edges.length - 1);
  const RW = roomWallModel(app, app.room, idx);
  if (!RW) return { h: '', bb: [0, 0, 100, 100] };
  const { r, e, X, T, len } = RW;
  const room = r.item, rref = 'rm:' + room.id;
  const H = RW.h;
  const wallC = m.resolveColor(p, m.wallColorRef(p, room, idx), '#e8e5de');
  const floorC = m.resolveColor(p, room.finish && room.finish.floor, '#8b6e54');
  const ceilC = m.resolveColor(p, room.finish && room.finish.ceiling, '#f6f5f1');
  const trimC = m.resolveColor(p, room.finish && room.finish.trim, '#f2f1ec');
  h += rect(-30, -8, len + 30, 0, `fill="${floorC}"`);
  h += rect(-30, H, len + 30, H + 6, `fill="${ceilC}" stroke="${pal.line}" stroke-width="${k}"`);
  if (e.type === 'open') h += rect(0, 0, len, H, `fill="none" stroke="${pal.faint}" stroke-dasharray="${6 * k} ${5 * k}" stroke-width="${1.4 * k}" data-ref="${rref}"`);
  else h += rect(0, 0, len, H, `fill="${wallC}" stroke="${pal.wall}" stroke-width="${1.4 * k}" data-ref="${rref}"`);
  const holes = m.holesOnEdge(sc, e, M.ext);
  const TR = m.trimSpec(p);
  // baseboard, broken at openings that reach the floor (it butts into their casing)
  if (e.type !== 'open') {
    const cuts = holes.filter((ho) => ho.z0 < 1).map((ho) => [Math.min(T(ho.t0), T(ho.t1)) - TR.cw, Math.max(T(ho.t0), T(ho.t1)) + TR.cw]).sort((a, b) => a[0] - b[0]);
    let x = 0;
    for (const [c0, c1] of cuts.concat([[len, len]])) {
      if (c0 > x) h += rect(Math.max(0, x), 0, Math.min(len, c0), TR.bh, `fill="${trimC}" stroke="${pal.line}" stroke-width="${0.6 * k}" pointer-events="none"`);
      x = Math.max(x, c1);
    }
  }
  for (const ho of holes) {
    const x0 = T(ho.t0), x1 = T(ho.t1);
    const isSel = sel === ho.ref;
    const it = m.getItem(p, ho.ref);
    const isWin = ho.kind === 'window';
    const fill = isWin ? m.resolveColor(p, it.finish && it.finish.glass, '#9fc6df') : m.resolveColor(p, it.finish && it.finish.door, '#f1efe9');
    const st = m.status(p, ho.ref).state;
    const xl = Math.min(x0, x1), xr = Math.max(x0, x1);
    h += `<g data-ref="${ho.ref}">`;
    // flat casing: sides (and under a window), taller head
    h += rect(xl - TR.cw, ho.z0 < 1 ? 0 : ho.z0 - TR.cw, xr + TR.cw, ho.z1 + TR.ch, `fill="${trimC}" stroke="${pal.line}" stroke-width="${0.8 * k}"`);
    h += `<line x1="${xl - TR.cw}" y1="${-ho.z1}" x2="${xr + TR.cw}" y2="${-ho.z1}" stroke="${pal.line}" stroke-width="${0.5 * k}" pointer-events="none"/>`;
    h += rect(Math.min(x0, x1), ho.z0, Math.max(x0, x1), ho.z1, `fill="${fill}" stroke="${isSel ? pal.sel : isWin ? pal.win : pal.idoor}" stroke-width="${(isSel ? 3 : 1.6) * k}" ${st === 'plan' && !isSel ? `stroke-dasharray="${4 * k} ${3 * k}"` : ''}`);
    h += `<text x="${(x0 + x1) / 2}" y="${-ho.z1 - 12 * k}" font-size="${10.5 * k}" text-anchor="middle" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" pointer-events="none">${esc(it.kind === "opening" ? it.id : it.name || it.id)}</text></g>`;
  }
  // objects near this wall
  const near = [];
  const plates = [];
  for (const so of sc.objects) {
    const o = so.item;
    const ds2 = so.corners.map((c) => (c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
    if (o.dev) {
      // Electrical layer: plates on this wall face, and vents in the floor along it
      if (!deviceShown(p, o, { sel })) continue;
      const mount = o.mount || DEV[o.dev].mount;
      const dc = (o.x - e.a[0]) * e.n[0] + (o.y - e.a[1]) * e.n[1];
      if (mount === 'wall' ? dc < -0.5 || dc > 6 : mount === 'floor' ? dc < 0 || dc > 30 : true) continue;
      if (mount === 'wall' && o.room && o.room !== room.id) continue;
      const xs = so.corners.map((c) => X(c)), x0 = Math.min(...xs), x1 = Math.max(...xs);
      if (x1 < 0 || x0 > len) continue;
      const cxx = (x0 + x1) / 2, ww = mount === 'floor' ? x1 - x0 : o.w;
      plates.push({ so, x0: cxx - ww / 2, x1: cxx + ww / 2, z0: mount === 'floor' ? 0 : o.z || 0, z1: mount === 'floor' ? 1.5 : (o.z || 0) + o.h });
      continue;
    }
    const dmin = Math.min(...ds2), dmax = Math.max(...ds2);
    if (dmax < -1 || dmin > 60) continue;
    const xs = so.corners.map((c) => X(c));
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x1 < 0 || x0 > len) continue;
    if (o.room && o.room !== room.id && dmin > 12) continue;
    near.push({ so, x0, x1, d: dmin });
  }
  near.sort((a, b) => b.d - a.d);
  for (const { so, x0, x1 } of near) {
    const o = so.item, isSel = sel === so.ref;
    const col = m.resolveColor(p, o.color, '#7e95ad');
    const z0 = o.z || 0;
    const rr = Math.min(1.25, Math.min(o.w, o.h, o.d) * 0.12);
    h += `<g data-ref="${so.ref}">`;
    if (o.wire) h += rect(x0, z0, x1, z0 + o.h, `fill="transparent" stroke="${isSel ? pal.sel : col}" stroke-width="${2 * k}" stroke-dasharray="${5 * k} ${3 * k}"`);
    else {
      const topH = o.top ? o.top.t || 1.5 : 0;
      h += rect(x0, z0, x1, z0 + o.h - topH, `rx="${rr}" fill="${col}" fill-opacity="${o.opacity ?? 1}" stroke="${isSel ? pal.sel : pal.ink}" stroke-opacity="${isSel ? 1 : 0.5}" stroke-width="${(isSel ? 2.6 : 1) * k}"`);
      if (o.top) h += rect(x0 - 0.75, z0 + o.h - topH, x1 + 0.75, z0 + o.h, `rx="${Math.min(rr, topH / 2)}" fill="${m.resolveColor(p, o.top.color, col)}"`);
    }
    if (o.label !== false || isSel) h += `<text x="${(x0 + x1) / 2}" y="${-(z0 + o.h / 2)}" font-size="${10.5 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" paint-order="stroke" stroke="${pal.surface}" stroke-width="${2.5 * k}" pointer-events="none">${esc(o.name)}</text>`;
    h += '</g>';
  }
  for (const pl of plates) h += `<g data-ref="${pl.so.ref}">${plateSvg(pl.so.item, pl.x0, pl.x1, pl.z0, pl.z1, k, pal, sel === pl.so.ref)}</g>`;
  // dims: wall length and ceiling height
  h += dimChain(null, [0, 8], [1, 0], [0, 1], 22, [{ t0: 0, t1: len, label: fmtDim(len), ref: rref, key: 'e' + idx, state: ds(rref, 'e' + idx) }], s, pal);
  h += dimChain(null, [0, 0], [0, -1], [-1, 0], 26, [{ t0: 0, t1: H, label: fmtDim(H), ref: rref, key: 'h', state: ds(rref, 'h') }], s, pal);
  const holeDims = (selHole) => {
    const ref = selHole.ref, it = m.getItem(p, ref);
    let o = '';
    const x0 = Math.min(T(selHole.t0), T(selHole.t1)), x1 = Math.max(T(selHole.t0), T(selHole.t1));
    if (it.kind === 'feature' && it.edge === idx && featureOwner(app, it) === room.id) {
      const leftKey = T(0) === 0 ? 'fromStart' : 'fromEnd', rightKey = leftKey === 'fromStart' ? 'fromEnd' : 'fromStart';
      o += dimChain(null, [0, 8], [1, 0], [0, 1], 64, [
        { t0: 0, t1: x0, label: fmtDim(x0), ref, key: leftKey, state: ds(ref, leftKey) },
        { t0: x0, t1: x1, label: fmtDim(x1 - x0), ref, key: 'width', state: ds(ref, 'width') },
        { t0: x1, t1: len, label: fmtDim(len - x1), ref, key: rightKey, state: ds(ref, rightKey) },
      ], s, pal);
      o += dimChain(null, [x1, 0], [0, -1], [1, 0], 22, [{ t0: 0, t1: selHole.z1, label: fmtDim(selHole.z1), ref, key: 'height', state: ds(ref, 'height') }], s, pal);
      return o;
    }
    // positions in this room are computed from the shared measurements
    o += dimChain(null, [0, 8], [1, 0], [0, 1], 64, [
      { t0: 0, t1: x0, label: fmtDim(x0), state: 'free' },
      { t0: x0, t1: x1, label: fmtDim(x1 - x0), state: 'free' },
      { t0: x1, t1: len, label: fmtDim(len - x1), state: 'free' },
    ], s, pal);
    const segs = [];
    if (it.kind === 'opening' && it.type === 'window') {
      segs.push({ t0: 0, t1: selHole.z0, label: fmtDim(selHole.z0), ref, key: 'sill', state: ds(ref, 'sill') });
      segs.push({ t0: selHole.z0, t1: selHole.z1, label: fmtDim(selHole.z1 - selHole.z0), ref, key: 'height', state: ds(ref, 'height') });
    } else segs.push({ t0: selHole.z0, t1: selHole.z1, label: fmtDim(selHole.z1 - selHole.z0), ref, key: 'height', state: ds(ref, 'height') });
    // covering sizes: outside of the casing (outside mount)
    if (it.kind === 'opening' && it.dims.inW && sel === ref) {
      const TRm = m.trimSpec(p), cs = m.coverSizes(p, it);
      const [iw, ih] = cs.outside, cx = (x0 + x1) / 2;
      const zb = selHole.z0 < 1 ? 0 : selHole.z0 - TRm.cw;
      o += dimChain(null, [cx - iw / 2, -(zb + ih)], [1, 0], [0, -1], 18, [{ t0: 0, t1: iw, label: 'Casing ' + fmtDim(iw), ref, key: 'inW', state: ds(ref, 'inW') }], s, pal);
      o += dimChain(null, [cx - iw / 2, -zb], [0, -1], [-1, 0], 18, [{ t0: 0, t1: ih, label: 'Casing ' + fmtDim(ih), ref, key: 'inH', state: ds(ref, 'inH') }], s, pal);
    }
    o += dimChain(null, [x1, 0], [0, -1], [1, 0], 26, segs, s, pal);
    return o;
  };
  for (const ho of holes) if (ho.ref === sel || needsRef(app, ho.ref)) h += holeDims(ho);
  const objDims = (selObj) => {
    const o = selObj.so.item, ref = selObj.so.ref;
    let out = dimChain(null, [0, -((o.z || 0) + o.h)], [1, 0], [0, -1], 16, [
      { t0: 0, t1: selObj.x0, label: fmtDim(selObj.x0), state: 'free' },
      { t0: selObj.x0, t1: selObj.x1, label: fmtDim(selObj.x1 - selObj.x0), state: 'free' },
      { t0: selObj.x1, t1: len, label: fmtDim(len - selObj.x1), state: 'free' },
    ], s, pal);
    const zsegs = [];
    if ((o.z || 0) > 0.5 || (o.track && needsRef(app, ref))) zsegs.push({ t0: 0, t1: o.z || 0, label: fmtDim(o.z || 0), ref, key: 'z', state: o.track ? ds(ref, 'z') : 'free' });
    zsegs.push({ t0: o.z || 0, t1: (o.z || 0) + o.h, label: fmtDim(o.h), ref, key: 'h', state: o.track ? ds(ref, 'h') : 'free' });
    out += dimChain(null, [selObj.x1, 0], [0, -1], [1, 0], 18, zsegs, s, pal);
    return out;
  };
  for (const n of near) if (n.so.ref === sel || needsRef(app, n.so.ref)) h += objDims(n);
  h += `<text x="${len / 2}" y="${-H - 44 * k}" font-size="${12 * k}" text-anchor="middle" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" letter-spacing="${0.8 * k}" pointer-events="none">${esc(room.name.toUpperCase())} · WALL ${idx + 1} · ${esc(m.sideName(e.n).toUpperCase())}</text>`;
  h += elevRulers(app, k, pal);
  bb = [-70, -(H + 40), len + 70, 110];
  return { h, bb };
}

export function elevCtx(app) {
  if (app.room) {
    const r = app.scene.rooms.find((x) => x.item.id === app.room);
    const n = r ? r.g.edges.length : 1;
    return { room: app.room, edge: Math.min(app.ui.elevEdge || 0, n - 1) };
  }
  return { wall: app.ui.elevWall };
}

const needsRef = (app, ref) => !!(app.calc && app.calc.needs.some((n) => n.ref === ref));

function elevRulers(app, k, pal) {
  const ctx = elevCtx(app), F = elevFrame(app.scene, ctx);
  if (!F) return '';
  let h = '';
  const show = app.p.settings.showRulers !== false;
  for (const r of app.p.rulers || []) {
    if (r.view !== 'elev' || !sameCtx(r.ctx, ctx)) continue;
    const isSel = app.sel === 'ru:' + r.id;
    if (!isSel && (!show || r.hidden)) continue;
    const pts = rulerPts(app.scene, r).map((q) => [F.X(q[0]), -q[1]]);
    const ed = app.rulerEdit && app.rulerEdit.id === r.id ? app.rulerEdit : null;
    if (ed && ed.res) pts[ed.i] = [ed.res.pt[0], -ed.res.pt[1]];
    // every ruler shows which figures rest on unmeasured (plan) values
    const A = isSel && app.calc && app.calc.id === r.id ? app.calc : rulerBasis(app, r);
    h += rulerSvg(pts, k, pal, { id: r.id, sel: isSel, name: r.name, legState: A && A.legState, flags: isSel && A ? A.loose : null, pick: isSel && app.rulerPick && app.rulerPick.id === r.id ? app.rulerPick.i : null });
    if (ed && ed.res) h += dragRing([ed.res.pt[0], -ed.res.pt[1]], k, pal) + snapMarker([ed.res.pt[0], -ed.res.pt[1]], ed.res.lbl, k, pal);
  }
  if (app.view === 'elev') h += draftSvg(app, { view: 'elev', ctx: () => ctx, toDisp: (q) => [q[0], -q[1]] }, k, pal);
  return h;
}

function featureOwner(app, f) { const r = m.featureRoom(app.p, f.id); return r && r.id; }

export class ElevView {
  constructor(svg, app) {
    this.svg = svg; this.app = app; this.key = null;
    this.pz = new PanZoom(svg, {
      insets: () => app.insets(), onView: () => this.render(),
      onTap: (e, t, w) => this.tap(t, w), onDoubleTap: (e, t, w) => { if (app.tool || app.rulerPick) this.tap(t, w); else this.pz.zoomAt(2, e.clientX, e.clientY); }, minS: 0.05, maxS: 30,
      dragStart: (e, t, w) => this.dragStart(t, w, e), drag: (w) => this.drag(w), dragEnd: (w, cancel) => this.dragEnd(cancel),
      hold: (e, t, w) => { if (!toolHold(app, this.ad(), t, w)) return false; this.render(); app.renderCtx(); return true; },
    });
  }
  ad() {
    const app = this.app, tol = 14 / this.pz.s;
    return { view: 'elev', ctx: () => elevCtx(app), toPt: (w) => [w[0], -w[1]], toDisp: (q) => [q[0], -q[1]], s: this.pz.s, snap: (pt, from) => snapElev(app, elevCtx(app), pt, tol, from) };
  }
  dragStart(t, w, e) { return toolDown(this.app, this.ad(), t, w, e); }
  drag(w) { if (toolMove(this.app, this.ad(), w)) this.render(); }
  dragEnd(cancel) { toolUp(this.app, this.ad(), cancel); }
  tap(t, w) {
    if (w && toolTap(this.app, this.ad(), t, w)) return;
    const dl = t.closest && t.closest('[data-dim]');
    if (dl) { const [ref, key] = dl.getAttribute('data-dim').split('|'); this.app.openDim(ref, key); return; }
    const it = t.closest && t.closest('[data-ref]');
    this.app.select(it ? it.getAttribute('data-ref') : null, { keepView: true });
  }
  viewKey() { return this.app.room ? `r:${this.app.room}:${this.app.ui.elevEdge}` : `w:${this.app.ui.elevWall}`; }
  fit() { const pal = palette(false); const { bb } = drawElev(this.app, this.pz.s, pal); this.pz.fit(bb, 48); }
  render() {
    if (!this.app.scene) return;
    const key = this.viewKey();
    if (key !== this.key) { this.key = key; this.fit(); return; }
    const pal = palette(false);
    this.svg.style.background = pal.canvas;
    let h = drawElev(this.app, this.pz.s, pal).h;
    h += gridSvg(this.app, this.pz.viewBox(), this.pz.s, pal);
    const app = this.app;
    if (app.kp) { const ctx = elevCtx(app), g = measureGuide(app, app.kp.ref, app.kp.key, ctx); if (guideCtxMatches(g, ctx)) h += guideSvg(g, 1 / this.pz.s, pal); }
    this.svg.innerHTML = h;
  }
}
