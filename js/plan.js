// Top-down plan drawn as SVG in inches. Everything comes from the derived scene,
// so a new measurement redraws every room, opening and object at true scale.
import * as m from './model.js';
import { fmtDim } from './measure.js';
import { PanZoom } from './panzoom.js';
import { dragRing, rulerPts, rulerSvg, snapMarker, snapPlan, draftSvg, toolDown, toolMove, toolUp, toolHold, toolTap, rulerBasis } from './ruler.js';
import { measureGuide, guideSvg } from './guide.js';
import { devicesSvg } from './elecdraw.js';
import { snapDevice } from './elec.js';
import { gridSvg } from './grid.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const P = (pt) => `${pt[0].toFixed(2)},${pt[1].toFixed(2)}`;
const poly = (pts) => pts.map(P).join(' ');

export function palette(light) {
  const cs = getComputedStyle(document.documentElement);
  const g = (k, d) => (light ? d : (cs.getPropertyValue(k).trim() || d));
  return {
    ink: g('--ink', '#15201A'), muted: g('--muted', '#56645B'), faint: g('--faint', '#8A968E'), line: g('--line', '#CBD3CC'),
    surface: g('--surface', '#FAFBF8'), canvas: g('--canvas', '#E4E9E2'), sel: g('--sel', '#DB540D'), ok: g('--ok', '#1E8A5A'),
    warn: g('--warn', '#B87200'), need: g('--need', '#9A5B00'), win: g('--win', '#1E66B0'), door: g('--door', '#0B7A57'), idoor: g('--idoor', '#7B3FB0'),
    wall: g('--wall', '#26322B'), room: g('--room', '#DFE5DD'), room2: g('--room2', '#D7DED5'),
  };
}

