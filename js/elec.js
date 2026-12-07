// Electrical: device types, circuits, and the calculations behind the Electrical view.
// Devices are ordinary items (p.objects) with cat 'electrical' or 'hvac', a device type (dev)
// and a circuit number; circuits live in p.circuits. Pure module (runs in Node).
//
// circuit: { id: '24', kind: 'circuit', name, amps, volts, poles, gfci, afci, slot, note, confirmed }
// device (an item): { ..., dev, circuit, mount: 'wall'|'ceiling'|'floor'|'ext'|'cabinet', va, gang, controls: [ids], verified }
// ('cabinet': on the side of a cabinet or island; it keeps its place and turn when dragged)
import { pointInPoly, val, trimSpec, holesOnEdge, objBox } from './model.js';

export const DEV = {
  // Receptacles carry no load of their own; va on one is what is planned to plug in there.
  recept: { name: 'Receptacle', cat: 'electrical', mount: 'wall', z: 16, w: 2.75, h: 4.5, d: 0.5, va: 0 },
  gfi: { name: 'GFCI receptacle', cat: 'electrical', mount: 'wall', z: 42, w: 2.75, h: 4.5, d: 0.5, va: 0 },
  usb: { name: 'USB receptacle', cat: 'electrical', mount: 'wall', z: 42, w: 2.75, h: 4.5, d: 0.5, va: 0 },
  r240: { name: '240 V receptacle', cat: 'electrical', mount: 'wall', z: 30, w: 4.5, h: 4.5, d: 1, va: 5000 },
  heattape: { name: 'Heat tape receptacle', cat: 'electrical', mount: 'ext', z: 12, w: 4.5, h: 4.5, d: 2, va: 0 },
  switch: { name: 'Switch', cat: 'electrical', mount: 'wall', z: 48, w: 2.75, h: 4.5, d: 0.5, va: 0 },
  switch3: { name: '3-way switch', cat: 'electrical', mount: 'wall', z: 48, w: 2.75, h: 4.5, d: 0.5, va: 0 },
  light: { name: 'Ceiling light', cat: 'electrical', mount: 'ceiling', w: 6, d: 6, h: 1, va: 12 },
  vanity: { name: 'Vanity light', cat: 'electrical', mount: 'wall', z: 78, w: 24, h: 5, d: 4, va: 40 },
  fanlight: { name: 'Ceiling fan and light', cat: 'electrical', mount: 'ceiling', w: 52, d: 52, h: 12, va: 75 },
  exhaust: { name: 'Exhaust fan', cat: 'electrical', mount: 'ceiling', w: 10, d: 10, h: 1, va: 40 },
  hood: { name: 'Range hood connection', cat: 'electrical', mount: 'wall', z: 66, w: 4, h: 4, d: 2, va: 150 },
  whf: { name: 'Whole-house fan', cat: 'electrical', mount: 'ceiling', w: 24, d: 24, h: 2, va: 300 },
  smoke: { name: 'Smoke alarm', cat: 'electrical', mount: 'ceiling', w: 5.5, d: 5.5, h: 1.5, va: 2 },
  smokeco: { name: 'Smoke and CO alarm', cat: 'electrical', mount: 'ceiling', w: 5.5, d: 5.5, h: 1.5, va: 2 },
  extlight: { name: 'Outdoor light', cat: 'electrical', mount: 'ext', z: 76, w: 6, h: 10, d: 4, va: 15 },
  jbox: { name: 'Appliance connection', cat: 'electrical', mount: 'wall', z: 12, w: 4, h: 4, d: 2, va: 1200 },
  thermostat: { name: 'Thermostat', cat: 'hvac', mount: 'wall', z: 52, w: 3.5, h: 5, d: 1, va: 0 },
  panel: { name: 'Main electrical panel', cat: 'electrical', mount: 'wall', z: 36, w: 14.5, h: 30, d: 4, va: 0 },
  register: { name: 'Floor register', cat: 'hvac', mount: 'floor', w: 10, d: 4, h: 0.5, va: 0 },
  return: { name: 'Return air grille', cat: 'hvac', mount: 'wall', z: 4, w: 14, h: 8, d: 0.75, va: 0 },
};
export const DEV_ORDER = ['recept', 'gfi', 'usb', 'r240', 'switch', 'switch3', 'light', 'fanlight', 'vanity', 'exhaust', 'hood', 'whf', 'smoke', 'smokeco', 'extlight', 'heattape', 'jbox', 'thermostat', 'panel', 'register', 'return'];
export const isDevice = (o) => !!o && o.kind === 'object' && !!o.dev && !!DEV[o.dev];
export const devName = (dev) => (DEV[dev] || { name: 'Device' }).name;
export const isLight = (dev) => ['light', 'fanlight', 'vanity', 'extlight', 'exhaust', 'whf'].includes(dev);
export const isSwitch = (dev) => dev === 'switch' || dev === 'switch3';
export const isOutlet = (dev) => ['recept', 'gfi', 'usb', 'r240', 'heattape'].includes(dev);
export const usesPower = (o) => isDevice(o) && !['register', 'return', 'panel'].includes(o.dev);
// Lights, fans and anything on the ceiling: the "Lights" chip hides these and leaves receptacles,
// switches and vents in view.
export const isOverhead = (o) => isLight(o.dev) || (o.mount || (DEV[o.dev] || {}).mount) === 'ceiling';
// Whether a device is drawn: the Electrical layer (or the Electric view), less lights when they are
// turned off. A selected device always shows.
export function deviceShown(p, o, { elec = false, sel = null } = {}) {
  if (!isDevice(o)) return false;
  if (sel && sel === 'ob:' + o.id) return true;
  if (!elec && !p.settings.showDevices) return false;
  return !(p.settings.showLights === false && isOverhead(o));
}

