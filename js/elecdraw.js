// Electrical devices and vents on the plan: symbols colored by circuit in the Electric view,
// plain symbols on the Plan when the Electrical layer is on. Returns SVG in plan inches.
import * as m from './model.js';
import { DEV, isDevice, isSwitch, isLight, circuitColor, circuitById, runEstimate, deviceShown, relatedCircuits, panelOpts } from './elec.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LETTER = { gfi: 'G', usb: 'U', r240: '240', heattape: 'HT', switch: 'S', switch3: 'S3', exhaust: 'EF', whf: 'WHF', smoke: 'SD', smokeco: 'CO', jbox: 'J', hood: 'H', thermostat: 'T' };
export const LAYER_ELEC = '#B45309', LAYER_HVAC = '#4B6270';

// The circuit the Electric view is tracing: a selected circuit, or the circuit of a selected device.
export function focusCircuit(app) {
  const sel = app.sel;
  if (!sel) return null;
  if (sel.startsWith('ci:')) return sel.slice(3);
  const it = m.getItem(app.p, sel);
  return it && isDevice(it) && it.circuit ? String(it.circuit) : null;
}
// facing direction of a device (its local +y)
const face = (o) => { const r = ((o.rot || 0) * Math.PI) / 180; return [-Math.sin(r), Math.cos(r)]; };
// where the symbol is drawn: wall devices stand a little off the wall so the wall line stays clear
function anchorOf(o, R, at) {
  const t = DEV[o.dev] || {};
  const mount = o.mount || t.mount;
  const x = at ? at.x : o.x, y = at ? at.y : o.y;
  if (mount === 'wall' || mount === 'ext' || mount === 'cabinet') { const n = at && at.rot != null ? face({ rot: at.rot }) : face(o); return [x + n[0] * R * 0.95, y + n[1] * R * 0.95]; }
  return [x, y];
}