function ring(cx, cy, r, st, pal, sw) {
  if (st.state === 'none') return '';
  const frac = st.total ? st.done / st.total : 0;
  let h = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pal.surface}" stroke="${pal.line}" stroke-width="${sw}"/>`;
  if (st.state === 'locked') {
    h += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pal.ink}"/>`;
    const k = r * 0.5;
    h += `<rect x="${cx - k}" y="${cy - k * 0.2}" width="${k * 2}" height="${k * 1.3}" rx="${k * 0.2}" fill="${pal.surface}"/>`;
    h += `<path d="M${cx - k * 0.6} ${cy - k * 0.2}v${-k * 0.5}a${k * 0.6} ${k * 0.6} 0 0 1 ${k * 1.2} 0v${k * 0.5}" fill="none" stroke="${pal.surface}" stroke-width="${sw}"/>`;
  } else if (frac >= 1) {
    h += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pal.ok}"/>`;
    h += `<path d="M${cx - r * 0.45} ${cy}l${r * 0.3} ${r * 0.32}l${r * 0.55} ${-r * 0.62}" fill="none" stroke="${pal.surface}" stroke-width="${sw * 1.3}" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (frac > 0) {
    const a = frac * Math.PI * 2 - Math.PI / 2;
    const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
    h += `<path d="M${cx} ${cy - r}A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${x} ${y}" fill="none" stroke="${pal.ok}" stroke-width="${sw * 1.6}"/>`;
  }
  return h;
}

// Draw a chain of dimensions along a line. segs: [{t0,t1,label,ref,key,state}]
export function dimChain(o, origin, u, nrm, offPx, segs, s, pal) {
  const k = 1 / s;
  const off = offPx * k;
  const fs = 12.5 * k, padX = 5 * k, hgt = 18 * k;
  const at = (t, q) => [origin[0] + u[0] * t + nrm[0] * q, origin[1] + u[1] * t + nrm[1] * q];
  let h = '';
  const ts = new Set();
  segs.forEach((sg) => { ts.add(sg.t0); ts.add(sg.t1); });
  for (const t of ts) {
    const a = at(t, 4 * k), b = at(t, off + 6 * k);
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="dimline" stroke-width="${0.9 * k}"/>`;
  }
  let stagger = 0;
  segs.forEach((sg) => {
    const a = at(sg.t0, off), b = at(sg.t1, off);
    const cls = sg.state || 'plan';
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="dimline ${cls}" stroke-width="${1.1 * k}"/>`;
    for (const q of [a, b]) {
      const t1 = [q[0] + (u[0] + nrm[0]) * 4 * k, q[1] + (u[1] + nrm[1]) * 4 * k], t2 = [q[0] - (u[0] + nrm[0]) * 4 * k, q[1] - (u[1] + nrm[1]) * 4 * k];
      h += `<line x1="${t1[0]}" y1="${t1[1]}" x2="${t2[0]}" y2="${t2[1]}" class="dimline ${cls}" stroke-width="${1.3 * k}"/>`;
    }
    const txt = (cls === 'plan' || cls === 'need' ? '≈ ' : '') + sg.label;
    const w = (txt.length * 6.6 + 10) * k;
    const segLen = Math.abs(sg.t1 - sg.t0) * s;
    let q = off;
    if (segLen < w * s + 6) { stagger = (stagger + 1) % 2; q = off + (stagger ? 22 : -22) * k; }
    const c = at((sg.t0 + sg.t1) / 2, q);
    const tag = sg.ref ? ` data-dim="${esc(sg.ref)}|${esc(sg.key)}"` : '';
    h += `<g class="dimlab ${cls}"${tag}><rect x="${c[0] - w / 2}" y="${c[1] - hgt / 2}" width="${w}" height="${hgt}" rx="${4 * k}" stroke-width="${1 * k}"/>` +
      `<text x="${c[0]}" y="${c[1] + 0.5 * k}" font-size="${fs}">${esc(txt)}</text></g>`;
    void padX;
  });
  return h;
}

function onFocusEdge(sc, focus, f) {
  const r = sc.rooms.find((x) => x.item.id === focus);
  if (!r) return false;
  return r.g.edges.some((e) => m.holesOnEdge({ openings: [], features: [f] }, e, 0, 7).length);
}

export function dimState(app, ref, key) {
  const it = m.getItem(app.p, ref);
  if (!it || !it.dims || !it.dims[key]) return 'free';
  if (app.kp && app.kp.ref === ref && app.kp.key === key) return 'active';
  if (!m.isMeasured(it.dims[key])) return app.needSet && app.needSet.has(ref + '|' + key) ? 'need' : 'plan';
  const bad = m.checks(app.p, ref).some((c) => c.ok === false);
  return bad ? 'warn' : 'done';
}

export function drawPlan(app, s, pal, opt = {}) {
  const p = app.p, sc = app.scene, M = sc.M, k = 1 / s;
  const elec = app.view === 'elec';
  const finish = app.ui.color === 'finish' && !elec;
  const sel = opt.noSel ? null : app.sel;
  const focus = app.room;
  let h = '';

  // outdoor pieces
  for (const st of sc.structures) {
    const it = st.item, isAwn = it.type === 'awning';
    const isSel = sel === st.ref;
    const col = m.resolveColor(p, it.finish && it.finish.surface, '#BAB7AF');
    const stt = m.status(p, st.ref).state;
    h += `<g data-ref="${st.ref}"><polygon points="${poly(st.corners)}" fill="${isAwn ? 'none' : col}" fill-opacity="${isAwn ? 0 : 0.8}" stroke="${isSel ? pal.sel : isAwn ? col : pal.faint}" stroke-width="${(isSel ? 2.4 : 1.2) * k}" ${isAwn || stt === 'plan' ? `stroke-dasharray="${6 * k} ${4 * k}"` : ''} ${isAwn ? 'pointer-events="stroke"' : ''}/></g>`;
  }

  // rooms
  sc.rooms.forEach(({ item: r, g, ref }, i) => {
    const dim = focus && focus !== r.id;
    const fill = finish ? m.resolveColor(p, r.finish && r.finish.floor, pal.room) : (i % 2 ? pal.room2 : pal.room);
    const isSel = sel === ref;
    h += `<g data-ref="${ref}" opacity="${dim ? 0.35 : 1}"><polygon points="${poly(g.pts)}" fill="${fill}" fill-opacity="${finish ? 0.75 : 1}" stroke="${isSel ? pal.sel : 'none'}" stroke-width="${2.2 * k}"/></g>`;
  });
  // room faces
  sc.rooms.forEach(({ item: r, g }) => {
    const dim = focus && focus !== r.id;
    for (const e of g.edges) {
      if (e.type === 'open') {
        if (focus === r.id || sel === 'rm:' + r.id) h += `<line x1="${e.a[0]}" y1="${e.a[1]}" x2="${e.b[0]}" y2="${e.b[1]}" stroke="${pal.faint}" stroke-width="${1 * k}" stroke-dasharray="${3 * k} ${4 * k}" pointer-events="none"/>`;
        continue;
      }
      const col = finish ? m.resolveColor(p, m.wallColorRef(p, r, e.i), pal.wall) : pal.wall;
      h += `<line x1="${e.a[0]}" y1="${e.a[1]}" x2="${e.b[0]}" y2="${e.b[1]}" stroke="${finish ? pal.wall : col}" stroke-width="${1.4 * k}" opacity="${dim ? 0.4 : 1}" stroke-linecap="square" pointer-events="none"/>`;
      if (finish) {
        const q = 2.2 * k;
        h += `<line x1="${e.a[0] + e.n[0] * q}" y1="${e.a[1] + e.n[1] * q}" x2="${e.b[0] + e.n[0] * q}" y2="${e.b[1] + e.n[1] * q}" stroke="${col}" stroke-width="${2.6 * k}" opacity="${dim ? 0.4 : 1}" pointer-events="none"/>`;
      }
    }
    if (g.closureLen > 0.5 && m.isMeasured(r.dims.e0)) {
      const a = g.edges[g.edges.length - 1].b, b = g.pts[0];
      h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${pal.warn}" stroke-width="${2 * k}" pointer-events="none"/>`;
    }
  });

  // exterior wall band
  const L = M.L, D = M.D, ex = M.ext;
  const body = finish ? m.resolveColor(p, p.house.finish && p.house.finish.body, pal.wall) : pal.wall;
  const houseSel = sel === 'house';
  const hst = m.status(p, 'house').state;
  h += `<path data-ref="house" d="M0 0H${L}V${D}H0Z M${ex} ${ex}V${D - ex}H${L - ex}V${ex}Z" fill="${body}" fill-rule="evenodd" fill-opacity="${finish ? 1 : 0.9}" stroke="${houseSel ? pal.sel : pal.wall}" stroke-width="${(houseSel ? 2.6 : 1.2) * k}" ${hst === 'plan' && !houseSel ? `stroke-dasharray="${8 * k} ${4 * k}"` : ''}/>`;

  // exterior openings
  for (const o of sc.openings) {
    const it = o.item, isSel = sel === o.ref, st = m.status(p, o.ref).state;
    const pts = [m.wallOutPoint(M, it.wall, o.s, 0), m.wallOutPoint(M, it.wall, o.e, 0), m.wallOutPoint(M, it.wall, o.e, -ex), m.wallOutPoint(M, it.wall, o.s, -ex)];
    const base = it.type === 'window' ? pal.win : pal.door;
    const fillCol = finish ? m.resolveColor(p, it.finish && (it.type === 'window' ? it.finish.glass : it.finish.door), base) : pal.surface;
    const dash = st === 'plan' && !isSel ? `stroke-dasharray="${3 * k} ${2 * k}"` : '';
    h += `<g data-ref="${o.ref}"><polygon points="${poly(pts)}" fill="${fillCol}" stroke="${isSel ? pal.sel : base}" stroke-width="${(isSel ? 2.6 : st === 'plan' ? 1.4 : 2) * k}" ${dash}/>`;
    if (it.type === 'window') { const a = m.wallOutPoint(M, it.wall, o.s, -ex / 2), b = m.wallOutPoint(M, it.wall, o.e, -ex / 2); h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${isSel ? pal.sel : base}" stroke-width="${1 * k}"/>`; }
    if (st === 'locked' || st === 'complete') {
      const c = m.wallOutPoint(M, it.wall, (o.s + o.e) / 2, -ex / 2);
      h += `<circle cx="${c[0]}" cy="${c[1]}" r="${2.4 * k}" fill="${st === 'locked' ? pal.ink : pal.ok}"/>`;
    }
    // hit area
    const hp = [m.wallOutPoint(M, it.wall, o.s, 10 * k), m.wallOutPoint(M, it.wall, o.e, 10 * k), m.wallOutPoint(M, it.wall, o.e, -ex - 10 * k), m.wallOutPoint(M, it.wall, o.s, -ex - 10 * k)];
    h += `<polygon points="${poly(hp)}" fill="transparent"/></g>`;
  }

  // interior doors
  for (const f of sc.features) {
    const isSel = sel === f.ref, st = m.status(p, f.ref).state;
    const n = f.edge.n, t = 4.5;
    const pts = [f.a, f.b, [f.b[0] - n[0] * t, f.b[1] - n[1] * t], [f.a[0] - n[0] * t, f.a[1] - n[1] * t]];
    const col = finish ? m.resolveColor(p, f.item.finish && f.item.finish.door, pal.idoor) : pal.surface;
    const dim = focus && focus !== f.room.id && !onFocusEdge(sc, focus, f);
    h += `<g data-ref="${f.ref}" opacity="${dim ? 0.5 : 1}"><polygon points="${poly(pts)}" fill="${col}" stroke="${isSel ? pal.sel : pal.idoor}" stroke-width="${(isSel ? 2.4 : 1.4) * k}" ${st === 'plan' && !isSel ? `stroke-dasharray="${3 * k} ${2 * k}"` : ''}/>`;
    const hp = [[f.a[0] + n[0] * 8 * k, f.a[1] + n[1] * 8 * k], [f.b[0] + n[0] * 8 * k, f.b[1] + n[1] * 8 * k], [f.b[0] - n[0] * (t + 8 * k), f.b[1] - n[1] * (t + 8 * k)], [f.a[0] - n[0] * (t + 8 * k), f.a[1] - n[1] * (t + 8 * k)]];
    h += `<polygon points="${poly(hp)}" fill="transparent"/></g>`;
  }

  // room labels
  sc.rooms.forEach(({ item: r, g, ref }) => {
    const dim = focus && focus !== r.id;
    const isSel = sel === ref;
    if (dim) return;
    const big = Math.min(g.bbox[2] - g.bbox[0], g.bbox[3] - g.bbox[1]) * s;
    if (r.tiny && big < 70 && !isSel && focus !== r.id) return;
    if (big < 34 && !isSel) return;
    const roomW = (g.bbox[2] - g.bbox[0]) * s;
    const name = r.name.toUpperCase();
    let fpx = Math.min(13, Math.max(10, big / 9));
    const need = (px) => name.length * px * 0.56 + px * 1.6;
    if (need(fpx) > roomW * 0.92) fpx = Math.max(7.5, (roomW * 0.92) / (name.length * 0.56 + 1.6));
    const st = elec ? { state: 'none' } : m.status(p, ref);
    const [x, y] = g.lp;
    if (need(fpx) > roomW * 0.98 && !isSel && focus !== r.id) { h += `<g pointer-events="none">${ring(x, y, 5 * k, st, pal, 1.4 * k)}</g>`; return; }
    const fs = fpx * k;
    const tw = name.length * fs * 0.52;
    h += `<g pointer-events="none"><text x="${x + 7 * k}" y="${y}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${pal.muted}" font-family="Barlow Condensed, system-ui" font-weight="600" letter-spacing="${0.06 * fs}" paint-order="stroke" stroke="${finish ? pal.surface : 'none'}" stroke-width="${finish ? 2.5 * k : 0}">${esc(name)}</text>`;
    h += ring(x - tw / 2 - 3 * k, y, 5 * k, st, pal, 1.4 * k) + '</g>';
    if (big > 120 || isSel || focus === r.id) {
      const w = g.bbox[2] - g.bbox[0], d = g.bbox[3] - g.bbox[1];
      h += `<text x="${x + 7 * k}" y="${y + fs * 1.3}" font-size="${fs * 0.85}" text-anchor="middle" dominant-baseline="central" fill="${pal.faint}" font-family="Barlow, system-ui" pointer-events="none">${fmtDim(w)} × ${fmtDim(d)}</text>`;
    }
  });

  // objects: floor items first, then wall-hung ones (uppers, mirrors, mantel) as dashed outlines above
  const drag = app.dragTemp;
  const HUNG = 40;
  const objs = sc.objects.slice().sort((a, b) => ((a.item.z || 0) >= HUNG) - ((b.item.z || 0) >= HUNG));
  let labels = '';
  for (const so of objs) {
    const o = so.item;
    if (o.dev) continue; // outlets, lights and vents: their own layer below
    if (app.ui.objects === false) continue;
    if (elec) {
      // furniture and cabinets as faint outlines for context
      h += `<path d="${roundPath(so.corners, Math.min(1.25, Math.min(o.w, o.d) * 0.12))}" fill="${pal.surface}" fill-opacity="${(o.z || 0) >= HUNG ? 0 : 0.5}" stroke="${pal.faint}" stroke-width="${0.8 * k}" ${(o.z || 0) >= HUNG ? `stroke-dasharray="${5 * k} ${4 * k}"` : ''} pointer-events="none"/>`;
      continue;
    }
    const hung = (o.z || 0) >= HUNG && !o.wire;
    let corners = so.corners;
    if (drag && drag.id === o.id) corners = m.objCorners(Object.assign({}, o, { x: drag.x, y: drag.y }));
    const isSel = sel === so.ref;
    // softened corners: about an inch, less on small things
    const poly = (C) => roundPath(C, Math.min(1.25, Math.min(o.w, o.d) * 0.12));
    const body = m.resolveColor(p, o.color, '#7E95AD');
    const topCol = o.top ? m.resolveColor(p, o.top.color, body) : body;
    const st = m.status(p, so.ref).state;
    const dim = focus && o.room !== focus;
    const dash = o.track && st === 'plan' && !isSel ? `stroke-dasharray="${4 * k} ${3 * k}"` : '';
    if (o.wire) {
      h += `<g data-ref="${so.ref}" opacity="${dim ? 0.4 : 1}"><path d="${poly(corners)}" fill="transparent" stroke="${isSel ? pal.sel : body}" stroke-width="${(isSel ? 2.4 : 1.6) * k}" ${dash || `stroke-dasharray="${5 * k} ${3 * k}"`}/></g>`;
    } else if (hung) {
      h += `<g data-ref="${so.ref}" opacity="${dim ? 0.4 : 1}"><path d="${poly(corners)}" fill="${finish ? body : pal.surface}" fill-opacity="${isSel ? 0.35 : 0.14}" stroke="${isSel ? pal.sel : pal.ink}" stroke-width="${(isSel ? 2.4 : 1) * k}" stroke-opacity="${isSel ? 1 : 0.6}" stroke-dasharray="${6 * k} ${4 * k}"/></g>`;
    } else if (!finish) {
      h += `<g data-ref="${so.ref}" opacity="${dim ? 0.4 : 1}"><path d="${poly(corners)}" fill="${pal.surface}" fill-opacity="0.92" stroke="${isSel ? pal.sel : pal.ink}" stroke-width="${(isSel ? 2.4 : 1) * k}" stroke-opacity="${isSel ? 1 : 0.75}" ${dash}/></g>`;
    } else {
      h += `<g data-ref="${so.ref}" opacity="${dim ? 0.4 : 1}"><path d="${poly(corners)}" fill="${topCol}" fill-opacity="${o.opacity ?? 1}" stroke="${isSel ? pal.sel : o.top ? body : pal.ink}" stroke-width="${(isSel ? 2.4 : o.top ? 2.2 : 0.9) * k}" stroke-opacity="${isSel ? 1 : 0.7}" ${dash}/></g>`;
    }
    const bb = m.bbox(corners);
    const minPx = Math.min(o.w, o.d) * s;
    if ((o.label !== false && !hung && (minPx > 26 || isSel)) || isSel) {
      const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      const fs = Math.min(11.5, Math.max(9, minPx / 4)) * k;
      labels += `<text x="${cx}" y="${cy}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" pointer-events="none" paint-order="stroke" stroke="${pal.surface}" stroke-width="${2.5 * k}">${esc(o.name)}</text>`;
    }
  }
  h += labels;
  // outlets, switches, lights, vents: always in the Electric view, on the plan when the layer is on
  if (elec || p.settings.showDevices) h += devicesSvg(app, k, pal, { elec });

  // rulers (the selected one goes on top of its measurement callouts)
  h += planRulers(app, k, pal, sel, false);

  // selection dimensions
  if (!opt.noDims) h += selectionDims(app, s, pal);
  h += planRulers(app, k, pal, sel, true);

  // corner badges
  for (const [kk, c] of Object.entries({ A: [0, 0], B: [L, 0], C: [L, D], D: [0, D] })) {
    const dx = kk === 'A' || kk === 'D' ? -1 : 1, dy = kk === 'A' || kk === 'B' ? -1 : 1;
    const x = c[0] + dx * 13 * k, y = c[1] + dy * 13 * k;
    h += `<g pointer-events="none"><circle cx="${x}" cy="${y}" r="${9.5 * k}" fill="${pal.ink}"/><text x="${x}" y="${y + 0.5 * k}" font-size="${12 * k}" text-anchor="middle" dominant-baseline="central" fill="${pal.surface}" font-family="Barlow Condensed, system-ui" font-weight="700">${kk}</text></g>`;
  }

  // stopped by something while dragging
  if (drag && drag.blocked) {
    const so = sc.objects.find((x) => x.item.id === drag.id);
    if (so) {
      const C = m.objCorners(Object.assign({}, so.item, { x: drag.x, y: drag.y })), bb = m.bbox(C);
      const nm = drag.blocked.kind === 'item' ? drag.blocked.name : drag.blocked.kind === 'trim' ? 'the ' + drag.blocked.name : 'the wall';
      const txt = 'Stopped by ' + nm, w = (txt.length * 6.4 + 14) * k;
      h += `<g pointer-events="none"><rect x="${(bb[0] + bb[2]) / 2 - w / 2}" y="${bb[1] - 30 * k}" width="${w}" height="${19 * k}" rx="${9.5 * k}" fill="${pal.warn}"/><text x="${(bb[0] + bb[2]) / 2}" y="${bb[1] - 20.5 * k}" font-size="${11.5 * k}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-family="Barlow, system-ui" font-weight="700">${esc(txt)}</text></g>`;
    }
  }
  // snap guides
  if (drag && drag.guides) {
    for (const gd of drag.guides) {
      if (gd.axis === 'x') h += `<line x1="${gd.v}" y1="-1000" x2="${gd.v}" y2="${D + 1000}" stroke="${pal.sel}" stroke-width="${1 * k}" stroke-dasharray="${4 * k} ${3 * k}" pointer-events="none"/>`;
      else h += `<line x1="-1000" y1="${gd.v}" x2="${L + 1000}" y2="${gd.v}" stroke="${pal.sel}" stroke-width="${1 * k}" stroke-dasharray="${4 * k} ${3 * k}" pointer-events="none"/>`;
    }
  }
  return h;
}