// Wall receptacles all sit at one height in this house: the bottom of the cover plate, in inches
// above the floor. Until the owner sets it, it sits the plate's top an inch under the casing of the
// usual (low) window sill.
export function outletHeight(p) {
  const s = p.settings && p.settings.outletZ;
  if (typeof s === 'number' && s >= 0) return s;
  const T = trimSpec(p);
  const sills = (p.openings || []).filter((o) => o.type === 'window').map((o) => val(o.dims.sill)).filter((v) => v != null && v < 30);
  if (!sills.length) return 12;
  const count = new Map();
  for (const v of sills) count.set(v, (count.get(v) || 0) + 1);
  const sill = [...count].sort((a, b) => b[1] - a[1])[0][0];
  return Math.max(0, Math.round((sill - T.cw - 1 - DEV.recept.h) * 4) / 4);
}
// The receptacles that follow that height: ordinary wall receptacles below counter height.
export const isStandardOutlet = (o) => isDevice(o) && ['recept', 'gfi', 'usb'].includes(o.dev) && (o.mount || DEV[o.dev].mount) === 'wall' && (o.z || 0) < 24;

// Slide a wall or outdoor device along its wall so it clears doors (any height) and windows (where
// the heights overlap), casing included. sc: the derived scene. Returns { x, y, moved, past } where
// past names the opening it was moved off. Pure; used when reading the drawing.
export function clearOpenings(p, sc, o) {
  const mount = o.mount || (DEV[o.dev] || {}).mount;
  const T = trimSpec(p);
  const M = sc.M, half = (o.w || 0) / 2, z0 = o.z || 0, z1 = z0 + (o.h || 0);
  let line = null, holes = [];
  if (mount === 'ext') {
    const walls = [['back', [0, 0], [1, 0], M.L], ['right', [M.L, 0], [0, 1], M.D], ['front', [0, M.D], [1, 0], M.L], ['left', [0, 0], [0, 1], M.D]];
    const dOff = (w) => (w[0] === 'back' ? Math.abs(o.y) : w[0] === 'front' ? Math.abs(o.y - M.D) : w[0] === 'left' ? Math.abs(o.x) : Math.abs(o.x - M.L));
    const w = walls.slice().sort((a, b) => dOff(a) - dOff(b))[0];
    line = { a: w[1], u: w[2], len: w[3] };
    // outside: casing about 4 in around doors and windows
    holes = sc.openings.filter((op) => op.wall === w[0]).map((op) => ({ t0: op.s, t1: op.e, z0: op.z0, z1: op.z1, kind: op.item.type, ref: op.ref, pad: 4 }));
  } else if (mount === 'wall') {
    const rr = sc.rooms.find((r) => r.item.id === o.room);
    if (!rr) return { x: o.x, y: o.y, moved: false };
    let best = null;
    for (const e of rr.g.edges) {
      if (e.type === 'open') continue;
      const t = (o.x - e.a[0]) * e.u[0] + (o.y - e.a[1]) * e.u[1], dd = Math.abs((o.x - e.a[0]) * e.n[0] + (o.y - e.a[1]) * e.n[1]);
      if (t < -1 || t > e.len + 1) continue;
      if (!best || dd < best.dd) best = { e, dd };
    }
    if (!best || best.dd > 6) return { x: o.x, y: o.y, moved: false };
    line = best.e;
    holes = holesOnEdge(sc, best.e, M.ext).map((h) => Object.assign(h, { pad: T.cw }));
  } else return { x: o.x, y: o.y, moved: false };
  let t = (o.x - line.a[0]) * line.u[0] + (o.y - line.a[1]) * line.u[1];
  const t00 = t;
  let past = null;
  for (let pass = 0; pass < 3; pass++) {
    let hit = null;
    for (const h of holes) {
      const isDoor = h.kind !== 'window';
      const zHit = isDoor || (z1 > h.z0 - h.pad - 0.5 && z0 < h.z1 + h.pad);
      if (zHit && t + half > h.t0 - h.pad - 0.5 && t - half < h.t1 + h.pad + 0.5) { hit = h; break; }
    }
    if (!hit) break;
    const left = hit.t0 - hit.pad - 1 - half, right = hit.t1 + hit.pad + 1 + half;
    const canL = left >= half + 1, canR = right <= line.len - half - 1;
    t = canL && (!canR || Math.abs(t - left) <= Math.abs(t - right)) ? left : right;
    past = hit.ref;
  }
  const dt = t - t00;
  return { x: o.x + line.u[0] * dt, y: o.y + line.u[1] * dt, moved: Math.abs(dt) > 0.01, past };
}