function glyph(o, c, R, k, col, fill, pal, isSel) {
  const [x, y] = c, sw = (isSel ? 2.4 : 1.3) * k, st = isSel ? pal.sel : col;
  const d = o.dev;
  const txt = (t, sz = 1) => `<text x="${x}" y="${y + 0.35 * k}" font-size="${(t.length > 2 ? 0.72 : t.length > 1 ? 0.92 : 1.15) * R * sz}" text-anchor="middle" dominant-baseline="central" fill="${st}" font-family="Barlow Condensed, system-ui" font-weight="700">${t}</text>`;
  const circle = (r = R) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${st}" stroke-width="${sw}"/>`;
  const sq = (w = R * 2, h = R * 2) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) * 0.18}" fill="${fill}" stroke="${st}" stroke-width="${sw}"/>`;
  if (d === 'recept') {
    // duplex: a circle with two bars across it, turned to the wall
    const n = face(o), t = [-n[1], n[0]], a = R * 0.45, L = R * 1.45;
    let h = circle();
    for (const s of [-1, 1]) h += `<line x1="${x + t[0] * a * s - n[0] * L}" y1="${y + t[1] * a * s - n[1] * L}" x2="${x + t[0] * a * s + n[0] * L * 0.2}" y2="${y + t[1] * a * s + n[1] * L * 0.2}" stroke="${st}" stroke-width="${sw}"/>`;
    return h;
  }
  if (d === 'light' || d === 'extlight') {
    // a lamp: circle with four rays
    let h = circle(R * 0.78);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, c1 = Math.cos(a), s1 = Math.sin(a); h += `<line x1="${x + c1 * R * 0.5}" y1="${y + s1 * R * 0.5}" x2="${x + c1 * R * 1.25}" y2="${y + s1 * R * 1.25}" stroke="${st}" stroke-width="${sw}"/>`; }
    return h;
  }
  if (d === 'fanlight') {
    let h = `<circle cx="${x}" cy="${y}" r="${Math.max(R * 1.6, o.w / 2)}" fill="none" stroke="${st}" stroke-width="${0.9 * k}" stroke-dasharray="${3 * k} ${3 * k}" opacity="0.7"/>` + circle(R * 0.8);
    for (let i = 0; i < 3; i++) { const a = (i * 2 * Math.PI) / 3 - Math.PI / 2; h += `<line x1="${x + Math.cos(a) * R * 0.8}" y1="${y + Math.sin(a) * R * 0.8}" x2="${x + Math.cos(a) * R * 1.9}" y2="${y + Math.sin(a) * R * 1.9}" stroke="${st}" stroke-width="${sw * 1.5}" stroke-linecap="round"/>`; }
    return h;
  }
  if (d === 'vanity') {
    const n = face(o), t = [-n[1], n[0]], w = Math.max(o.w / 2, R * 1.4), hh = R * 0.55;
    const P = (u, v) => `${x + t[0] * u + n[0] * v},${y + t[1] * u + n[1] * v}`;
    let h = `<polygon points="${P(-w, -hh)} ${P(w, -hh)} ${P(w, hh)} ${P(-w, hh)}" fill="${fill}" stroke="${st}" stroke-width="${sw}"/>`;
    for (const u of [-w * 0.55, 0, w * 0.55]) h += `<circle cx="${x + t[0] * u}" cy="${y + t[1] * u}" r="${hh * 0.45}" fill="${st}"/>`;
    return h;
  }
  if (d === 'panel') {
    const n = face(o), t = [-n[1], n[0]], w = Math.max(o.w / 2, R * 1.3), hh = R * 0.7;
    const P = (u, v) => `${x + t[0] * u + n[0] * v},${y + t[1] * u + n[1] * v}`;
    return `<polygon points="${P(-w, -hh)} ${P(w, -hh)} ${P(w, hh)} ${P(-w, hh)}" fill="${st}" stroke="${st}" stroke-width="${sw}"/><line x1="${x + t[0] * -w + n[0] * -hh}" y1="${y + t[1] * -w + n[1] * -hh}" x2="${x + t[0] * w + n[0] * hh}" y2="${y + t[1] * w + n[1] * hh}" stroke="${fill}" stroke-width="${sw}"/>`;
  }
  if (d === 'register' || d === 'return') {
    const r = ((o.rot || 0) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
    const w = Math.max(o.w, R * 2.2) / 2, hh = Math.max(d === 'return' ? 3 : o.d, R * 0.9) / 2;
    const P = (u, v) => `${x + u * cs - v * sn},${y + u * sn + v * cs}`;
    let h = `<polygon points="${P(-w, -hh)} ${P(w, -hh)} ${P(w, hh)} ${P(-w, hh)}" fill="${fill}" stroke="${st}" stroke-width="${sw}"/>`;
    const nl = 4;
    for (let i = 1; i < nl; i++) { const u = -w + (2 * w * i) / nl; h += d === 'return' ? `<polyline points="${P(u - w / nl / 2, hh * 0.6)} ${P(u, -hh * 0.5)} ${P(u + w / nl / 2, hh * 0.6)}" fill="none" stroke="${st}" stroke-width="${0.9 * k}"/>` : `<line x1="${x + u * cs + hh * 0.7 * sn}" y1="${y + u * sn - hh * 0.7 * cs}" x2="${x + u * cs - hh * 0.7 * sn}" y2="${y + u * sn + hh * 0.7 * cs}" stroke="${st}" stroke-width="${0.9 * k}"/>`; }
    return h;
  }
  if (d === 'exhaust' || d === 'whf' || d === 'jbox' || d === 'hood') return sq() + txt(LETTER[d]);
  if (isSwitch(d)) {
    const g = o.gang > 1 ? `<text x="${x + R * 1.05}" y="${y - R * 0.85}" font-size="${R * 0.8}" text-anchor="middle" dominant-baseline="central" fill="${st}" font-family="Barlow, system-ui" font-weight="700">${o.gang}</text>` : '';
    return circle() + txt(LETTER[d]) + g;
  }
  return circle() + txt(LETTER[d] || '?');
}