const PLAN_AD = { view: 'plan', ctx: () => null, toDisp: (q) => q };
// a closed outline with rounded corners (r in inches)
export function roundPath(C, r) {
  const n = C.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = C[(i + n - 1) % n], b = C[i], c = C[(i + 1) % n];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const rr = Math.min(r, la / 2, lc / 2);
    const p0 = [b[0] + ((a[0] - b[0]) / la) * rr, b[1] + ((a[1] - b[1]) / la) * rr], p1 = [b[0] + ((c[0] - b[0]) / lc) * rr, b[1] + ((c[1] - b[1]) / lc) * rr];
    d += `${i ? 'L' : 'M'}${p0[0]},${p0[1]} Q${b[0]},${b[1]} ${p1[0]},${p1[1]} `;
  }
  return d + 'Z';
}
function planRulers(app, k, pal, sel, selPass) {
  let h = '';
  const show = app.p.settings.showRulers !== false;
  for (const r of app.p.rulers || []) {
    if (r.view !== 'plan') continue;
    const isSel = sel === 'ru:' + r.id;
    if (isSel !== !!selPass) continue;
    if (!isSel && (!show || r.hidden)) continue;
    let pts = rulerPts(app.scene, r, app.dragTemp);
    const ed = app.rulerEdit && app.rulerEdit.id === r.id ? app.rulerEdit : null;
    if (ed && ed.res) { pts = pts.slice(); pts[ed.i] = ed.res.pt; }
    // every ruler shows which figures rest on unmeasured (plan) values
    const A = isSel && app.calc && app.calc.id === r.id ? app.calc : rulerBasis(app, r);
    h += rulerSvg(pts, k, pal, { id: r.id, sel: isSel, name: r.name, legState: A && A.legState, flags: isSel && A ? A.loose : null, pick: isSel && app.rulerPick && app.rulerPick.id === r.id ? app.rulerPick.i : null });
    if (ed && ed.res) h += dragRing(ed.res.pt, k, pal) + snapMarker(ed.res.pt, ed.res.lbl, k, pal);
  }
  if (selPass && (app.view === 'plan' || app.view === 'elec')) h += draftSvg(app, PLAN_AD, k, pal);
  return h;
}

