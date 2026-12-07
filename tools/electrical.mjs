// Builds updates/2026-12-06-electrical.json from the factory electrical sheet (Clayton INS 762G).
// Every device below was read off the sheet by hand: crop number, pixel position in that crop,
// device type and the circuit number printed beside it. The sheet's halves are drawn apart, so the
// two units map separately. Wall devices are then moved onto the nearest wall face of their room,
// outdoor ones onto the outside of the siding, and ceiling ones up to the ceiling.
//   node tools/electrical.mjs        (writes the update and prints a summary)
import fs from 'node:fs';
import * as m from '../js/model.js';
import { DEV, deviceInit, faceRot, guessControls, outletHeight, clearOpenings } from '../js/elec.js';

const p = m.migrate(JSON.parse(fs.readFileSync(new URL('../data/seed.json', import.meta.url))));
const BOX0 = [100, 504, 907, 1310];
// sheet pixel (rotated, full) -> model inches
function toModel(s, cx, cy) {
  const fx = BOX0[s] + cx / 1.5, fy = 544 + cy / 1.5;
  const x = (fx - 206.7) / 1.428;
  const y = fy < 890 ? (fy - 590.7) / 1.426 : 180 + ((fy - 930.7) / 261.3) * 180;
  return [x, y];
}

// [crop, cx, cy, dev, circuit, extra]   extra: { room, name, gang, ext, z, va, note, island }
const C = [
  // ---- primary bath, toilet room, walk-in (circuit 25)
  [0, 293, 185, 'light', '25'], [0, 327, 318, 'light', '25'], [0, 325, 405, 'light', '25'],
  [0, 290, 243, 'exhaust', '25'],
  [0, 185, 318, 'vanity', '25'], [0, 185, 410, 'vanity', '25'],
  [0, 190, 285, 'gfi', '12'],
  [0, 232, 440, 'switch', '25', { gang: 3 }],
  [0, 345, 193, 'register', ''],
  [0, 462, 353, 'exhaust', '25', { room: 'tr' }], [0, 445, 298, 'switch', '25', { gang: 2, room: 'tr' }],
  [0, 420, 155, 'light', '25'], [0, 495, 155, 'light', '25'], [0, 570, 155, 'light', '25', { room: 'wic' }], [0, 443, 232, 'light', '25'], [0, 540, 232, 'light', '25'],
  [0, 373, 193, 'switch3', '25'],
  // ---- pantry and the kitchen's left end
  [0, 555, 383, 'light', '3', { room: 'hp' }],
  [0, 557, 298, 'recept', '3', { room: 'hp', z: 42 }], [0, 515, 418, 'recept', '3', { room: 'hp' }],
  [0, 628, 440, 'switch', '3'],
  [0, 677, 130, 'hood', '3'],
  [0, 665, 152, 'recept', '22', { name: 'Microwave or hood receptacle (option)', z: 66, va: 1500 }],
  [0, 612, 233, 'usb', '6'],
  [0, 606, 307, 'recept', '34', { name: 'Refrigerator receptacle', z: 48, va: 800 }],
  // ---- primary bedroom (lights 5, receptacles 24)
  [0, 240, 668, 'light', '5'], [0, 378, 668, 'light', '5'], [0, 512, 668, 'light', '5'],
  [0, 237, 885, 'light', '5'], [0, 372, 885, 'light', '5'], [0, 507, 885, 'light', '5'],
  [0, 375, 770, 'fanlight', '5'],
  [0, 240, 598, 'recept', '24'], [0, 500, 598, 'recept', '24'], [0, 165, 690, 'recept', '24', { room: 'pbr' }], [0, 182, 955, 'recept', '24'], [0, 490, 955, 'recept', '24'],
  [0, 565, 688, 'switch3', '5'], [0, 150, 858, 'switch3', '5', { room: 'pbr' }],
  [0, 120, 680, 'extlight', '5'], [0, 120, 862, 'extlight', '5'],
  [0, 128, 860, 'gfi', '23', { ext: true, name: 'Outdoor GFCI receptacle' }],
  [0, 545, 770, 'smoke', '27'],
  [0, 215, 957, 'register', ''], [0, 515, 950, 'register', ''],
  // ---- kitchen
  // counter receptacles: the sheet draws two under the sink window, where the sill (38 in) leaves no
  // room above a 36 in counter. One goes left of the window; the one at its right edge stands for the
  // right side (the next one, in the dining room, is already there).
  [1, 185, 95, 'gfi', '6'], [1, 365, 97, 'gfi', '6'],
  [1, 255, 112, 'light', '3', { name: 'Light over sink' }],
  [1, 200, 118, 'jbox', '11', { name: 'Dishwasher connection (option)', va: 1500 }],
  [1, 275, 80, 'jbox', '3', { room: 'kit', z: 12,  name: 'Disposal connection (option)', va: 800, note: 'Drawn as OPT GD on circuit 3; a disposal usually has its own circuit or shares the dishwasher circuit. Check at the panel.' }],
  [1, 130, 210, 'light', '3'], [1, 325, 210, 'light', '3'], [1, 95, 400, 'light', '3'], [1, 320, 398, 'light', '3'], [1, 255, 300, 'light', '3', { name: 'Ceiling light over island' }],
  [1, 100, 130, 'r240', '35', { name: 'Range receptacle (option)', z: 4, va: 8000 }],
  [1, 125, 285, 'usb', '7', { island: true }], [1, 360, 285, 'usb', '7', { island: true }],
  [1, 495, 410, 'switch', '3', { gang: 2, room: 'din' }],
  // ---- dining, coat closet, furnace closet
  [1, 528, 197, 'light', '3'], [1, 525, 290, 'light', '3'],
  [1, 410, 95, 'recept', '6'], [1, 625, 95, 'recept', '6'], [1, 655, 325, 'recept', '6', { room: 'din' }],
  [1, 557, 95, 'register', ''],
  [1, 410, 58, 'gfi', '23', { ext: true, name: 'Outdoor GFCI receptacle' }],
  [1, 432, 60, 'extlight', '3'], [1, 620, 58, 'extlight', '3'],
  [1, 620, 410, 'jbox', '1', { name: 'Furnace heat, first circuit (240 V)', z: 40, va: 4800, room: 'fau', note: 'Electric furnace fed by two 240 V circuits (1 and 19). Heat strip size is a planning figure; read the furnace nameplate.' }],
  [1, 620, 410, 'jbox', '19', { name: 'Furnace heat, second circuit (240 V)', z: 46, va: 4800, room: 'fau', slide: 5, note: 'Second furnace circuit. Heat strip size is a planning figure; read the furnace nameplate.' }],
  [2, 85, 418, 'jbox', '15', { name: 'Water heater (240 V)', z: 40, va: 4500, room: 'fau' }],
  [1, 632, 480, 'return', '', { room: 'hall' }], [1, 690, 480, 'return', '', { room: 'hall' }],
  // ---- living room, entry, den
  [1, 92, 668, 'light', '5'], [1, 325, 668, 'light', '5'], [1, 92, 885, 'light', '5'], [1, 320, 885, 'light', '5'],
  [1, 205, 775, 'fanlight', '5'],
  [1, 22, 598, 'recept', '24'], [1, 15, 718, 'recept', '24'], [1, 25, 950, 'recept', '24'], [1, 260, 948, 'recept', '24'],
  [1, 140, 620, 'smokeco', '27'],
  [1, 390, 958, 'switch', '5', { gang: 3, room: 'ent' }],
  [1, 452, 668, 'light', '5'], [1, 440, 915, 'light', '5'],
  [1, 385, 993, 'extlight', '5'], [1, 520, 993, 'extlight', '5'],
  [1, 318, 990, 'gfi', '23', { ext: true, name: 'Outdoor GFCI receptacle' }],
  [1, 560, 712, 'recept', '24'], [1, 585, 955, 'recept', '24'], [1, 497, 780, 'recept', '24', { room: 'den' }],
  [1, 655, 850, 'light', '5'], [1, 610, 695, 'switch3', '5'],
  [2, 115, 732, 'recept', '24'], [2, 175, 900, 'recept', '24', { room: 'den' }], [2, 150, 945, 'smoke', '27'], [2, 172, 812, 'register', '', { room: 'den' }],
  // ---- bedroom 3
  [2, 222, 95, 'recept', '2'], [2, 77, 147, 'recept', '3'], [2, 77, 325, 'recept', '3'],
  [2, 77, 155, 'switch3', '2', { room: 'b3', slide: 6 }], [2, 250, 377, 'switch3', '2', { room: 'b3' }], [2, 232, 377, 'recept', '2', { room: 'b3', slide: -5 }],
  [2, 200, 240, 'light', '2'], [2, 127, 352, 'smoke', '27'],
  [2, 250, 428, 'thermostat', '', { room: 'hall' }],
  [2, 320, 220, 'recept', '2', { room: 'b3' }],
  // ---- hall
  [2, 425, 395, 'light', '4'], [2, 115, 655, 'light', '4'],
  [2, 480, 450, 'switch3', '4'], [2, 493, 452, 'recept', '2', { room: 'hall' }],
  [2, 200, 650, 'smokeco', '27'],
  // ---- bath 2
  [2, 362, 260, 'vanity', '2'], [2, 440, 230, 'light', '2'], [2, 487, 235, 'exhaust', '2'],
  [2, 350, 312, 'gfi', '12'], [2, 375, 310, 'switch', '2', { gang: 3 }],
  [2, 531, 262, 'panel', '', { room: 'ut', note: 'Drawn as a box in the wall between bath 2 and the utility room. Confirm the panel location and the circuit numbers on its door.' }],
  // ---- utility
  [2, 578, 190, 'whf', '2'],
  [3, 18, 210, 'light', '2'], [3, 105, 210, 'light', '2'], [3, 190, 210, 'light', '2'],
  [2, 575, 105, 'recept', '9', { name: 'Freezer receptacle (option)', va: 600 }],
  [2, 620, 322, 'switch3', '2', { room: 'ut' }], [2, 657, 322, 'recept', '9', { room: 'ut' }],
  [3, 172, 320, 'recept', '10', { name: 'Washer receptacle', z: 42, va: 1200, room: 'ut' }],
  [3, 255, 312, 'r240', '14', { name: 'Dryer receptacle', va: 5000, room: 'ut' }],
  [3, 232, 75, 'heattape', '12', { ext: true }],
  [3, 310, 105, 'extlight', '2'], [3, 310, 212, 'extlight', '2'],
  [3, 270, 222, 'switch3', '2'],
  [3, 318, 245, 'gfi', '23', { ext: true, name: 'Outdoor GFCI receptacle' }],
  [3, 42, 350, 'register', ''],
  // ---- family room
  [3, 218, 415, 'light', '4'], [2, 588, 410, 'light', '4'], [2, 590, 705, 'light', '4'], [2, 588, 885, 'light', '4'], [3, 215, 705, 'light', '4'], [3, 215, 885, 'light', '4'],
  [3, 98, 705, 'fanlight', '4'],
  [3, 270, 430, 'recept', '2'], [3, 265, 745, 'recept', '33'], [3, 205, 950, 'recept', '33'],
  [3, 35, 940, 'recept', '32', { name: 'Electric fireplace receptacle', va: 1500 }],
  [2, 548, 730, 'recept', '33', { room: 'fam' }], [2, 575, 950, 'recept', '33'],
  [3, 100, 350, 'recept', '12', { room: 'fam' }],
  // ---- bedroom 2 and half bath
  [2, 257, 777, 'recept', '33'], [2, 427, 732, 'recept', '33', { room: 'b2' }], [2, 512, 897, 'recept', '33'], [2, 320, 972, 'recept', '33', { room: 'b2' }],
  [2, 385, 850, 'light', '4'], [2, 343, 735, 'switch', '4', { room: 'b2' }], [2, 482, 742, 'smoke', '27'], [2, 509, 802, 'register', ''],
  [2, 418, 620, 'vanity', '4'], [2, 485, 682, 'exhaust', '4'], [2, 370, 625, 'switch', '4', { gang: 2 }], [2, 378, 705, 'register', '', { room: 'b2b' }],
];