// A breaker's rating in VA; loads that run three hours or more (heat, water heater, lights left on)
// should stay under 80% of it.
export const capacity = (c) => (c.amps || 15) * (c.volts || 120);
export const continuous = (c) => capacity(c) * 0.8;
export const deviceVA = (o) => (o.va != null ? o.va : (DEV[o.dev] || {}).va || 0);
export function devicesOn(p, cid) { return (p.objects || []).filter((o) => isDevice(o) && String(o.circuit || '') === String(cid)); }
// Planned load on a circuit: lights and fixed equipment at their rating, plus anything entered as
// planned to plug into its receptacles. outlets: receptacle count; outletLimit: how many fit at the
// 180 VA per outlet planning figure (a rule of thumb for dwellings, not a code limit).
export function circuitLoad(p, c) {
  const ds = devicesOn(p, c.id);
  const va = ds.reduce((s, o) => s + deviceVA(o), 0);
  const outlets = ds.filter((o) => isOutlet(o.dev) && o.dev !== 'r240').reduce((s, o) => s + (o.gang || 1), 0);
  const cap = capacity(c);
  return { va, devices: ds.length, outlets, outletLimit: Math.floor(cap / 180), pct: cap ? va / cap : 0, high: va > cap * 0.8, over: va > cap };
}
export function circuitById(p, id) { return (p.circuits || []).find((c) => String(c.id) === String(id)) || null; }
// natural order: 1, 2, 3 ... 35, then lettered ones
export function sortedCircuits(p) {
  return (p.circuits || []).slice().sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
}
// a steady color per circuit number: hues a golden angle apart, so neighbors in the panel differ
export function circuitColor(id) {
  let n = parseInt(id, 10);
  if (!isFinite(n)) n = [...String(id)].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7);
  const hue = Math.round((Math.abs(n) * 137.508 + 20) % 360);
  return `hsl(${hue} ${n % 3 === 0 ? 62 : 72}% ${n % 2 ? 40 : 47}%)`;
}