// Tappable amber callouts on every measurement a selected calculation still needs.
function needPin(pt, ref, key, txt, s) {
  const k = 1 / s, w = (txt.length * 6.6 + 14) * k, hh = 20 * k;
  return `<g class="dimlab need" data-dim="${esc(ref)}|${esc(key)}"><rect x="${pt[0] - w / 2}" y="${pt[1] - hh / 2}" width="${w}" height="${hh}" rx="${10 * k}" stroke-width="${1 * k}"/><text x="${pt[0]}" y="${pt[1] + 0.5 * k}" font-size="${12.5 * k}">${esc(txt)}</text></g>`;
}
const SHORT = { sill: 'Sill', height: 'Height', h: 'Ceiling', z: 'Off floor', floorH: 'Grade to floor', wallH: 'Floor to eave', extWall: 'Wall thickness' };
function needOverlay(app, s, pal) {
  const A = app.calc;
  if (!A || !A.needs.length) return '';
  const p = app.p, sc = app.scene, M = sc.M, k = 1 / s;
  const ds = (ref, key) => dimState(app, ref, key);
  const byRef = new Map();
  for (const n of A.needs) { if (!byRef.has(n.ref)) byRef.set(n.ref, new Set()); byRef.get(n.ref).add(n.key); }
  const pinTxt = (it, key) => `${SHORT[key] || key} ≈ ${fmtDim(m.val(it.dims[key]))}`;
  let h = '';
  for (const [ref, keys] of byRef) {
    const it = m.getItem(p, ref);
    if (!it) continue;
    if (ref === 'house') {
      const L = M.L, D = M.D;
      const W = { back: [[0, 0], [1, 0], [0, -1], L], front: [[0, D], [1, 0], [0, 1], L], left: [[0, 0], [0, 1], [-1, 0], D], right: [[L, 0], [0, 1], [1, 0], D] };
      let i = 0;
      for (const key of keys) {
        if (W[key]) { const [o, u, n, len] = W[key]; h += dimChain(null, o, u, n, 34, [{ t0: 0, t1: len, label: fmtDim(m.val(it.dims[key])), ref, key, state: ds(ref, key) }], s, pal); }
        else h += needPin([L / 2 + (i++ - 1) * 150 * k, D + 64 * k], ref, key, pinTxt(it, key), s);
      }
    } else if (it.kind === 'opening' || it.kind === 'structure') {
      const so = (it.kind === 'opening' ? sc.openings : sc.structures).find((x) => x.ref === ref);
      if (!so) continue;
      const origin = m.wallPoint(M, it.wall, 0), u = m.wallDir(it.wall), out = m.OUT[it.wall];
      if (keys.has('fromA') || keys.has('width') || keys.has('fromB')) {
        h += dimChain(null, origin, u, out, 30, [
          { t0: 0, t1: so.s, label: fmtDim(so.s), ref, key: 'fromA', state: ds(ref, 'fromA') },
          { t0: so.s, t1: so.e, label: fmtDim(so.w), ref, key: 'width', state: ds(ref, 'width') },
          { t0: so.e, t1: so.len, label: fmtDim(it.dims.fromB.val != null ? it.dims.fromB.val : so.len - so.e), ref, key: 'fromB', state: ds(ref, 'fromB') },
        ], s, pal);
      }
      let i = 0;
      for (const key of keys) if (!['fromA', 'width', 'fromB'].includes(key)) h += needPin(m.wallOutPoint(M, it.wall, (so.s + so.e) / 2, (64 + 24 * i++) * k), ref, key, `${it.id} ${pinTxt(it, key)}`, s);
    } else if (it.kind === 'room') {
      const g = sc.rooms.find((x) => x.ref === ref).g;
      for (const key of keys) {
        if (key === 'h') { h += needPin([g.lp[0], g.lp[1] + 34 * k], ref, key, pinTxt(it, key), s); continue; }
        const e = g.edges[+key.slice(1)];
        if (e) h += dimChain(null, e.a, e.u, e.n, 16, [{ t0: 0, t1: e.len, label: fmtDim(e.len), ref, key, state: ds(ref, key) }], s, pal);
      }
    } else if (it.kind === 'feature') {
      const f = sc.features.find((x) => x.ref === ref);
      if (!f) continue;
      const e = f.edge;
      if (keys.has('fromStart') || keys.has('width') || keys.has('fromEnd')) {
        h += dimChain(null, e.a, e.u, e.n, 30, [
          { t0: 0, t1: f.s, label: fmtDim(f.s), ref, key: 'fromStart', state: ds(ref, 'fromStart') },
          { t0: f.s, t1: f.e, label: fmtDim(f.w), ref, key: 'width', state: ds(ref, 'width') },
          { t0: f.e, t1: e.len, label: fmtDim(it.dims.fromEnd.val != null ? it.dims.fromEnd.val : e.len - f.e), ref, key: 'fromEnd', state: ds(ref, 'fromEnd') },
        ], s, pal);
      }
      if (keys.has('height')) { const c = [(f.a[0] + f.b[0]) / 2 + e.n[0] * 40 * k, (f.a[1] + f.b[1]) / 2 + e.n[1] * 40 * k]; h += needPin(c, ref, 'height', `${it.name} ${pinTxt(it, 'height')}`, s); }
    } else if (it.kind === 'object') {
      if (keys.has('w') || keys.has('d') || keys.has('offL') || keys.has('offB')) h += objectDims(app, it, s, pal, keys);
      let i = 0;
      for (const key of keys) if (key === 'h' || key === 'z') h += needPin([it.x, it.y + (i++) * 24 * k], ref, key, `${it.name} ${pinTxt(it, key)}`, s);
    }
  }
  return h;
}