const CIRCUITS = [
  ['1', 'Furnace heat, first circuit', 30, 240, { poles: 2, note: 'The furnace is drawn with option circuits 1, 17 and 19 (sheet 4.4). Read the furnace nameplate for its circuits and breaker sizes.' }],
  ['2', 'Lights and receptacles: utility, bedroom 3, bath 2, back door', 15, 120, { afci: true }],
  ['3', 'Lights: kitchen, dining, pantry, back porch', 15, 120, { afci: true }],
  ['4', 'Lights: family room, hall, bedroom 2, half bath', 15, 120, { afci: true }],
  ['5', 'Lights and fans: primary bedroom, living, den, entry, front porch', 15, 120, { afci: true }],
  ['6', 'Kitchen counter and dining receptacles', 20, 120, { gfci: true, afci: true }],
  ['7', 'Kitchen island receptacles', 20, 120, { gfci: true, afci: true }],
  ['9', 'Freezer (option)', 20, 120, {}],
  ['10', 'Washer', 20, 120, { gfci: true, afci: true }],
  ['11', 'Dishwasher (option)', 20, 120, { gfci: true }],
  ['12', 'Bathroom receptacles and heat tape', 20, 120, { gfci: true, note: 'The sheet legend also writes 12 beside a GFI symbol to mean a 20 A GFI receptacle, so some of these may be on other circuits. Check at the panel.' }],
  ['14', 'Dryer', 30, 240, { poles: 2 }],
  ['15', 'Water heater', 30, 240, { poles: 2 }],
  ['19', 'Furnace heat, second circuit', 30, 240, { poles: 2 }],
  ['22', 'Microwave or range hood (option)', 20, 120, { afci: true }],
  ['23', 'Outdoor receptacles', 20, 120, { gfci: true }],
  ['24', 'Receptacles: primary bedroom, living room, den', 15, 120, { afci: true }],
  ['25', 'Primary bath, toilet room and walk-in closet lights and fans', 15, 120, { afci: true }],
  ['27', 'Smoke and CO alarms', 15, 120, { afci: true }],
  ['32', 'Electric fireplace', 20, 120, { afci: true }],
  ['33', 'Receptacles: bedroom 2, family room', 15, 120, { afci: true }],
  ['34', 'Refrigerator', 20, 120, { afci: true }],
  ['35', 'Range (option)', 40, 240, { poles: 2 }],
];

