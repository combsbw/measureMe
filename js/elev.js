// Elevations: exterior walls seen from outside, or a room's wall seen from inside.
// World units are inches; screen y is -z.
import * as m from './model.js';
import { fmtDim } from './measure.js';
import { PanZoom } from './panzoom.js';
import { palette, dimChain, dimState } from './plan.js';
import { elevFrame, sameCtx, rulerSvg, snapMarker, snapGeneric } from './ruler.js';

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
        const cx = X((door.s + door.e) / 2), half = en.width / 2, col = en.column || 6;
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
    const [cl, cr] = SEEN[w];
    for (const [c, x] of [[cl, 0], [cr, len]]) {
      h += `<g pointer-events="none"><circle cx="${x}" cy="${fh + 26 * k}" r="${10 * k}" fill="${pal.ink}"/><text x="${x}" y="${fh + 26.5 * k}" font-size="${12 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.surface}" font-family="Barlow Condensed, system-ui" font-weight="700">${c}</text></g>`;
    }
    // dims
    h += dimChain(null, [-2, fh], [0, -1], [-1, 0], 30, [
      { t0: 0, t1: fh, label: fmtDim(fh), ref: 'house', key: 'floorH', state: ds('house', 'floorH') },
      { t0: fh, t1: fh + wh, label: fmtDim(wh), ref: 'house', key: 'wallH', state: ds('house', 'wallH') },
    ], s, pal);
    const selO = sc.openings.find((o) => o.ref === sel && o.wall === w);
    if (selO) {
      const it = selO.item;
      const left = FLIP[w] ? { key: 'fromB', v: selO.len - selO.e } : { key: 'fromA', v: selO.s };
      const right = FLIP[w] ? { key: 'fromA', v: selO.s } : { key: 'fromB', v: selO.len - selO.e };
      const x0 = X(selO.s), x1 = X(selO.e), xl = Math.min(x0, x1), xr = Math.max(x0, x1);
      h += dimChain(null, [0, fh], [1, 0], [0, 1], 48, [
        { t0: 0, t1: xl, label: fmtDim(left.v), ref: sel, key: left.key, state: ds(sel, left.key) },
        { t0: xl, t1: xr, label: fmtDim(selO.w), ref: sel, key: 'width', state: ds(sel, 'width') },
        { t0: xr, t1: len, label: fmtDim(right.v), ref: sel, key: right.key, state: ds(sel, right.key) },
      ], s, pal);
      const segs = [];
      if (it.type === 'window') segs.push({ t0: 0, t1: selO.z0, label: fmtDim(selO.z0), ref: sel, key: 'sill', state: ds(sel, 'sill') });
      segs.push({ t0: selO.z0, t1: selO.z1, label: fmtDim(selO.z1 - selO.z0), ref: sel, key: 'height', state: ds(sel, 'height') });
      h += dimChain(null, [xr, 0], [0, -1], [1, 0], 26, segs, s, pal);
    } else {
      h += dimChain(null, [0, fh], [1, 0], [0, 1], 48, [{ t0: 0, t1: len, label: fmtDim(M.wallLen(w)), ref: 'house', key: w, state: ds('house', w) }], s, pal);
    }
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
  h += rect(0, 0, len, 4, `fill="${trimC}" pointer-events="none"`);
  const holes = m.holesOnEdge(sc, e, M.ext);
  for (const ho of holes) {
    const x0 = T(ho.t0), x1 = T(ho.t1);
    const isSel = sel === ho.ref;
    const it = m.getItem(p, ho.ref);
    const isWin = ho.kind === 'window';
    const fill = isWin ? m.resolveColor(p, it.finish && it.finish.glass, '#9fc6df') : m.resolveColor(p, it.finish && it.finish.door, '#f1efe9');
    const st = m.status(p, ho.ref).state;
    h += `<g data-ref="${ho.ref}">`;
    h += rect(x0 - 3.5, ho.z0 - (isWin ? 3.5 : 0), x1 + 3.5, ho.z1 + 3.5, `fill="${trimC}" stroke="${pal.line}" stroke-width="${0.8 * k}"`);
    h += rect(Math.min(x0, x1), ho.z0, Math.max(x0, x1), ho.z1, `fill="${fill}" stroke="${isSel ? pal.sel : isWin ? pal.win : pal.idoor}" stroke-width="${(isSel ? 3 : 1.6) * k}" ${st === 'plan' && !isSel ? `stroke-dasharray="${4 * k} ${3 * k}"` : ''}`);
    h += `<text x="${(x0 + x1) / 2}" y="${-ho.z1 - 12 * k}" font-size="${10.5 * k}" text-anchor="middle" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" pointer-events="none">${esc(it.name || it.id)}</text></g>`;
  }
  // objects near this wall
  const near = [];
  for (const so of sc.objects) {
    const o = so.item;
    const ds2 = so.corners.map((c) => (c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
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
    h += `<g data-ref="${so.ref}">`;
    if (o.wire) h += rect(x0, z0, x1, z0 + o.h, `fill="transparent" stroke="${isSel ? pal.sel : col}" stroke-width="${2 * k}" stroke-dasharray="${5 * k} ${3 * k}"`);
    else {
      const topH = o.top ? o.top.t || 1.5 : 0;
      h += rect(x0, z0, x1, z0 + o.h - topH, `fill="${col}" fill-opacity="${o.opacity ?? 1}" stroke="${isSel ? pal.sel : pal.ink}" stroke-opacity="${isSel ? 1 : 0.5}" stroke-width="${(isSel ? 2.6 : 1) * k}"`);
      if (o.top) h += rect(x0 - 0.75, z0 + o.h - topH, x1 + 0.75, z0 + o.h, `fill="${m.resolveColor(p, o.top.color, col)}"`);
    }
    h += `<text x="${(x0 + x1) / 2}" y="${-(z0 + o.h / 2)}" font-size="${10.5 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" paint-order="stroke" stroke="${pal.surface}" stroke-width="${2.5 * k}" pointer-events="none">${esc(o.name)}</text></g>`;
  }
  // dims: wall length and ceiling height
  h += dimChain(null, [0, 8], [1, 0], [0, 1], 22, [{ t0: 0, t1: len, label: fmtDim(len), ref: rref, key: 'e' + idx, state: ds(rref, 'e' + idx) }], s, pal);
  h += dimChain(null, [0, 0], [0, -1], [-1, 0], 26, [{ t0: 0, t1: H, label: fmtDim(H), ref: rref, key: 'h', state: ds(rref, 'h') }], s, pal);
  const selHole = holes.find((ho) => ho.ref === sel);
  if (selHole) {
    const it = m.getItem(p, sel);
    const x0 = Math.min(T(selHole.t0), T(selHole.t1)), x1 = Math.max(T(selHole.t0), T(selHole.t1));
    if (it.kind === 'feature' && it.edge === idx && featureOwner(app, it) === room.id) {
      const leftKey = T(0) === 0 ? 'fromStart' : 'fromEnd', rightKey = leftKey === 'fromStart' ? 'fromEnd' : 'fromStart';
      h += dimChain(null, [0, 8], [1, 0], [0, 1], 64, [
        { t0: 0, t1: x0, label: fmtDim(x0), ref: sel, key: leftKey, state: ds(sel, leftKey) },
        { t0: x0, t1: x1, label: fmtDim(x1 - x0), ref: sel, key: 'width', state: ds(sel, 'width') },
        { t0: x1, t1: len, label: fmtDim(len - x1), ref: sel, key: rightKey, state: ds(sel, rightKey) },
      ], s, pal);
      h += dimChain(null, [x1, 0], [0, -1], [1, 0], 22, [{ t0: 0, t1: selHole.z1, label: fmtDim(selHole.z1), ref: sel, key: 'height', state: ds(sel, 'height') }], s, pal);
    } else {
      // positions in this room are computed from the shared measurements
      h += dimChain(null, [0, 8], [1, 0], [0, 1], 64, [
        { t0: 0, t1: x0, label: fmtDim(x0), state: 'free' },
        { t0: x0, t1: x1, label: fmtDim(x1 - x0), state: 'free' },
        { t0: x1, t1: len, label: fmtDim(len - x1), state: 'free' },
      ], s, pal);
      const segs = [];
      if (it.kind === 'opening' && it.type === 'window') {
        segs.push({ t0: 0, t1: selHole.z0, label: fmtDim(selHole.z0), ref: sel, key: 'sill', state: ds(sel, 'sill') });
        segs.push({ t0: selHole.z0, t1: selHole.z1, label: fmtDim(selHole.z1 - selHole.z0), ref: sel, key: 'height', state: ds(sel, 'height') });
        if (it.dims.inW) {
          const cx = (x0 + x1) / 2, iw = m.val(it.dims.inW), ih = m.val(it.dims.inH);
          const zt = (selHole.z0 + selHole.z1) / 2 + ih / 2;
          h += dimChain(null, [cx - iw / 2, -zt], [1, 0], [0, -1], 18, [{ t0: 0, t1: iw, label: 'Trim ' + fmtDim(iw), ref: sel, key: 'inW', state: ds(sel, 'inW') }], s, pal);
          h += dimChain(null, [x0 - 4, -(zt - ih)], [0, -1], [-1, 0], 18, [{ t0: 0, t1: ih, label: 'Trim ' + fmtDim(ih), ref: sel, key: 'inH', state: ds(sel, 'inH') }], s, pal);
        }
      } else segs.push({ t0: selHole.z0, t1: selHole.z1, label: fmtDim(selHole.z1 - selHole.z0), ref: sel, key: 'height', state: ds(sel, 'height') });
      h += dimChain(null, [x1, 0], [0, -1], [1, 0], 26, segs, s, pal);
    }
  }
  const selObj = near.find((n) => n.so.ref === sel);
  if (selObj) {
    const o = selObj.so.item;
    h += dimChain(null, [0, -((o.z || 0) + o.h)], [1, 0], [0, -1], 16, [
      { t0: 0, t1: selObj.x0, label: fmtDim(selObj.x0), state: 'free' },
      { t0: selObj.x0, t1: selObj.x1, label: fmtDim(selObj.x1 - selObj.x0), state: 'free' },
      { t0: selObj.x1, t1: len, label: fmtDim(len - selObj.x1), state: 'free' },
    ], s, pal);
    const zsegs = [];
    if ((o.z || 0) > 0.5) zsegs.push({ t0: 0, t1: o.z, label: fmtDim(o.z), ref: sel, key: 'z', state: o.track ? ds(sel, 'z') : 'free' });
    zsegs.push({ t0: o.z || 0, t1: (o.z || 0) + o.h, label: fmtDim(o.h), ref: sel, key: 'h', state: o.track ? ds(sel, 'h') : 'free' });
    h += dimChain(null, [selObj.x1, 0], [0, -1], [1, 0], 18, zsegs, s, pal);
  }
  h += `<text x="${len / 2}" y="${-H - 22 * k}" font-size="${12 * k}" text-anchor="middle" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" letter-spacing="${0.8 * k}" pointer-events="none">${esc(room.name.toUpperCase())} · WALL ${idx + 1} · ${esc(m.sideName(e.n).toUpperCase())}</text>`;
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

function elevRulers(app, k, pal) {
  const ctx = elevCtx(app), F = elevFrame(app.scene, ctx);
  if (!F) return '';
  let h = '';
  const show = app.p.settings.showRulers !== false;
  const P = (an) => [F.X(an.t), -an.z];
  for (const r of app.p.rulers || []) {
    if (r.view !== 'elev' || !sameCtx(r.ctx, ctx)) continue;
    const isSel = app.sel === 'ru:' + r.id;
    if (!isSel && (!show || r.hidden)) continue;
    let a = P(r.a), b = P(r.b);
    const ed = app.rulerEdit;
    if (ed && ed.id === r.id && ed.res) { const q = [ed.res.pt[0], -ed.res.pt[1]]; if (ed.which === 'a') a = q; else b = q; }
    h += rulerSvg(a, b, Math.hypot(b[0] - a[0], b[1] - a[1]), k, pal, { id: r.id, sel: isSel, name: r.name });
    if (ed && ed.id === r.id && ed.res) h += snapMarker([ed.res.pt[0], -ed.res.pt[1]], ed.res.lbl, k, pal);
  }
  if (app.view === 'elev' && app.rulerDraft) {
    const d = app.rulerDraft, a = [d.a.pt[0], -d.a.pt[1]], b = [d.b.pt[0], -d.b.pt[1]];
    h += rulerSvg(a, b, Math.hypot(b[0] - a[0], b[1] - a[1]), k, pal, { draft: true });
    h += snapMarker(a, '', k, pal) + snapMarker(b, d.b.lbl, k, pal);
  }
  const pd = app.rulerPending;
  if (app.view === 'elev' && pd && pd.view === 'elev') h += snapMarker([pd.pt[0], -pd.pt[1]], pd.lbl || 'Start', k, pal);
  return h;
}

// Things a ruler end can snap to on the current elevation, in (X, z).
export function elevTargets(app) {
  const sc = app.scene, M = sc.M, p = app.p;
  const ctx = elevCtx(app), F = elevFrame(sc, ctx);
  const points = [], lines = [];
  const pt = (X, z, lbl) => points.push({ pt: [X, z], an: { lbl }, lbl });
  const ln = (a, b, lbl) => lines.push({ a, b, lbl, an: () => ({ lbl }) });
  const rect = (x0, x1, z0, z1, name) => {
    pt(x0, z0, name + ' corner'); pt(x1, z0, name + ' corner'); pt(x0, z1, name + ' corner'); pt(x1, z1, name + ' corner');
    ln([x0, z0], [x1, z0], name + ' bottom'); ln([x0, z1], [x1, z1], name + ' top'); ln([x0, z0], [x0, z1], name + ' side'); ln([x1, z0], [x1, z1], name + ' side');
  };
  if (!F) return { F, ctx, points, lines };
  if (ctx.wall) {
    const len = F.len, fh = M.floorH, wh = M.wallH;
    for (const X of [0, len]) { pt(X, -fh, 'Grade at corner'); pt(X, 0, 'Floor line at corner'); pt(X, wh, 'Eave at corner'); ln([X, -fh], [X, wh], 'House corner'); }
    ln([-200, -fh], [len + 200, -fh], 'Grade'); ln([0, 0], [len, 0], 'Floor line'); ln([0, wh], [len, wh], 'Eave');
    for (const o of sc.openings.filter((x) => x.wall === ctx.wall)) { const a = F.X(o.s), b = F.X(o.e); rect(Math.min(a, b), Math.max(a, b), o.z0, o.z1, o.item.id); }
  } else {
    const e = F.e, len = F.len, H = m.val(F.room.item.dims.h);
    for (const X of [0, len]) { pt(X, 0, 'Floor at corner'); pt(X, H, 'Ceiling at corner'); ln([X, 0], [X, H], 'Room corner'); }
    ln([0, 0], [len, 0], 'Floor'); ln([0, H], [len, H], 'Ceiling');
    for (const ho of m.holesOnEdge(sc, e, M.ext)) {
      const a = F.X(ho.t0), b = F.X(ho.t1), it = m.getItem(p, ho.ref);
      rect(Math.min(a, b), Math.max(a, b), ho.z0, ho.z1, it ? it.name : 'Opening');
    }
    for (const so of sc.objects) {
      const ds = so.corners.map((c) => (c[0] - e.a[0]) * e.n[0] + (c[1] - e.a[1]) * e.n[1]);
      if (Math.max(...ds) < -1 || Math.min(...ds) > 60) continue;
      const xs = so.corners.map((c) => F.X((c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]));
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      if (x1 < 0 || x0 > len) continue;
      const o = so.item;
      rect(x0, x1, o.z || 0, (o.z || 0) + o.h, o.name);
    }
  }
  return { F, ctx, points, lines };
}
export function snapElev(app, pt, tol, from) {
  const T = elevTargets(app);
  const res = snapGeneric(pt, from, tol, T.points, T.lines, () => ({}));
  res.an = { t: T.F ? T.F.T(res.pt[0]) : res.pt[0], z: res.pt[1], lbl: res.an && res.an.lbl ? res.an.lbl : res.lbl || '' };
  res.ctx = T.ctx;
  return res;
}

function featureOwner(app, f) { const r = m.featureRoom(app.p, f.id); return r && r.id; }

export class ElevView {
  constructor(svg, app) {
    this.svg = svg; this.app = app; this.key = null;
    this.pz = new PanZoom(svg, {
      insets: () => app.insets(), onView: () => this.render(),
      onTap: (e, t) => this.tap(t), onDoubleTap: (e, t) => this.pz.zoomAt(2, e.clientX, e.clientY), minS: 0.05, maxS: 30,
      dragStart: (e, t, w) => this.dragStart(t, w), drag: (w) => this.drag(w), dragEnd: (w, cancel) => this.dragEnd(cancel),
    });
  }
  rulerTol() { return 14 / this.pz.s; }
  dragStart(t, w) {
    const app = this.app, pt = [w[0], -w[1]];
    const hd = t.closest && t.closest('[data-handle]');
    if (hd && app.sel && app.sel.startsWith('ru:')) {
      const r = m.getItem(app.p, app.sel);
      if (r && r.view === 'elev') { app.rulerEdit = { id: r.id, which: hd.getAttribute('data-handle'), res: null }; return true; }
    }
    if (app.tool !== 'ruler') return false;
    const from = app.rulerPending && app.rulerPending.view === 'elev' ? app.rulerPending.pt : null;
    this.rStart = { raw: pt, res: snapElev(app, pt, this.rulerTol(), from), target: t, moved: false };
    return true;
  }
  drag(w) {
    const app = this.app, pt = [w[0], -w[1]];
    if (app.rulerEdit) {
      const r = m.getItem(app.p, 'ru:' + app.rulerEdit.id);
      const F = elevFrame(app.scene, r.ctx);
      const oth = app.rulerEdit.which === 'a' ? r.b : r.a;
      app.rulerEdit.res = snapElev(app, pt, this.rulerTol(), [F.X(oth.t), oth.z]);
      this.render(); return;
    }
    if (!this.rStart) return;
    const st = this.rStart;
    if (!st.moved && Math.hypot(pt[0] - st.raw[0], pt[1] - st.raw[1]) * this.pz.s < 6) return;
    st.moved = true; app.rulerPending = null;
    app.rulerDraft = { a: st.res, b: snapElev(app, pt, this.rulerTol(), st.res.pt) };
    this.render();
  }
  dragEnd(cancel) {
    const app = this.app;
    if (app.rulerEdit) {
      const ed = app.rulerEdit; app.rulerEdit = null;
      if (ed.res && !cancel) app.commit('Move ruler end', (p) => { const r = m.getItem(p, 'ru:' + ed.id); r[ed.which] = { t: ed.res.an.t, z: ed.res.an.z, lbl: ed.res.an.lbl }; });
      else this.render();
      return;
    }
    if (!this.rStart) return;
    const st = this.rStart; this.rStart = null;
    if (cancel) { app.rulerDraft = null; this.render(); return; }
    if (st.moved && app.rulerDraft) {
      const d = app.rulerDraft; app.rulerDraft = null;
      if (Math.hypot(d.b.pt[0] - d.a.pt[0], d.b.pt[1] - d.a.pt[1]) >= 0.25) app.addRuler('elev', d.a.ctx, d.a.an, d.b.an); else this.render();
      return;
    }
    const rt = st.target.closest && st.target.closest('[data-ref^="ru:"]');
    if (!app.rulerPending && rt) { app.select(rt.getAttribute('data-ref'), { keepView: true }); return; }
    if (!app.rulerPending) { app.rulerPending = Object.assign({ view: 'elev' }, st.res); app.toast('Start set. Tap or drag to the end point.'); this.render(); return; }
    const a = app.rulerPending; app.rulerPending = null;
    if (Math.hypot(st.res.pt[0] - a.pt[0], st.res.pt[1] - a.pt[1]) >= 0.25) app.addRuler('elev', a.ctx, a.an, st.res.an); else this.render();
  }
  tap(t) {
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
    this.svg.innerHTML = drawElev(this.app, this.pz.s, pal).h;
  }
}