function selectionDims(app, s, pal) {
  const p = app.p, sc = app.scene, M = sc.M;
  const sel = app.sel;
  let h = '';
  const ds = (ref, key) => dimState(app, ref, key);
  const v = (it, key) => m.val(it.dims[key]);
  const showHouse = (!sel || sel === 'house') && app.view !== 'elec';
  if (app.view === 'elec' && sel && !sel.startsWith('ru:')) return h;
  if (showHouse && !app.room) {
    const L = M.L, D = M.D;
    h += dimChain(null, [0, 0], [1, 0], [0, -1], 34, [{ t0: 0, t1: L, label: fmtDim(v(p.house, 'back')), ref: 'house', key: 'back', state: ds('house', 'back') }], s, pal);
    h += dimChain(null, [0, D], [1, 0], [0, 1], 34, [{ t0: 0, t1: L, label: fmtDim(v(p.house, 'front')), ref: 'house', key: 'front', state: ds('house', 'front') }], s, pal);
    h += dimChain(null, [0, 0], [0, 1], [-1, 0], 34, [{ t0: 0, t1: D, label: fmtDim(v(p.house, 'left')), ref: 'house', key: 'left', state: ds('house', 'left') }], s, pal);
    h += dimChain(null, [L, 0], [0, 1], [1, 0], 34, [{ t0: 0, t1: D, label: fmtDim(v(p.house, 'right')), ref: 'house', key: 'right', state: ds('house', 'right') }], s, pal);
    if (sel === 'house') {
      const k = 1 / s;
      const CS = { A: [[0, 0], [1, 0], [0, 1]], B: [[L, 0], [-1, 0], [0, 1]], C: [[L, D], [-1, 0], [0, -1]], D: [[0, D], [1, 0], [0, -1]] };
      for (const [c, [o, u1, u2]] of Object.entries(CS)) {
        const p8 = [o[0] + u1[0] * 96, o[1] + u1[1] * 96], p6 = [o[0] + u2[0] * 72, o[1] + u2[1] * 72];
        h += `<path d="M${p8[0]} ${p8[1]}L${o[0]} ${o[1]}L${p6[0]} ${p6[1]}Z" fill="${pal.sel}" fill-opacity="0.08" stroke="${pal.sel}" stroke-width="${1.4 * k}" stroke-dasharray="${5 * k} ${3 * k}" pointer-events="none"/>`;
        for (const q of [p8, p6]) h += `<circle cx="${q[0]}" cy="${q[1]}" r="${3 * k}" fill="${pal.sel}" pointer-events="none"/>`;
        const len = 120, ux = (p6[0] - p8[0]) / len, uy = (p6[1] - p8[1]) / len;
        h += dimChain(null, p8, [ux, uy], [0, 0], 0, [{ t0: 0, t1: len, label: `${c} ` + fmtDim(v(p.house, 'sq' + c)), ref: 'house', key: 'sq' + c, state: ds('house', 'sq' + c) }], s, pal);
      }
      const len = Math.hypot(L, D);
      if (m.isMeasured(p.house.dims.diagAC)) h += dimChain(null, [0, 0], [L / len, D / len], [0, 0], 0, [{ t0: len * 0.3, t1: len * 0.7, label: fmtDim(v(p.house, 'diagAC')), ref: 'house', key: 'diagAC', state: ds('house', 'diagAC') }], s, pal);
      if (m.isMeasured(p.house.dims.diagBD)) h += dimChain(null, [L, 0], [-L / len, D / len], [0, 0], 0, [{ t0: len * 0.3, t1: len * 0.7, label: fmtDim(v(p.house, 'diagBD')), ref: 'house', key: 'diagBD', state: ds('house', 'diagBD') }], s, pal);
    }
  }
  if (!sel) {
    if (app.room) h += roomDims(app, 'rm:' + app.room, s, pal);
    return h;
  }
  const it = m.getItem(p, sel);
  if (!it) return h;
  if (it.kind === 'opening' || it.kind === 'structure') {
    const so = (it.kind === 'opening' ? sc.openings : sc.structures).find((x) => x.ref === sel);
    const W = m.WALLS[it.wall];
    const origin = m.wallPoint(M, it.wall, 0), u = m.wallDir(it.wall), out = m.OUT[it.wall];
    const extra = it.kind === 'structure' ? (so.o + so.d) * s : 0;
    h += dimChain(null, origin, u, out, 30 + extra, [
      { t0: 0, t1: so.s, label: fmtDim(so.s), ref: sel, key: 'fromA', state: ds(sel, 'fromA') },
      { t0: so.s, t1: so.e, label: fmtDim(so.w), ref: sel, key: 'width', state: ds(sel, 'width') },
      { t0: so.e, t1: so.len, label: fmtDim(it.dims.fromB.val != null ? it.dims.fromB.val : so.len - so.e), ref: sel, key: 'fromB', state: ds(sel, 'fromB') },
    ], s, pal);
    h += dimChain(null, origin, u, out, 80 + extra, [{ t0: 0, t1: so.len, label: `${W.a}–${W.b} ${fmtDim(so.len)}`, ref: 'house', key: it.wall, state: ds('house', it.wall) }], s, pal);
    if (it.kind === 'structure') {
      const base = m.wallOutPoint(M, it.wall, so.e, 0);
      h += dimChain(null, base, out, [u[0], u[1]], 26, [{ t0: so.o, t1: so.o + so.d, label: fmtDim(so.d), ref: sel, key: 'depth', state: ds(sel, 'depth') }], s, pal);
    }
  } else if (it.kind === 'room') {
    h += roomDims(app, sel, s, pal);
  } else if (it.kind === 'feature') {
    if (app.room) h += roomDims(app, 'rm:' + app.room, s, pal, true);
    const f = sc.features.find((x) => x.ref === sel);
    const e = f.edge;
    h += dimChain(null, e.a, e.u, e.n, 30, [
      { t0: 0, t1: f.s, label: fmtDim(f.s), ref: sel, key: 'fromStart', state: ds(sel, 'fromStart') },
      { t0: f.s, t1: f.e, label: fmtDim(f.w), ref: sel, key: 'width', state: ds(sel, 'width') },
      { t0: f.e, t1: e.len, label: fmtDim(it.dims.fromEnd.val != null ? it.dims.fromEnd.val : e.len - f.e), ref: sel, key: 'fromEnd', state: ds(sel, 'fromEnd') },
    ], s, pal);
  } else if (it.kind === 'object') {
    h += objectDims(app, it, s, pal);
  } else if (it.kind === 'ruler') {
    h += needOverlay(app, s, pal);
  }
  return h;
}