// opts.elec: the Electric view (circuit colors, links, labels); otherwise the plain layer.
export function devicesSvg(app, k, pal, opts = {}) {
  const p = app.p, sc = app.scene, elec = !!opts.elec, sel = app.sel;
  // what the selection is tied to: its circuits light up (and their wiring), the rest fade
  const selIt = sel && m.getItem(p, sel);
  const po = panelOpts(p);
  const hot = elec || (selIt && isDevice(selIt)) ? relatedCircuits(p, sel, po) : new Map();
  const room = app.room;
  const R = elec ? Math.max(2.6, 6.2 * k) : Math.max(2.2, 4.6 * k);
  const drag = app.dragTemp;
  const devs = sc.objects.filter((so) => deviceShown(p, so.item, { elec, sel }));
  const pos = new Map();
  for (const so of devs) { const o = so.item; pos.set(o.id, anchorOf(o, R, drag && drag.id === o.id ? drag : null)); }
  const colOf = (o) => (DEV[o.dev].cat === 'hvac' ? LAYER_HVAC : elec ? (o.circuit ? circuitColor(o.circuit) : pal.muted) : LAYER_ELEC);
  const dimOf = (o) => (hot.size && !hot.has(String(o.circuit || '')) && !(sel === 'ob:' + o.id)) ? 0.22 : room && o.room !== room && o.room ? 0.45 : 1;
  let h = '';
  // the circuits being traced: an estimated cable route from the panel, device to device
  for (const cid of po.wiring ? hot.keys() : []) {
    const c = circuitById(p, cid);
    const R0 = c && runEstimate(p, c);
    if (R0) {
      const col = circuitColor(cid);
      let d = `M${R0.panel.x} ${R0.panel.y}`, cur = [R0.panel.x, R0.panel.y];
      for (const o of R0.order) { const q = pos.get(o.id) || [o.x, o.y]; d += ` L${q[0]} ${cur[1]} L${q[0]} ${q[1]}`; cur = q; }
      h += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${2.6 * k}" stroke-dasharray="${7 * k} ${4 * k}" stroke-linejoin="round" opacity="0.75" pointer-events="none"/>`;
    }
  }
  // switch legs: dashed arcs from each switch to what it runs
  if (elec && app.ui.elecLinks !== false) {
    for (const so of devs) {
      const s = so.item;
      if (!isSwitch(s.dev) || !(s.controls || []).length) continue;
      const a = pos.get(s.id), on = sel === 'ob:' + s.id || hot.has(String(s.circuit));
      if (!a) continue;
      const op = hot.size && !on ? 0.12 : on ? 0.95 : 0.45;
      for (const id of s.controls) {
        const b = pos.get(id);
        if (!b) continue;
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
        const c = [mx - dy * 0.18, my + dx * 0.18];
        h += `<path d="M${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}" fill="none" stroke="${s.circuit ? circuitColor(s.circuit) : pal.muted}" stroke-width="${(on ? 1.6 : 1.1) * k}" stroke-dasharray="${5 * k} ${4 * k}" opacity="${op}" pointer-events="none"/>`;
      }
    }
  }
  // symbols: vents first, then lights, then wall devices on top
  const order = (o) => (DEV[o.dev].cat === 'hvac' ? 0 : isLight(o.dev) || o.dev === 'fanlight' ? 1 : 2);
  const sorted = devs.slice().sort((a, b) => order(a.item) - order(b.item));
  let tags = '';
  for (const so of sorted) {
    const o = so.item, c = pos.get(o.id), isSel = sel === so.ref;
    const col = colOf(o);
    const fill = o.dev === 'panel' ? pal.surface : pal.surface;
    h += `<g data-ref="${so.ref}" opacity="${dimOf(o)}"><circle cx="${c[0]}" cy="${c[1]}" r="${Math.max(R * 1.35, 11 * k)}" fill="transparent"/>${glyph(o, c, R, k, col, fill, pal, isSel)}</g>`;
    // circuit numbers once zoomed in
    if (elec && o.circuit && 1 / k > 0.9 && dimOf(o) > 0.5) {
      const n = (o.mount || DEV[o.dev].mount) === 'wall' || (o.mount || DEV[o.dev].mount) === 'ext' ? face(o) : [0, 1];
      const t = [-n[1], n[0]];
      const tx = c[0] + t[0] * R * 1.9 + n[0] * R * 0.2, ty = c[1] + t[1] * R * 1.9 + n[1] * R * 0.2;
      tags += `<text x="${tx}" y="${ty}" font-size="${10 * k}" text-anchor="middle" dominant-baseline="central" fill="${circuitColor(o.circuit)}" font-family="Barlow Condensed, system-ui" font-weight="700" paint-order="stroke" stroke="${pal.surface}" stroke-width="${2.4 * k}" pointer-events="none">${esc(o.circuit)}</text>`;
    }
    if (isSel) tags += `<text x="${c[0]}" y="${c[1] - R * 2.2}" font-size="${11.5 * k}" text-anchor="middle" fill="${pal.ink}" font-family="Barlow, system-ui" font-weight="600" paint-order="stroke" stroke="${pal.surface}" stroke-width="${2.5 * k}" pointer-events="none">${esc(o.name)}</text>`;
  }
  return h + tags;
}