const M = m.houseM(p);
const sc = m.derive(p);
// wall receptacles all sit at one height, just under the window casing (owner, Dec 2026)
const OUTLET_Z = outletHeight(p);
const geoms = new Map(p.rooms.map((r) => [r.id, m.roomGeom(p, r, M)]));
const roomH = (r) => { const d = r && r.dims && r.dims.h; return d ? (d.val != null ? d.val : d.plan) : 96; };
const rnd = (v) => Math.round(v * 4) / 4;
function nearestOnSegs(pt, segs) {
  let best = null;
  for (const s of segs) {
    const ab = [s.b[0] - s.a[0], s.b[1] - s.a[1]], L2 = ab[0] ** 2 + ab[1] ** 2;
    if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((pt[0] - s.a[0]) * ab[0] + (pt[1] - s.a[1]) * ab[1]) / L2));
    const q = [s.a[0] + ab[0] * t, s.a[1] + ab[1] * t];
    const dd = Math.hypot(pt[0] - q[0], pt[1] - q[1]);
    if (!best || dd < best.dd) best = { q, n: s.n, dd };
  }
  return best;
}
// a point drawn on a wall line can fall just outside every room: take the room whose wall is closest
function nearestRoom(pt) {
  let best = null;
  for (const r of p.rooms) { const b = nearestOnSegs(pt, geoms.get(r.id).edges); if (b && (!best || b.dd < best.dd)) best = { r, dd: b.dd }; }
  return best && best.dd < 12 ? best.r : null;
}
const clampIn = (g, v, k, pad) => Math.max(g.bbox[k] + pad, Math.min(g.bbox[k + 2] - pad, v));
const island = p.objects.find((o) => o.id === 'kit-island-top');