/* ---------- the panel ---------- */
// Panel options (p.settings.panel): spaces in the panel, what each breaker shows, and what a
// selection lights up.
export const PANEL_DEFAULTS = { spaces: 0, names: true, load: true, legs: true, room: false, wiring: true };
export const panelOpts = (p) => Object.assign({}, PANEL_DEFAULTS, (p.settings && p.settings.panel) || {});
export const polesOf = (c) => c.poles || ((c.volts || 120) >= 240 ? 2 : 1);
const slotNum = (s) => { const n = parseInt(String(s ?? '').trim(), 10); return isFinite(n) && n > 0 ? n : null; };
// Breaker positions: odd numbers down the left, even down the right; a 2-pole breaker takes its
// position and the one below it (n and n + 2). A circuit sits at the slot set on it, else at its own
// number when that is free, else in the first free space. at: id -> { slot, poles, auto }.
export function panelLayout(p) {
  const cs = sortedCircuits(p);
  const at = new Map(), used = new Map();
  const fits = (s, n) => { for (let i = 0; i < n; i++) if (used.has(s + 2 * i)) return false; return true; };
  const put = (c, s, auto) => { const n = polesOf(c); for (let i = 0; i < n; i++) used.set(s + 2 * i, String(c.id)); at.set(String(c.id), { slot: s, poles: n, auto }); };
  for (const c of cs) { const s = slotNum(c.slot); if (s && fits(s, polesOf(c))) put(c, s, false); }
  for (const c of cs) if (!at.has(String(c.id))) { const s = slotNum(c.id); if (s && fits(s, polesOf(c))) put(c, s, true); }
  for (const c of cs) if (!at.has(String(c.id))) { let s = 1; while (!fits(s, polesOf(c))) s++; put(c, s, true); }
  const top = Math.max(0, ...used.keys());
  const want = panelOpts(p).spaces;
  let spaces = Math.max(want || 40, top);
  spaces += spaces % 2;
  return { at, used, spaces };
}
// Move a breaker to a position (swapping with a breaker of the same size that starts there).
// Fixes every breaker where it is drawn first, so nothing else jumps. Returns false if it won't fit.
export function moveBreaker(p, cid, slot) {
  const L = panelLayout(p), me = L.at.get(String(cid));
  if (!me) return false;
  const need = [...Array(me.poles)].map((_, i) => slot + 2 * i);
  if (need[need.length - 1] > L.spaces) return false;
  const others = new Set(need.map((s) => L.used.get(s)).filter((x) => x && x !== String(cid)));
  let swap = null;
  if (others.size > 1) return false;
  if (others.size === 1) {
    const oid = [...others][0], o = L.at.get(oid);
    if (o.slot !== slot || o.poles !== me.poles) return false;
    swap = oid;
  }
  for (const c of p.circuits || []) { const a = L.at.get(String(c.id)); if (a) c.slot = slotLabel(a.slot, a.poles); }
  const c = circuitById(p, cid);
  c.slot = slotLabel(slot, me.poles);
  if (swap) circuitById(p, swap).slot = slotLabel(me.slot, me.poles);
  return true;
}
export const slotLabel = (s, poles) => (poles > 1 ? `${s}/${s + 2 * (poles - 1)}` : String(s));