function roomDims(app, ref, s, pal, faint) {
  const p = app.p;
  const r = m.getItem(p, ref);
  if (!r) return '';
  const g = app.scene.rooms.find((x) => x.ref === ref).g;
  let h = '';
  // the key measurements across the room, where to put the tape
  for (const sp of r.spans || []) {
    const ln = m.spanLine(p, r, sp.key);
    if (!ln) continue;
    const dx = ln[1][0] - ln[0][0], dy = ln[1][1] - ln[0][1], len = Math.hypot(dx, dy);
    if (len * s < 24) continue;
    const u = [dx / len, dy / len];
    h += dimChain(null, ln[0], u, [-u[1], u[0]], 0, [{ t0: 0, t1: len, label: fmtDim(m.val(r.dims[sp.key])), ref, key: sp.key, state: dimState(app, ref, sp.key) }], s, pal);
  }
  g.edges.forEach((e) => {
    if (e.type === 'open' || e.len * s < 18) return;
    const key = 'e' + e.i;
    h += dimChain(null, e.a, e.u, e.n, 16, [{ t0: 0, t1: e.len, label: fmtDim(e.len), ref, key, state: dimState(app, ref, key) }], s, pal);
  });
  if (!faint) {
    g.pts.forEach((pt, i) => {
      const e = g.edges[i], prev = g.edges[(i - 1 + g.edges.length) % g.edges.length];
      const dx = (e.n[0] + prev.n[0]), dy = (e.n[1] + prev.n[1]);
      const L = Math.hypot(dx, dy) || 1;
      const c = [pt[0] + (dx / L) * 9 / s, pt[1] + (dy / L) * 9 / s];
      h += `<g pointer-events="none"><circle cx="${c[0]}" cy="${c[1]}" r="${7 / s}" fill="${pal.ink}"/><text x="${c[0]}" y="${c[1] + 0.4 / s}" font-size="${9.5 / s}" text-anchor="middle" dominant-baseline="central" fill="${pal.surface}" font-family="Barlow Condensed, system-ui" font-weight="700">${i + 1}</text></g>`;
    });
    const hc = [g.lp[0], g.lp[1] + 34 / s];
    const st = dimState(app, ref, 'h');
    const txt = (st === 'plan' ? '≈ ' : '') + 'Ceiling ' + fmtDim(m.val(r.dims.h));
    const w = (txt.length * 6.4 + 12) / s;
    h += `<g class="dimlab ${st}" data-dim="${ref}|h"><rect x="${hc[0] - w / 2}" y="${hc[1] - 9 / s}" width="${w}" height="${18 / s}" rx="${4 / s}" stroke-width="${1 / s}"/><text x="${hc[0]}" y="${hc[1] + 0.5 / s}" font-size="${12 / s}">${esc(txt)}</text></g>`;
  }
  return h;
}