const out = [], counts = {}, notes = [];
for (const [s, cx, cy, dev, circuit, ex = {}] of C) {
  const t = DEV[dev];
  let [x, y] = toModel(s, cx, cy);
  const room = ex.room ? p.rooms.find((r) => r.id === ex.room) : m.roomOfPoint(p, [x, y]) || nearestRoom([x, y]);
  const mount = ex.ext ? 'ext' : t.mount;
  const it = deviceInit(dev, { circuit, mount });
  if (ex.gang) { it.gang = ex.gang; it.w = rnd(2.75 + (ex.gang - 1) * 1.81); it.name = ex.gang === 2 ? 'Switches (2)' : `Switches (${ex.gang})`; }
  if (ex.name) it.name = ex.name;
  if (ex.va != null) it.va = ex.va;
  if (ex.note) it.note = ex.note;
  if (dev === 'recept' && mount === 'wall') it.z = OUTLET_Z;
  if (ex.z != null) it.z = ex.z;
  if (mount === 'ext') {
    const L = M.L, D = M.D;
    const sides = [
      { a: [0, 0], b: [L, 0], n: [0, -1] }, { a: [L, 0], b: [L, D], n: [1, 0] },
      { a: [L, D], b: [0, D], n: [0, 1] }, { a: [0, D], b: [0, 0], n: [-1, 0] },
    ];
    const b = nearestOnSegs([x, y], sides);
    x = b.q[0] + b.n[0] * it.d / 2; y = b.q[1] + b.n[1] * it.d / 2;
    it.rot = faceRot(b.n);
    if (dev === 'gfi') it.z = ex.z != null ? ex.z : 18;
    it.room = null;
    // outdoor lights: one each side of the door they light, clear of its trim
    if (dev === 'extlight') {
      const wall = b.n[1] < 0 ? 'back' : b.n[0] > 0 ? 'right' : b.n[1] > 0 ? 'front' : 'left';
      const along = wall === 'back' || wall === 'front' ? 0 : 1;
      const t = along ? y : x;
      const door = sc.openings.filter((op) => op.wall === wall && op.item.type !== 'window')
        .sort((a, c) => Math.abs((a.s + a.e) / 2 - t) - Math.abs((c.s + c.e) / 2 - t))[0];
      if (door && Math.abs((door.s + door.e) / 2 - t) < 90) {
        const first = t < (door.s + door.e) / 2;
        let nt = first ? door.s - 4 - 1 - it.w / 2 : door.e + 4 + 1 + it.w / 2;
        // a window close beside the door: center the light on the siding between their trims
        const others = sc.openings.filter((op) => op.wall === door.wall && op !== door);
        const nb = first ? others.filter((op) => op.e <= door.s).sort((a, c) => c.e - a.e)[0] : others.filter((op) => op.s >= door.e).sort((a, c) => a.s - c.s)[0];
        if (nb && (first ? nb.e + 4 + 1 + it.w / 2 > nt : nb.s - 4 - 1 - it.w / 2 < nt)) nt = first ? (nb.e + door.s) / 2 : (door.e + nb.s) / 2;
        if (along) y = nt; else x = nt;
        it.note = `Beside the ${door.item.name.toLowerCase()} (${door.item.id}), ${t < (door.s + door.e) / 2 ? 'first' : 'second'} side.`;
      }
    }
  } else if (ex.island && island) {
    // on the end of the island facing out
    const left = x < island.x;
    x = island.x + (left ? -1 : 1) * (island.w / 2 + it.d / 2);
    y = island.y;
    it.rot = faceRot([left ? -1 : 1, 0]);
    it.z = 30;
    it.room = 'kit';
    it.mount = 'cabinet'; // on the island, not a room wall
  } else if (mount === 'wall') {
    if (!room) { notes.push(`no room for ${dev} ${s}/${cx},${cy}`); continue; }
    const g = geoms.get(room.id);
    const segs = g.edges.filter((e) => e.type !== 'open');
    const b = nearestOnSegs([x, y], segs);
    if (b.dd > 30) notes.push(`${dev} ${s}/${cx},${cy} is ${b.dd.toFixed(0)} in from the nearest wall of ${room.id}`);
    x = b.q[0] + b.n[0] * it.d / 2; y = b.q[1] + b.n[1] * it.d / 2;
    // two devices drawn on top of each other: slide one along the wall
    if (ex.slide) { x += -b.n[1] * ex.slide; y += b.n[0] * ex.slide; }
    it.rot = faceRot(b.n);
    it.room = room.id;
  } else if (mount === 'ceiling') {
    it.z = rnd(roomH(room) - it.h);
    it.room = room ? room.id : null;
    if (room) { const g = geoms.get(room.id); x = clampIn(g, x, 0, it.w / 2 + 2); y = clampIn(g, y, 1, it.d / 2 + 2); }
  } else { // floor
    it.z = 0;
    it.room = room ? room.id : null;
    if (room) { const g = geoms.get(room.id); x = clampIn(g, x, 0, 6); y = clampIn(g, y, 1, 6); }
    // long side along the nearest wall
    if (room) { const b = nearestOnSegs([x, y], geoms.get(room.id).edges.filter((e) => e.type !== 'open')); it.rot = faceRot(b.n); }
  }
  it.x = rnd(x); it.y = rnd(y);
  // nothing drawn in a doorway or across a window: slide it along the wall past the casing
  // (outdoor lights are placed by their door above; return grilles sit in the louvered furnace door)
  if ((it.mount === 'wall' || it.mount === 'ext') && dev !== 'extlight' && dev !== 'return') {
    const c = clearOpenings(p, sc, it);
    if (c.moved) { notes.push(`moved ${dev} ${s}/${cx},${cy} ${Math.hypot(c.x - it.x, c.y - it.y).toFixed(1)} in off ${c.past}`); it.x = rnd(c.x); it.y = rnd(c.y); }
  }
  // the sheet's halves overlap between crops: drop a repeat of the same device
  if (out.some((o) => o.dev === dev && o.circuit === circuit && Math.hypot(o.x - it.x, o.y - it.y) < 9)) { notes.push(`repeat ${dev} ${circuit} at ${s}/${cx},${cy}`); continue; }
  const key = `${it.room || 'ext'}-${dev}`;
  counts[key] = (counts[key] || 0) + 1;
  it.id = `${t.cat === 'hvac' ? 'hv' : 'el'}-${key}-${counts[key]}`;
  it.verified = false;
  out.push(it);
}