// The circuits tied to a selection, with why: a device's own circuit, the circuits of the lights a
// switch runs (or the switch that runs a light), the receptacles behind an item, a room's devices,
// and with opts.room everything in the same room. Map id -> reason.
export function relatedCircuits(p, ref, opts = panelOpts(p)) {
  const out = new Map();
  const add = (cid, why) => { if (cid && !out.has(String(cid))) out.set(String(cid), why); };
  if (!ref) return out;
  const devs = (p.objects || []).filter(isDevice);
  if (ref.startsWith('ci:')) { add(ref.slice(3), 'selected'); return out; }
  if (ref.startsWith('rm:')) { for (const o of devs) if (o.room === ref.slice(3)) add(o.circuit, 'in this room'); return out; }
  if (!ref.startsWith('ob:')) return out;
  const o = (p.objects || []).find((x) => x.id === ref.slice(3));
  if (!o) return out;
  if (isDevice(o)) {
    if (o.dev === 'panel') return out;
    add(o.circuit, 'its circuit');
    if (opts.legs) {
      if (isSwitch(o.dev)) for (const id of o.controls || []) { const l = devs.find((d) => d.id === id); if (l) add(l.circuit, 'lights it switches'); }
      if (isLight(o.dev)) for (const s of devs) if (isSwitch(s.dev) && (s.controls || []).includes(o.id)) add(s.circuit, 'its switch');
    }
  } else {
    // an appliance or piece of furniture: receptacles and connections behind or beside it
    const b = objBox(o), g = 12;
    for (const d of devs) if (usesPower(d) && !isOverhead(d) && d.x >= b[0] - g && d.x <= b[2] + g && d.y >= b[1] - g && d.y <= b[3] + g) add(d.circuit, 'behind or beside it');
  }
  if (opts.room && o.room) for (const d of devs) if (d.room === o.room) add(d.circuit, 'same room');
  return out;
}

/* ---------- wire, distance and voltage drop ---------- */
// Copper, ohms per 1000 ft (NEC Chapter 9 Table 8, uncoated, 75 C)
export const OHMS = { 14: 3.14, 12: 1.98, 10: 1.24, 8: 0.778, 6: 0.491, 4: 0.308, 3: 0.245, 2: 0.194, 1: 0.154 };
// Common copper sizes for a breaker (NM cable, 60 C column for 14 to 10 AWG)
export function minAWG(amps) { return amps <= 15 ? 14 : amps <= 20 ? 12 : amps <= 30 ? 10 : amps <= 40 ? 8 : amps <= 55 ? 6 : amps <= 70 ? 4 : amps <= 85 ? 3 : amps <= 95 ? 2 : 1; }
// One-way length in feet; returns volts dropped and percent of supply.
export function voltDrop({ amps, feet, awg, volts = 120 }) {
  const r = OHMS[awg];
  if (!r || !(amps > 0) || !(feet > 0)) return null;
  const v = (2 * feet * amps * r) / 1000;
  return { v, pct: (v / volts) * 100, ok: (v / volts) * 100 <= 3 };
}
// A rough cable route: from the panel to each device in turn, nearest first, along the floor plan
// (right angles) plus the drops up and down the walls, with a little slack at each box.
export function runEstimate(p, c) {
  const panel = (p.objects || []).find((o) => o.dev === 'panel');
  const ds = devicesOn(p, c.id);
  if (!panel || !ds.length) return null;
  const order = [];
  let cur = panel, left = ds.slice(), inches = 0;
  const stud = (o) => (DEV[o.dev] && DEV[o.dev].mount === 'ceiling' ? 0 : 24); // wall boxes: down from the ceiling run
  while (left.length) {
    left.sort((a, b) => Math.abs(a.x - cur.x) + Math.abs(a.y - cur.y) - (Math.abs(b.x - cur.x) + Math.abs(b.y - cur.y)));
    const nx = left.shift();
    inches += Math.abs(nx.x - cur.x) + Math.abs(nx.y - cur.y) + stud(nx) + 12;
    order.push(nx);
    cur = nx;
  }
  return { feet: inches / 12, order, panel };
}