// only: a Set of keys to draw (the needs overlay); all when omitted
function objectDims(app, o, s, pal, only) {
  const want = (key) => !only || only.has(key);
  const p = app.p, ref = 'ob:' + o.id;
  const drag = app.dragTemp && app.dragTemp.id === o.id ? app.dragTemp : null;
  const oo = drag ? Object.assign({}, o, { x: drag.x, y: drag.y }) : o;
  const c = m.objCorners(oo);
  const st = (key) => (o.track ? dimState(app, ref, key) : app.kp && app.kp.ref === ref && app.kp.key === key ? 'active' : 'free');
  let h = '';
  const e01 = [c[1][0] - c[0][0], c[1][1] - c[0][1]], L01 = Math.hypot(...e01);
  const e12 = [c[2][0] - c[1][0], c[2][1] - c[1][1]], L12 = Math.hypot(...e12);
  const u1 = [e01[0] / L01, e01[1] / L01], u2 = [e12[0] / L12, e12[1] / L12];
  if (want('w')) h += dimChain(null, c[0], u1, [-u2[0], -u2[1]], 18, [{ t0: 0, t1: L01, label: fmtDim(o.w), ref, key: 'w', state: st('w') }], s, pal);
  if (want('d')) h += dimChain(null, c[1], u2, u1, 18, [{ t0: 0, t1: L12, label: fmtDim(o.d), ref, key: 'd', state: st('d') }], s, pal);
  // what is around it: gaps to the nearest walls and items, live while it moves
  if (!only && (!o.track || drag)) return h + gapsSvg(app, oo, s, pal);
  const room = o.room ? app.scene.rooms.find((r) => r.item.id === o.room) : null;
  if (room) {
    const rb = room.g.bbox, bb = m.objBox(oo);
    const cy = (bb[1] + bb[3]) / 2, cx = (bb[0] + bb[2]) / 2;
    const seg = (a, b, key, label) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) return '';
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      return dimChain(null, a, u, [0, 0], 0, [{ t0: 0, t1: len, label, ref, key, state: st(key) }], s, pal);
    };
    if (want('offL')) h += seg([rb[0], cy], [bb[0], cy], 'offL', fmtDim(bb[0] - rb[0]));
    if (want('offB')) h += seg([cx, rb[1]], [cx, bb[1]], 'offB', fmtDim(bb[1] - rb[1]));
    if (!o.track && !only) {
      h += seg([bb[2], cy], [rb[2], cy], 'offR', fmtDim(rb[2] - bb[2]));
      h += seg([cx, bb[3]], [cx, rb[3]], 'offF', fmtDim(rb[3] - bb[3]));
    }
  }
  return h;
}

// Gap lines from each side of an item to the nearest wall or item. Tap a figure to type the gap.
export function gapsSvg(app, o, s, pal) {
  const k = 1 / s, ref = 'ob:' + o.id;
  let h = '';
  for (const c of m.clearances(app.p, app.scene, o)) {
    if (c.gap < 0.125) continue; // touching
    const wall = c.target.kind === 'wall';
    const active = app.kp && app.kp.ref === ref && app.kp.key === 'gap:' + c.dir;
    const col = active ? pal.sel : wall ? pal.ink : pal.win;
    const a = c.from, b = c.to, t = [-c.n[1], c.n[0]], tk = 5 * k;
    h += `<g pointer-events="none" stroke="${col}">`;
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${1.3 * k}" ${wall ? '' : `stroke-dasharray="${4 * k} ${3 * k}"`}/>`;
    for (const q of [a, b]) h += `<line x1="${q[0] - t[0] * tk}" y1="${q[1] - t[1] * tk}" x2="${q[0] + t[0] * tk}" y2="${q[1] + t[1] * tk}" stroke-width="${1.5 * k}"/>`;
    h += '</g>';
    const nm = wall ? '' : ' · ' + (c.target.name.length > 14 ? c.target.name.slice(0, 13) + '…' : c.target.name);
    const txt = fmtDim(c.gap) + nm;
    const w = (txt.length * 6.3 + 12) * k, hh = 18 * k;
    let mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // too short for its figure: put it just past the far end
    if (c.gap < (Math.abs(c.n[0]) > 0.5 ? w : hh) + 6 * k) mid = [b[0] + c.n[0] * ((Math.abs(c.n[0]) > 0.5 ? w : hh) / 2 + 4 * k), b[1] + c.n[1] * ((Math.abs(c.n[0]) > 0.5 ? w : hh) / 2 + 4 * k)];
    h += `<g class="gaplab ${wall ? 'w' : 'i'}${active ? ' active' : ''}" data-dim="${ref}|gap:${c.dir}"><rect x="${mid[0] - w / 2}" y="${mid[1] - hh / 2}" width="${w}" height="${hh}" rx="${hh / 2}" stroke-width="${1.2 * k}"/><text x="${mid[0]}" y="${mid[1] + 0.5 * k}" font-size="${12 * k}">${esc(txt)}</text></g>`;
  }
  return h;
}