// switch legs: a first guess from the room and circuit (the sheet's dashed lines say the same in most rooms)
for (const [sid, ids] of guessControls(out)) out.find((o) => o.id === sid).controls = ids;
// rooms with no switch of their own, from the sheet's dashed lines
const more = { 'el-ent-switch-1': /^el-liv-(light|fanlight)-/, 'el-hall-switch3-1': /^el-fam-(light|fanlight)-/, 'el-kit-switch-1': /^el-hp-light-/ };
for (const [sid, re] of Object.entries(more)) { const s = out.find((o) => o.id === sid); if (s) s.controls.push(...out.filter((o) => re.test(o.id)).map((o) => o.id)); }

const ops = [];
for (const [id, name, amps, volts, extra] of CIRCUITS) {
  ops.push({ op: 'add', collection: 'circuits', item: Object.assign({ id, name, amps, volts, poles: volts === 240 ? 2 : 1, gfci: false, afci: false, slot: '', note: '', confirmed: false }, extra) });
}
for (const it of out) {
  const { kind, ...item } = it;
  ops.push({ op: 'add', collection: 'objects', item });
}
ops.push({ op: 'note', text: 'Electrical sheet added: devices and circuits read from the factory drawing. Circuit numbers, amps and the panel location are from the drawing and typical sizes; check them at the panel before relying on them.' });
const upd = {
  schema: 'measureme-update/1',
  id: '2026-12-06-electrical',
  title: 'Electrical plan: outlets, switches, lights, registers and circuits',
  summary: `${out.length} devices and vents from the factory electrical sheet, and ${CIRCUITS.length} circuits`,
  date: '2026-12-06',
  ops,
};
fs.writeFileSync(new URL('../updates/2026-12-06-electrical.json', import.meta.url), JSON.stringify(upd, null, 1) + '\n');
const byDev = {};
for (const o of out) byDev[o.dev] = (byDev[o.dev] || 0) + 1;
console.log(out.length, 'devices', JSON.stringify(byDev));
for (const n of notes) console.log(' -', n);
if (process.argv.includes('--list')) for (const o of out) console.log(o.id.padEnd(22), o.circuit.padStart(3), String(o.x).padStart(7), String(o.y).padStart(7), String(o.z).padStart(6), String(o.rot).padStart(5), o.name);