/* ---------- house load ---------- */
// A planning estimate in the style of the optional dwelling calculation (NEC 220.82):
// 3 VA per square foot, 1500 VA per small-appliance and laundry circuit, nameplate fixed
// appliances; first 10 kVA at 100% and the rest at 40%; electric heat added at 65%.
// Not a code calculation.
export function houseDemand(p, sqft) {
  const lighting = 3 * sqft;
  const circuits = p.circuits || [];
  const small = circuits.filter((c) => /kitchen|counter|island|dining/i.test(c.name || '') && (c.amps || 0) === 20).length;
  const laundry = circuits.some((c) => /laundry|washer/i.test(c.name || '')) ? 1 : 0;
  let fixed = 0, heat = 0;
  for (const o of p.objects || []) {
    if (!isDevice(o) || !['jbox', 'r240', 'hood'].includes(o.dev)) continue;
    if (/furnace/i.test(o.name || '')) heat += deviceVA(o); else fixed += deviceVA(o);
  }
  const general = lighting + 1500 * Math.max(2, small) + 1500 * laundry + fixed;
  const demand = Math.min(general, 10000) + Math.max(0, general - 10000) * 0.4 + heat * 0.65;
  return { lighting, small: Math.max(2, small), laundry, fixed, heat, general, demand, amps240: demand / 240 };
}

/* ---------- placing a device ---------- */
// Item fields for a new device of a type at a point; mount decides height and depth.
export function deviceInit(dev, at = {}) {
  const t = DEV[dev];
  return Object.assign({
    kind: 'object', name: t.name, cat: t.cat, dev, circuit: '', x: 0, y: 0, z: t.z || 0, w: t.w, d: t.d, h: t.h, rot: 0,
    color: t.cat === 'hvac' ? '#9AA3A8' : '#F4F3EE', opacity: 1, wire: false, top: null, label: false,
    track: false, dims: null, locked: false, pinned: true, mount: t.mount, note: '',
  }, at);
}
// Rotation that turns a wall device's face (its local +y side) toward n.
export const faceRot = (n) => Math.round(((Math.atan2(-n[0], n[1]) * 180) / Math.PI + 360) % 360 * 100) / 100;

// The point on the nearest wall face (inside a room) or on the outside of the house (outdoor
// devices) for a wall-mounted device, and the turn that faces it out from that wall.
// sc: the derived scene. Returns { x, y, rot, room } or null when nothing is near.
export function snapDevice(sc, o, x, y) {
  const mount = o.mount || (DEV[o.dev] || {}).mount;
  const half = (o.d || 0) / 2;
  const near = (pt, segs) => {
    let best = null;
    for (const s of segs) {
      const ab = [s.b[0] - s.a[0], s.b[1] - s.a[1]], L2 = ab[0] ** 2 + ab[1] ** 2;
      if (!L2) continue;
      const t = Math.max(0, Math.min(1, ((pt[0] - s.a[0]) * ab[0] + (pt[1] - s.a[1]) * ab[1]) / L2));
      const q = [s.a[0] + ab[0] * t, s.a[1] + ab[1] * t], dd = Math.hypot(pt[0] - q[0], pt[1] - q[1]);
      if (!best || dd < best.dd) best = { q, n: s.n, dd, room: s.room };
    }
    return best;
  };
  const M = sc.M;
  if (mount === 'ext') {
    const L = M.L, D = M.D;
    const b = near([x, y], [{ a: [0, 0], b: [L, 0], n: [0, -1] }, { a: [L, 0], b: [L, D], n: [1, 0] }, { a: [L, D], b: [0, D], n: [0, 1] }, { a: [0, D], b: [0, 0], n: [-1, 0] }]);
    return { x: b.q[0] + b.n[0] * half, y: b.q[1] + b.n[1] * half, rot: faceRot(b.n), room: null };
  }
  if (mount !== 'wall') {
    const r = sc.rooms.find((rr) => pointInPoly([x, y], rr.g.pts));
    return { x, y, rot: o.rot || 0, room: r ? r.item.id : null };
  }
  // the room it is in, or the nearest one
  const inRoom = sc.rooms.find((rr) => pointInPoly([x, y], rr.g.pts));
  const rooms = inRoom ? [inRoom] : sc.rooms;
  const segs = [];
  for (const rr of rooms) for (const e of rr.g.edges) if (e.type !== 'open') segs.push({ a: e.a, b: e.b, n: e.n, room: rr.item.id });
  const b = near([x, y], segs);
  if (!b) return null;
  return { x: b.q[0] + b.n[0] * half, y: b.q[1] + b.n[1] * half, rot: faceRot(b.n), room: b.room };
}