export class PlanView {
  constructor(svg, app) {
    this.svg = svg; this.app = app;
    this.pz = new PanZoom(svg, {
      insets: () => app.insets(),
      onView: () => this.render(),
      onTap: (e, t, w) => this.tap(t, w),
      onDoubleTap: (e, t, w) => this.dbl(t, w, e),
      dragStart: (e, t, w) => this.dragStart(t, w, e),
      hold: (e, t, w) => { if (!toolHold(app, this.ad(), t, w)) return false; this.render(); app.renderCtx(); return true; },
      drag: (w) => this.drag(w),
      dragEnd: (w, cancel) => this.dragEnd(cancel),
      minS: 0.08, maxS: 30,
    });
  }
  fitHouse() {
    const sc = this.app.scene;
    let bb = [-30, -30, sc.M.L + 30, sc.M.D + 30];
    for (const st of sc.structures) { const b = m.bbox(st.corners); bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; }
    this.pz.fit(bb, 62);
  }
  fitBox(bb, pad = 50) { this.pz.fit(bb, pad); }
  tap(t, w) {
    const app = this.app;
    if (w && toolTap(app, this.ad(), t, w)) return;
    const dl = t.closest && t.closest('[data-dim]');
    if (dl) { const [ref, key] = dl.getAttribute('data-dim').split('|'); app.openDim(ref, key); return; }
    const it = t.closest && t.closest('[data-ref]');
    if (it) {
      const ref = it.getAttribute('data-ref');
      if (app.room && ref.startsWith('rm:') && ref !== 'rm:' + app.room) { app.focusRoom(ref.slice(3)); return; }
      app.select(ref === app.sel && ref.startsWith('rm:') ? ref : ref);
      return;
    }
    app.select(null);
  }
  dbl(t, w, e) {
    // with a ruler tool on, a second quick tap is another point, not a zoom
    if (this.app.tool || this.app.rulerPick) { this.tap(t, w); return; }
    const it = t.closest && t.closest('[data-ref]');
    const ref = it && it.getAttribute('data-ref');
    if (ref && ref.startsWith('rm:')) { this.app.focusRoom(ref.slice(3)); return; }
    this.pz.zoomAt(2, e.clientX, e.clientY);
  }
  ad() {
    const app = this.app, tol = 14 / this.pz.s;
    return { view: 'plan', ctx: () => null, toPt: (w) => w, toDisp: (q) => q, s: this.pz.s, snap: (pt, from) => snapPlan(app, pt, tol, from) };
  }
  dragStart(t, w, e) {
    const app = this.app;
    if (toolDown(app, this.ad(), t, w, e)) return true;
    const it = t.closest && t.closest('[data-ref]');
    if (!it) return false;
    const ref = it.getAttribute('data-ref');
    if (ref !== app.sel || !ref.startsWith('ob:')) return false;
    const o = m.getItem(app.p, ref);
    if (!o || o.locked) { app.toast('This item is locked'); return false; }
    if (o.pinned) { app.pinnedToast(ref); return false; }
    if (o.track && (m.isMeasured(o.dims.offL) || m.isMeasured(o.dims.offB))) { app.toast('Its position is measured. Clear the position measurements to move it.'); return false; }
    this.dragO = { o, dx: o.x - w[0], dy: o.y - w[1] };
    return true;
  }
  drag(w) {
    const app0 = this.app;
    if (app0.rulerEdit || app0.mstart) { if (toolMove(app0, this.ad(), w)) this.render(); return; }
    if (!this.dragO) return;
    const app = this.app, { o, dx, dy } = this.dragO;
    if (o.dev) {
      // devices ride along the nearest wall (or the outside of the house), facing out from it
      const r = snapDevice(app.scene, o, w[0] + dx, w[1] + dy) || { x: w[0] + dx, y: w[1] + dy, rot: o.rot };
      app.dragTemp = { id: o.id, x: r.x, y: r.y, rot: r.rot, guides: [] };
      this.render();
      return;
    }
    const snap = app.p.settings.snap !== false;
    const r = snap ? m.snapObject(app.p, app.scene, o, w[0] + dx, w[1] + dy, { grid: app.p.settings.grid || 0, tol: 10 / this.pz.s }) : { x: w[0] + dx, y: w[1] + dy, guides: [] };
    app.dragTo(o, r.x, r.y, r.guides);
    this.render();
  }
  dragEnd(cancel) {
    const app = this.app;
    if (app.rulerEdit || app.mstart) { toolUp(app, this.ad(), cancel); return; }
    const d = app.dragTemp;
    this.dragO = null;
    app.dragTemp = null;
    if (!d || cancel) { this.render(); return; }
    app.moveObject(d.id, d.x, d.y, d.rot);
  }
  render() {
    const app = this.app;
    if (!app.scene) return;
    const pal = palette(false);
    this.svg.style.background = pal.canvas;
    let h = drawPlan(app, this.pz.s, pal);
    h += gridSvg(app, this.pz.viewBox(), this.pz.s, pal);
    // while a measurement is being typed, show exactly where it is taken
    if (app.kp) { const g = measureGuide(app, app.kp.ref, app.kp.key); if (g && g.view === 'plan') h += guideSvg(g, 1 / this.pz.s, pal); }
    this.svg.innerHTML = h;
    if (!this.svg.getAttribute('viewBox')) this.pz.apply();
  }
}