// A device seen on a wall (elevations): its cover plate, with slots for receptacles and a toggle
// for switches. x0..x1 across, z0..z1 up (inches); SVG y is -z.
export function plateSvg(o, x0, x1, z0, z1, k, pal, isSel) {
  const hv = DEV[o.dev].cat === 'hvac';
  const col = hv ? LAYER_HVAC : LAYER_ELEC;
  const w = x1 - x0, hh = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const fill = o.dev === 'panel' ? '#9aa0a3' : hv ? '#c9d0d3' : pal.surface;
  let h = `<rect x="${x0}" y="${-z1}" width="${w}" height="${hh}" rx="${Math.min(0.5, w / 6)}" fill="${fill}" stroke="${isSel ? pal.sel : col}" stroke-width="${(isSel ? 2.4 : 1.1) * k}"/>`;
  const line = (ax, az, bx, bz, sw = 0.9) => `<line x1="${ax}" y1="${-az}" x2="${bx}" y2="${-bz}" stroke="${col}" stroke-width="${sw * k}" stroke-linecap="round"/>`;
  if (['recept', 'gfi', 'usb', 'heattape'].includes(o.dev)) {
    // duplex: two outlets with two slots each
    for (const dz of [hh * 0.22, -hh * 0.22]) h += line(cx - w * 0.14, cz + dz - hh * 0.05, cx - w * 0.14, cz + dz + hh * 0.05, 1.3) + line(cx + w * 0.14, cz + dz - hh * 0.05, cx + w * 0.14, cz + dz + hh * 0.05, 1.3);
    if (o.dev === 'gfi') h += `<rect x="${cx - w * 0.2}" y="${-(cz + hh * 0.04)}" width="${w * 0.4}" height="${hh * 0.08}" fill="${col}"/>`;
  } else if (o.dev === 'switch' || o.dev === 'switch3') {
    const g = o.gang || 1;
    for (let i = 0; i < g; i++) { const gx = x0 + (w * (i + 0.5)) / g; h += `<rect x="${gx - w / g * 0.12}" y="${-(cz + hh * 0.18)}" width="${w / g * 0.24}" height="${hh * 0.36}" rx="${w / g * 0.05}" fill="none" stroke="${col}" stroke-width="${0.9 * k}"/>`; }
  } else if (o.dev === 'register' || o.dev === 'return') {
    for (let i = 1; i < 5; i++) { const gx = x0 + (w * i) / 5; h += line(gx, z0 + hh * 0.15, gx, z1 - hh * 0.15, 0.7); }
  } else if (o.dev === 'vanity' || o.dev === 'extlight') {
    const n = o.dev === 'vanity' ? 3 : 1;
    for (let i = 0; i < n; i++) h += `<circle cx="${x0 + (w * (i + 0.5)) / n}" cy="${-cz}" r="${Math.min(hh * 0.32, w / n * 0.3)}" fill="#f6e7a8" stroke="${col}" stroke-width="${0.7 * k}"/>`;
  } else if (o.dev === 'panel') {
    h += line(x0 + w * 0.15, z1 - hh * 0.08, x1 - w * 0.15, z1 - hh * 0.08, 0.8) + `<rect x="${x1 - w * 0.2}" y="${-(cz + 1)}" width="${w * 0.08}" height="2" fill="${col}"/>`;
  }
  return h;
}