// Which lights a switch most likely runs: lights on its circuit in its room, and outdoor lights on
// its circuit whose nearest switch it is. A starting guess; the owner can change it.
export function guessControls(objs) {
  const sw = objs.filter((o) => isSwitch(o.dev));
  const out = new Map(sw.map((s) => [s.id, []]));
  for (const l of objs.filter((o) => isLight(o.dev))) {
    const same = sw.filter((s) => s.circuit && s.circuit === l.circuit);
    if (l.dev === 'extlight') {
      const best = same.sort((a, b) => Math.hypot(a.x - l.x, a.y - l.y) - Math.hypot(b.x - l.x, b.y - l.y))[0];
      if (best && Math.hypot(best.x - l.x, best.y - l.y) < 180) out.get(best.id).push(l.id);
      continue;
    }
    for (const s of same) if (s.room && s.room === l.room) out.get(s.id).push(l.id);
  }
  return out;
}

/* ---------- troubleshooting ---------- */
// Plain checklists. Each becomes list lines in the Electrical list when added.
export const TROUBLE = [
  { id: 'dead', title: 'A receptacle or light is dead', steps: [
    'Check the light bulb or try a lamp you know works',
    'Look for a tripped GFCI: press RESET on GFCI receptacles in the kitchen, baths, laundry and outside (one can feed others downstream)',
    'Check the panel for a breaker sitting in the middle (tripped): push it fully OFF, then ON',
    'Check that a wall switch does not control the receptacle (the top or bottom half may be switched)',
    'With the breaker OFF, check the receptacle and the ones before it on the circuit for loose push-in (backstab) wires',
    'Still dead: call an electrician; note which devices on the circuit work and which do not',
  ] },
  { id: 'trips', title: 'A breaker keeps tripping', steps: [
    'Note what was running when it tripped and the time',
    'Add up the planned load on the circuit (shown on the circuit) and compare with the 80 % figure',
    'Move a heater, hair dryer or other big load to another circuit and try again',
    'AFCI breaker: unplug everything on the circuit, reset, then plug things back one at a time to find the one that trips it',
    'Trips with nothing plugged in or right away: leave it OFF and call an electrician',
  ] },
  { id: 'gfci', title: 'A GFCI will not reset', steps: [
    'Make sure the breaker for the circuit is ON (a GFCI will not reset without power)',
    'Unplug everything from it and from the receptacles it protects, then press RESET',
    'Outdoor and bath GFCIs: check for water in the box or cover; let it dry',
    'Resets but trips again with one thing plugged in: that appliance is leaking current',
    'Still will not reset: the GFCI may have failed; replace it (with the breaker OFF) or call an electrician',
  ] },
  { id: 'flicker', title: 'Lights flicker or dim', steps: [
    'Only one fixture: tighten or replace the bulb; check that the bulb suits a dimmer if one is fitted',
    'A whole room: note whether it happens when a big load starts (dryer, furnace, water heater)',
    'Many rooms or the whole house: call the utility; a loose service neutral is dangerous',
    'Warm switch or receptacle plates, buzzing or a burning smell: turn that breaker OFF and call an electrician',
  ] },
  { id: 'add', title: 'Adding a fixture, receptacle or appliance', steps: [
    'Pick the circuit: check its planned load leaves room for the new load at 80 %',
    'Confirm the wire size matches the breaker (14 AWG on 15 A, 12 AWG on 20 A, 10 AWG on 30 A)',
    'Check voltage drop for the run length (aim for 3 % or less)',
    'Kitchen counters, baths, laundry and outdoors need GFCI protection; most living spaces need AFCI',
    'Check with the county about a permit; manufactured homes may also need the manufacturer\'s approval',
    'Add the new device here, put it on its circuit, and update the panel label',
  ] },
];
