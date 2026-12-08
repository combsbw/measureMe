// node tests/run.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { parseLength, fmtFtIn, fmtDim, toEntry, fmtSigned } from '../js/measure.js';
import * as m from '../js/model.js';
import { applyUpdate, validateUpdate } from '../js/updates.js';
import * as L from '../js/listmodel.js';
import { planPoint, snapPlan, snapElev, rulerEnds, rulerPts, elevFrame, refreshRulerCache, analyzeRuler, point3, legsOf, describeAnchor } from '../js/ruler.js';
import { measureGuide } from '../js/guide.js';
import { mergeProject, undoMerge, mergeListLines, receiptCount } from '../js/merge.js';
import * as E from '../js/elec.js';
import * as G from '../js/tour.js';
import * as GR from '../js/grid.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };
const P = (s) => parseLength(s).inches;

t('inches with fraction', () => assert.equal(P('75 5/8'), 75.625));
t('feet inches fraction', () => assert.equal(P('6 3 5/8'), 75.625));
t('marks', () => assert.equal(P(`6' 3 5/8"`), 75.625));
t('dashes', () => assert.equal(P('6-3-5/8'), 75.625));
t('feet only mark', () => assert.equal(P("6'"), 72));
t('ft words', () => assert.equal(P('6 ft 3 in'), 75));
t('two whole numbers = ft in', () => assert.equal(P('6 3'), 75));
t('one number = inches', () => assert.equal(P('75'), 75));
t('decimal inches', () => assert.equal(P('75.625'), 75.625));
t('fraction only', () => assert.equal(P('5/8'), 0.625));
t('unicode fraction', () => assert.equal(P('75⅝'), 75.625));
t('spaces around slash', () => assert.equal(P('75 5 / 8'), 75.625));
t('16ths', () => assert.equal(P('34 11 13/16'), 34 * 12 + 11 + 13 / 16));
t('rounds to 16ths', () => { const r = parseLength('10 1/3'); assert.equal(r.inches, 10.3125); assert.ok(r.warn); });
t('three whole numbers rejected', () => assert.equal(parseLength('6 3 5').ok, false));
t('bad char rejected', () => assert.equal(parseLength('6x3').ok, false));
t('zero rejected', () => assert.equal(parseLength('0').ok, false));
t('inch part 12+ warns', () => assert.ok(parseLength('6 13').warn));
t('format ft in', () => assert.equal(fmtFtIn(75.625), `6' 3 5/8"`));
t('format under a foot', () => assert.equal(fmtFtIn(5.5), `5 1/2"`));
t('format dim', () => assert.equal(fmtDim(912), `76'-0"`));
t('entry round trip', () => { for (const v of [75.625, 912, 0.0625, 11.9375, 360]) assert.equal(P(toEntry(v)), v); });
t('signed', () => assert.equal(fmtSigned(-0.125), '−1/8"'));

const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
const seed = () => JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url)));

t('seed: everything unverified, and only a few key measurements needed', () => {
  const p = m.migrate(seed());
  const tot = m.totals(p);
  assert.equal(tot.done, 0);
  assert.ok(tot.dims >= 20 && tot.dims <= 40, 'expected a short list of key measurements, got ' + tot.dims);
  const q = m.queue(p);
  assert.deepEqual(q[0], { ref: 'house', key: 'ceilH' });
  assert.ok(q.slice(1, 3).every((x) => x.ref.startsWith('rm:')), 'rooms come next');
});
t('opening position comes from measured corner', () => {
  const p = seed();
  m.setMeasure(p, 'op:F7', 'fromA', 400);
  const s = m.derive(p).openings.find((o) => o.item.id === 'F7');
  assert.equal(s.s, 400);
});
t('opening from far corner when near corner unmeasured', () => {
  const p = seed();
  m.setMeasure(p, 'op:F7', 'fromB', 450);
  m.setMeasure(p, 'op:F7', 'width', 37);
  const s = m.derive(p).openings.find((o) => o.item.id === 'F7');
  assert.equal(s.s, 912 - 450 - 37);
});
t('closure check', () => {
  const p = seed();
  m.setMeasure(p, 'house', 'front', 911);
  m.setMeasure(p, 'op:F7', 'fromA', 400); m.setMeasure(p, 'op:F7', 'width', 36); m.setMeasure(p, 'op:F7', 'fromB', 475);
  const c = m.checks(p, 'op:F7')[0];
  assert.equal(c.diff, 0); assert.ok(c.ok);
});
t('status and lock', () => {
  const p = m.migrate(seed());
  const req = m.slots(p, 'op:B5').filter((s) => s.req).map((s) => s.key);
  assert.deepEqual(req.sort(), ['sill', 'width'], 'one window of each size: width and sill');
  for (const k of req) m.setMeasure(p, 'op:B5', k, m.val(m.getItem(p, 'op:B5').dims[k]));
  assert.equal(m.status(p, 'op:B5').state, 'complete');
  m.setLock(p, 'op:B5', true);
  assert.equal(m.status(p, 'op:B5').state, 'locked');
  assert.throws(() => m.setMeasure(p, 'op:B5', 'width', 30));
  // nothing required on the front door: plan sizes are fine for planning
  assert.equal(m.slots(p, 'op:F7').filter((s) => s.req).length, 0);
});
t('rooms and objects follow a measured house', () => {
  const p = seed();
  const fam = p.rooms.find((r) => r.id === 'fam');
  const before = m.roomGeom(p, fam).pts[0];
  const fp = p.objects.find((o) => o.name === 'Electric fireplace');
  const x0 = fp.x;
  m.setMeasure(p, 'house', 'back', 910); m.setMeasure(p, 'house', 'front', 910);
  const after = m.roomGeom(p, fam).pts[0];
  assert.equal(after[0] - before[0], -2);
  assert.equal(fp.x - x0, -2);
});
t('tracked object dims move it', () => {
  const p = seed();
  const o = p.objects.find((x) => x.name === 'Kitchen island');
  m.setMeasure(p, 'ob:' + o.id, 'w', 84);
  assert.equal(o.w, 84);
  m.setMeasure(p, 'ob:' + o.id, 'offL', 50);
  const rb = m.roomGeom(p, p.rooms.find((r) => r.id === 'kit')).bbox;
  assert.ok(Math.abs(m.objBox(o)[0] - rb[0] - 50) < 1e-9);
});
t('room closure', () => {
  const p = seed();
  const r = p.rooms.find((x) => x.id === 'pbr');
  r.edges.forEach((e, i) => m.setMeasure(p, 'rm:pbr', 'e' + i, m.val(r.dims['e' + i])));
  assert.ok(m.checks(p, 'rm:pbr')[0].ok);
});
t('windows appear on room walls', () => {
  const p = seed();
  const sc = m.derive(p);
  const liv = sc.rooms.find((r) => r.item.id === 'liv');
  const holes = liv.g.edges.flatMap((e) => m.holesOnEdge(sc, e, sc.M.ext));
  assert.ok(holes.filter((h) => h.ref.startsWith('op:F')).length >= 3, 'living room should show its front windows');
});
t('update: add object and plan change, never overwrite a measurement', () => {
  const p = seed();
  m.setMeasure(p, 'op:F7', 'width', 36.5);
  const upd = { schema: 'measureme-update/1', id: 'u-test', title: 'test', ops: [
    { op: 'add', collection: 'objects', item: { id: 'sofa1', name: 'Sofa', x: 300, y: 300, w: 84, d: 38, h: 34 } },
    { op: 'setPlan', ref: 'op:F7', key: 'width', plan: 30 },
    { op: 'measure', ref: 'op:F7', key: 'width', val: 30 },
  ] };
  assert.deepEqual(validateUpdate(upd), []);
  const r = applyUpdate(p, upd);
  assert.equal(p.objects.find((o) => o.id === 'sofa1').name, 'Sofa');
  assert.equal(m.getItem(p, 'op:F7').dims.width.val, 36.5);
  assert.equal(m.getItem(p, 'op:F7').dims.width.plan, 30);
  assert.equal(r.skipped.length, 1);
  assert.ok(p.appliedUpdates.includes('u-test'));
});

t('house: the ceiling height is the key measurement; walls and diagonals optional', () => {
  const p = m.migrate(seed());
  for (const k of ['back', 'right', 'front', 'left']) m.setMeasure(p, 'house', k, m.val(p.house.dims[k]));
  assert.equal(m.status(p, 'house').state, 'partial');
  m.setMeasure(p, 'house', 'ceilH', 107.75);
  assert.equal(m.status(p, 'house').state, 'complete');
  // every room with the plan ceiling follows it, and goes back when it is cleared
  assert.ok(p.rooms.every((r) => m.val(r.dims.h) === 107.75));
  m.clearMeasure(p, 'house', 'ceilH');
  assert.ok(p.rooms.every((r) => m.val(r.dims.h) === 108));
  m.setMeasure(p, 'house', 'sqA', 120.125);
  assert.ok(m.checks(p, 'house').some((c) => /Corner A/.test(c.label) && c.ok));
  m.setMeasure(p, 'house', 'sqB', 120.5);
  assert.ok(m.checks(p, 'house').some((c) => /Corner B/.test(c.label) && !c.ok));
});
t('migrate adds corner checks and rulers to an older project', () => {
  const p = seed(); delete p.house.dims.sqA; delete p.rulers;
  m.migrate(p);
  assert.equal(p.house.dims.sqA.plan, 120); assert.deepEqual(p.rulers, []);
});
const appOf = (p) => ({ p, scene: m.derive(p), ui: { objects: true }, room: null, dragTemp: null });
t('ruler snaps to an item corner and follows the item', () => {
  const p = seed();
  const isl = p.objects.find((o) => o.name === 'Kitchen island');
  let app = appOf(p);
  const corner = planPoint(app.scene, { ob: isl.id, fu: -0.5, fv: -0.5 });
  const res = snapPlan(app, [corner[0] + 1, corner[1] + 1], 3, null);
  assert.equal(res.an.ob, isl.id); assert.equal(res.an.fu, -0.5); assert.equal(res.an.fv, -0.5);
  p.rulers.push({ id: 'r1', kind: 'ruler', view: 'plan', ctx: null, pts: [res.an, { x: corner[0], y: corner[1] - 40 }] });
  assert.ok(Math.abs(rulerEnds(app, p.rulers[0]).len - 40) < 1e-9);
  isl.y += 10;
  app = appOf(p);
  assert.ok(Math.abs(rulerEnds(app, p.rulers[0]).len - 50) < 1e-9);
});
t('ruler end snaps perpendicular to a wall', () => {
  const p = seed();
  const app = appOf(p);
  const liv = app.scene.rooms.find((r) => r.item.id === 'liv').g;
  const from = [300, 300];
  const yFront = liv.bbox[3];
  const res = snapPlan(app, [303, yFront - 1], 3, { pt: from });
  assert.equal(res.kind, 'perp');
  assert.ok(Math.abs(res.pt[0] - 300) < 1e-6 && Math.abs(res.pt[1] - yFront) < 1e-6);
});
t('ruler keeps its last spot if its item is deleted', () => {
  const p = seed();
  const isl = p.objects.find((o) => o.name === 'Kitchen island');
  p.rulers.push({ id: 'r1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ ob: isl.id, fu: 0, fv: 0 }, { x: 0, y: 0 }] });
  refreshRulerCache(p, m.derive(p));
  const before = [isl.x, isl.y];
  p.objects = p.objects.filter((o) => o !== isl);
  const pt = planPoint(m.derive(p), p.rulers[0].pts[0]);
  assert.deepEqual(pt, before);
});
t('elevation ruler frame maps along-wall distance both ways', () => {
  const p = seed();
  const sc = m.derive(p);
  const F = elevFrame(sc, { wall: 'back' });
  assert.equal(F.X(0), sc.M.L); assert.equal(F.T(F.X(100)), 100);
  const R = elevFrame(sc, { room: 'liv', edge: 0 });
  assert.equal(R.T(R.X(12)), 12);
});

t('migrate turns old two-end rulers into point lists', () => {
  const p = seed();
  p.rulers = [{ id: 'old', kind: 'ruler', view: 'plan', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }];
  m.migrate(p);
  assert.equal(p.rulers[0].pts.length, 2); assert.equal(p.rulers[0].a, undefined);
});
t('span adds its legs', () => {
  const p = seed();
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 40 }] };
  p.rulers.push(r);
  const E = rulerEnds(appOf(p), r);
  assert.equal(E.legs.length, 2); assert.equal(E.total, 70); assert.equal(E.straight, 50);
});
t('calculation lists what to measure and turns verified when measured', () => {
  const p = seed();
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ hc: 'D' }, { op: 'F7', s: 's', q: 'out' }] };
  p.rulers.push(r);
  let A = analyzeRuler(p, r);
  assert.equal(A.basis, 'estimate');
  assert.deepEqual(A.needs.map((n) => n.ref + '|' + n.key), ['op:F7|fromA']);
  assert.equal(A.needs[0].altKey, 'fromB');
  m.setMeasure(p, 'op:F7', 'fromA', 400.5);
  A = analyzeRuler(p, r);
  assert.equal(A.basis, 'verified'); assert.equal(A.total, 400.5);
});
t('measuring from the other corner also satisfies it', () => {
  const p = seed();
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ hc: 'D' }, { op: 'F7', s: 's', q: 'out' }] };
  p.rulers.push(r);
  m.setMeasure(p, 'op:F7', 'fromB', 450); m.setMeasure(p, 'op:F7', 'width', 37);
  const A = analyzeRuler(p, r);
  assert.deepEqual(A.needs.map((n) => n.ref + '|' + n.key), ['house|front']);
});
t('a loose point makes it a sketch and is flagged', () => {
  const p = seed();
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ hc: 'A' }, { x: 100, y: 100 }, { hc: 'B' }] };
  p.rulers.push(r);
  const A = analyzeRuler(p, r);
  assert.equal(A.basis, 'sketch'); assert.deepEqual(A.loose, [1]); assert.deepEqual(A.legState, ['sketch', 'sketch']);
});
t('multi-leg span through a room depends on its walls', () => {
  const p = seed();
  const liv = p.rooms.find((x) => x.id === 'liv');
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [{ rm: 'liv', e: 0, f: 0 }, { rm: 'liv', e: 1, f: 0 }, { rm: 'liv', e: 2, f: 0 }] };
  p.rulers.push(r);
  const A = analyzeRuler(p, r);
  const keys = A.needs.filter((n) => n.ref === 'rm:liv').map((n) => n.key);
  assert.ok(keys.includes('e0') && keys.includes('e1'), 'needs both walls, got ' + keys);
  assert.equal(Math.round(A.total * 16) / 16, m.val(liv.dims.e0) + m.val(liv.dims.e1));
});
t('square-to-wall point stays square when the wall moves', () => {
  const p = seed();
  const app = appOf(p);
  const g = app.scene.rooms.find((x) => x.item.id === 'liv').g;
  const from = { pt: [g.bbox[0] + 40, g.bbox[1] + 50], an: { x: g.bbox[0] + 40, y: g.bbox[1] + 50 } };
  const res = snapPlan(app, [g.bbox[0] + 43, g.bbox[3] - 1], 3, from);
  assert.equal(res.kind, 'perp'); assert.ok(res.an.perp);
  const r = { id: 's1', kind: 'ruler', view: 'plan', ctx: null, pts: [from.an, res.an] };
  const before = rulerPts(m.derive(p), r);
  assert.ok(Math.abs(before[1][0] - before[0][0]) < 1e-6);
});
t('elevation point keeps per-axis ties (sill height)', () => {
  const p = seed();
  const app = appOf(p);
  const ctx = { wall: 'front' };
  const F = elevFrame(app.scene, ctx);
  const o = app.scene.openings.find((x) => x.item.id === 'F1' || (x.wall === 'front' && x.item.type === 'window'));
  const X = F.X((o.s + o.e) / 2);
  const a = snapElev(app, ctx, [X, 1], 3, null);
  assert.equal(a.an.za.k, 'floor');
  const b = snapElev(app, ctx, [X + 0.5, o.z0 - 1], 3, { pt: a.pt, an: a.an });
  assert.equal(b.an.za.k, 'hole'); assert.equal(b.an.za.side, 'b');
  const r = { id: 'e1', kind: 'ruler', view: 'elev', ctx, pts: [a.an, b.an] };
  p.rulers.push(r);
  const A = analyzeRuler(p, r);
  assert.ok(A.needs.some((n) => n.ref === o.ref && n.key === 'sill'), 'sill should be needed');
  assert.equal(A.loose.length, 0);
});
t('built-in keeps its measured gap when the room wall moves', () => {
  const p = seed();
  const o = p.objects.find((x) => x.name === 'Kitchen island');
  m.setMeasure(p, 'ob:' + o.id, 'offL', 50);
  const kit = p.rooms.find((r) => r.id === 'kit');
  const rb = () => m.roomGeom(p, kit).bbox;
  m.setMeasure(p, 'house', 'back', 908); m.setMeasure(p, 'house', 'front', 908);
  assert.ok(Math.abs(m.objBox(o)[0] - rb()[0] - 50) < 1e-9);
});
t('update adds a span ruler from points', () => {
  const p = seed();
  const upd = { schema: 'measureme-update/1', id: 'u-r', title: 't', ops: [
    { op: 'add', collection: 'rulers', item: { id: 'sp1', name: 'Path', pts: [{ hc: 'A' }, { hc: 'B' }, { hc: 'C' }] } },
    { op: 'add', collection: 'rulers', item: { id: 'old1', a: { hc: 'A' }, b: { hc: 'D' } } },
  ] };
  const res = applyUpdate(p, upd);
  assert.equal(res.skipped.length, 0);
  assert.equal(p.rulers.find((r) => r.id === 'sp1').pts.length, 3);
  assert.equal(p.rulers.find((r) => r.id === 'old1').pts.length, 2);
});

t('covering sizes: inside opening and outside of casing', () => {
  const p = m.migrate(seed());
  const w = m.coverSizes(p, m.getItem(p, 'op:F1'));
  assert.deepEqual(w.inside, [36, 80]); assert.deepEqual(w.outside, [40, 85.5]);
  const d = m.coverSizes(p, m.getItem(p, 'op:F7'));
  assert.deepEqual(d.outside, [40, 83.5]);
});
t('covering sizes follow a measured window and the trim spec', () => {
  const p = m.migrate(seed());
  m.setMeasure(p, 'op:F1', 'width', 36.25);
  assert.equal(m.getItem(p, 'op:F1').dims.inW.plan, 40.25);
  m.setMeasure(p, 'house', 'caseW', 2.25);
  assert.equal(m.getItem(p, 'op:F1').dims.inW.plan, 40.75);
});
t('furniture stops at the baseboard, built-ins at the wall', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const g = sc.rooms.find((r) => r.item.id === 'liv').g;
  const sofa = m.newObject(p, { id: 'sofa', x: 300, y: g.bbox[3] - 20, w: 80, d: 36, rot: 0 });
  const res = m.snapObject(p, sc, sofa, 300, g.bbox[3] - 18 - 1);
  assert.equal(res.y + 18, g.bbox[3] - 0.5);
  const res2 = m.snapObject(p, sc, Object.assign({}, sofa, { track: true }), 300, g.bbox[3] - 18 - 1);
  assert.equal(res2.y + 18, g.bbox[3]);
});
t('update keeps owner names, positions and measured shapes', () => {
  const p = seed();
  p.objects.find((o) => o.id === 'fx6').name = 'My washer';
  p.objects.find((o) => o.id === 'fx6').x += 4;
  m.setMeasure(p, 'rm:den', 'e0', 128.5);
  const den0 = JSON.stringify(p.rooms.find((r) => r.id === 'den').edges);
  const upd = { schema: 'measureme-update/1', id: 'u-w', title: 't', ops: [
    { op: 'update', ref: 'ob:fx6', set: { name: 'Washer 2', x: 1, y: 1 }, when: { name: 'Washer', x: 860.5, y: 103 } },
    { op: 'update', ref: 'rm:den', set: { edges: [] } },
    { op: 'add', collection: 'rooms', replace: true, item: { id: 'den', name: 'Den', anchor: { c: 'D', dx: 0, dy: 0 }, edges: [], dims: {} } },
  ] };
  const r = applyUpdate(p, upd);
  const w = p.objects.find((o) => o.id === 'fx6');
  assert.equal(w.name, 'My washer'); assert.equal(w.x, 864.5);
  assert.equal(JSON.stringify(p.rooms.find((rr) => rr.id === 'den').edges), den0);
  assert.equal(r.skipped.length, 3);
});
t('a reshaped room does not drag items the update placed', () => {
  const p = seed();
  const kit = p.rooms.find((r) => r.id === 'kit');
  const upd = { schema: 'measureme-update/1', id: 'u-k', title: 't', ops: [
    { op: 'update', ref: 'rm:kit', set: { anchor: Object.assign({}, kit.anchor, { dx: kit.anchor.dx - 10 }) } },
    { op: 'update', ref: 'ob:fx1', set: { x: 300, y: 100 } },
  ] };
  applyUpdate(p, upd);
  const isl = p.objects.find((o) => o.id === 'fx1');
  assert.equal(isl.x, 300); assert.equal(isl.y, 100);
});

t('calculations use tape values where there are some and plan values for the rest', () => {
  const p = seed();
  const r = { id: 'mx', kind: 'ruler', view: 'plan', ctx: null, pts: [{ hc: 'D' }, { op: 'F7', s: 's', q: 'out' }, { op: 'F7', s: 'e', q: 'out' }] };
  p.rulers.push(r);
  let A = analyzeRuler(p, r);
  assert.equal(A.basis, 'estimate'); assert.equal(A.total, 398.5 + 36);
  // measured from the other corner: the near edge comes from 912 - fromB - width
  m.setMeasure(p, 'op:F7', 'fromB', 476); m.setMeasure(p, 'op:F7', 'width', 36.5);
  A = analyzeRuler(p, r);
  assert.equal(A.base[0], 912 - 476 - 36.5); assert.equal(A.base[1], 36.5);
  assert.deepEqual(A.legState, ['est', 'ok']);
  assert.deepEqual(A.needs.map((d) => d.ref + '|' + d.key), ['house|front']);
  m.setMeasure(p, 'house', 'front', 911.75);
  A = analyzeRuler(p, r);
  assert.equal(A.basis, 'verified'); assert.equal(A.base[0], 911.75 - 476 - 36.5);
});
t('an unrelated measurement keeps a ruler\'s analysis, a related one refreshes it', () => {
  const p = m.migrate(seed());
  const r = { id: 'ck', kind: 'ruler', view: 'plan', ctx: null, pts: [{ hc: 'D' }, { op: 'F7', s: 's', q: 'out' }] };
  p.rulers.push(r);
  const A1 = analyzeRuler(p, r);
  m.setMeasure(p, 'op:B3', 'width', 96.25);
  assert.equal(analyzeRuler(p, r), A1);
  m.setMeasure(p, 'op:F7', 'fromA', 399);
  const A2 = analyzeRuler(p, r);
  assert.notEqual(A2, A1); assert.equal(A2.basis, 'verified'); assert.equal(A2.total, 399);
});

/* ---------- lists ---------- */
const lp = () => { const p = { rooms: [{ id: 'kit', name: 'Kitchen' }, { id: 'liv', name: 'Living room' }], lists: [] }; return p; };
const texts = (p, parent, space) => L.kids(p, parent, space).map((x) => x.text);
t('lists: insert in order, after a sibling, and under a parent', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'A' }, { space: 'kit' });
  const c = L.insertItem(p, { text: 'C' }, { space: 'kit' });
  L.insertItem(p, { text: 'B' }, { space: 'kit', after: a.id });
  assert.deepEqual(texts(p, null, 'kit'), ['A', 'B', 'C']);
  const s1 = L.insertItem(p, { text: 'step 1' }, { parent: c.id });
  assert.equal(s1.space, 'kit'); assert.equal(s1.parent, c.id);
  assert.deepEqual(L.kids(p, null, 'kit').map((x) => x.order), [1, 2, 3]);
});
t('lists: indent nests under the line above, outdent puts it back after its parent', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'A' }, { space: 'house' });
  const b = L.insertItem(p, { text: 'B' }, { space: 'house' });
  const c = L.insertItem(p, { text: 'C' }, { space: 'house' });
  assert.equal(L.indent(p, a.id), false);
  assert.ok(L.indent(p, b.id)); assert.ok(L.indent(p, c.id));
  assert.deepEqual(texts(p, a.id), ['B', 'C']); assert.deepEqual(texts(p, null, 'house'), ['A']);
  assert.ok(L.indent(p, c.id)); // under B now
  assert.deepEqual(texts(p, b.id), ['C']);
  assert.ok(L.outdent(p, c.id));
  assert.deepEqual(texts(p, a.id), ['B', 'C']);
  assert.ok(L.outdent(p, b.id));
  assert.deepEqual(texts(p, null, 'house'), ['A', 'B']); assert.deepEqual(texts(p, a.id), ['C']);
  assert.equal(L.outdent(p, a.id), false);
});
t('lists: move up and down within siblings only', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'A' }, { space: 'house' });
  const b = L.insertItem(p, { text: 'B' }, { space: 'house' });
  assert.equal(L.move(p, a.id, -1), false);
  assert.ok(L.move(p, b.id, -1));
  assert.deepEqual(texts(p, null, 'house'), ['B', 'A']);
  assert.equal(L.move(p, a.id, 1), false);
});
t('lists: checking a project checks its steps; progress and stats', () => {
  const p = lp();
  const pr = L.insertItem(p, { text: 'Paint' }, { space: 'liv' });
  const s1 = L.insertItem(p, { text: 'Tape' }, { parent: pr.id });
  L.insertItem(p, { text: 'Prime' }, { parent: pr.id });
  L.insertItem(p, { text: 'Brushes', tag: 'buy', qty: 3, cost: 12.5 }, { parent: s1.id });
  L.insertItem(p, { text: 'Rug', tag: 'buy' }, { space: 'liv' });
  assert.deepEqual(L.progress(p, pr.id), { done: 0, total: 3 });
  L.setDone(p, s1.id, true);
  assert.deepEqual(L.progress(p, pr.id), { done: 2, total: 3 });
  let st = L.spaceStats(p, 'liv');
  assert.equal(st.total, 5); assert.equal(st.buy, 1); assert.equal(st.cost, 0);
  L.setDone(p, s1.id, false); L.byId(p, L.descendants(p, s1.id)[0].id).done = false;
  st = L.spaceStats(p, 'liv');
  assert.equal(st.buy, 2); assert.equal(st.cost, 37.5); assert.equal(st.priced, 1);
  L.setDone(p, pr.id, true);
  assert.ok(L.descendants(p, pr.id).every((x) => x.done));
});
t('lists: move to another space takes the steps along; remove takes them too', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'Shelves' }, { space: 'house' });
  const s = L.insertItem(p, { text: 'Brackets' }, { parent: a.id });
  L.insertItem(p, { text: 'Screws' }, { parent: s.id });
  assert.ok(L.moveToSpace(p, s.id, 'kit'));
  assert.equal(L.byId(p, s.id).parent, null);
  assert.ok(L.descendants(p, s.id).every((x) => x.space === 'kit'));
  assert.deepEqual(texts(p, null, 'kit'), ['Brackets']);
  const gone = L.removeItem(p, s.id);
  assert.equal(gone.length, 2); assert.equal(p.lists.length, 1);
});
t('lists: duplicate copies steps unchecked with new ids', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'Install blinds', images: ['m1'], links: [{ url: 'https://x.com/b', title: 'B' }] }, { space: 'liv' });
  L.insertItem(p, { text: 'Measure', done: true }, { parent: a.id });
  const c = L.duplicate(p, a.id);
  assert.notEqual(c.id, a.id); assert.deepEqual(c.images, ['m1']); assert.equal(c.links[0].url, 'https://x.com/b');
  const ck = L.kids(p, c.id);
  assert.equal(ck.length, 1); assert.equal(ck[0].done, false); assert.notEqual(ck[0].id, L.kids(p, a.id)[0].id);
  assert.deepEqual(texts(p, null, 'liv'), ['Install blinds', 'Install blinds']);
});
t('lists: merge adds new lines, keeps the newer edit, fixes orphans and unknown spaces', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'Mine' }, { space: 'kit' });
  a.updated = '2026-01-02T00:00:00Z';
  const inc = [
    { id: a.id, text: 'Older copy', space: 'kit', updated: '2026-01-01T00:00:00Z' },
    { id: 'n-new', text: 'From phone', space: 'liv', updated: '2026-01-03T00:00:00Z', images: ['m9'] },
    { id: 'n-kid', text: 'Lost step', space: 'liv', parent: 'n-missing' },
    { id: 'n-gar', text: 'Garage', space: 'garage' },
    { text: 'no id' },
  ];
  const r = L.mergeLists(p, inc);
  assert.deepEqual(r, { added: 3, updated: 0 });
  assert.equal(L.byId(p, a.id).text, 'Mine');
  assert.equal(L.byId(p, 'n-kid').parent, null);
  assert.equal(L.byId(p, 'n-gar').space, 'house');
  const r2 = L.mergeLists(p, [{ id: a.id, text: 'Newer', space: 'kit', updated: '2026-02-01T00:00:00Z' }]);
  assert.deepEqual(r2, { added: 0, updated: 1 });
  assert.equal(L.byId(p, a.id).text, 'Newer');
  assert.deepEqual([...L.mediaIds(p.lists)], ['m9']);
});
t('lists: links are web, mail or phone only', () => {
  assert.equal(L.normalizeUrl('homedepot.com/p/1'), 'https://homedepot.com/p/1');
  assert.equal(L.normalizeUrl('http://a.b/c?d=1'), 'http://a.b/c?d=1');
  assert.equal(L.normalizeUrl('mailto:a@b.com'), 'mailto:a@b.com');
  assert.equal(L.normalizeUrl('javascript:alert(1)'), null);
  assert.equal(L.normalizeUrl('data:text/html,hi'), null);
  assert.equal(L.normalizeUrl(''), null);
  assert.equal(L.makeItem({ links: [{ url: 'javascript:x' }, { url: 'ikea.com' }] }).links.length, 1);
  assert.equal(L.linkLabel({ url: 'https://www.ikea.com/us/en/p/kallax' }), 'ikea.com/us/en/p/kallax');
});
t('lists: plain text copy', () => {
  const p = lp();
  const a = L.insertItem(p, { text: 'Paint', tag: 'project' }, { space: 'kit' });
  L.insertItem(p, { text: 'Brushes', tag: 'buy', qty: 2, cost: 9, links: [{ url: 'https://x.com', title: 'Shop' }] }, { parent: a.id });
  L.setDone(p, L.kids(p, a.id)[0].id, true);
  assert.equal(L.listsText(p, ['house', 'kit']), 'KITCHEN\n[ ] Paint (Project)\n  [x] Brushes (To buy ×2 $9)\n    Shop: https://x.com/');
});
t('update adds list lines with steps and skips repeats', () => {
  const p = seed();
  const kit = p.rooms.find((r) => /kitchen/i.test(r.name)).id;
  const u = { schema: 'measureme-update/1', id: 'lists-1', ops: [
    { op: 'add', collection: 'lists', item: { id: 'n-pantry', space: kit, text: 'Pantry shelves', tag: 'project', links: [{ url: 'ikea.com/x' }] } },
    { op: 'add', collection: 'lists', item: { id: 'n-p1', parent: 'n-pantry', text: 'Buy brackets', tag: 'buy', qty: 6, cost: 4.5 } },
    { op: 'add', collection: 'lists', item: { space: 'nowhere', text: 'Somewhere else' } },
    { op: 'add', collection: 'lists', item: { id: 'n-x', parent: 'n-none', text: 'Orphan' } },
    { op: 'update', ref: 'li:n-p1', set: { done: true } },
  ] };
  assert.deepEqual(validateUpdate(u), []);
  const r = applyUpdate(p, u);
  assert.equal(L.byId(p, 'n-p1').parent, 'n-pantry'); assert.equal(L.byId(p, 'n-p1').space, kit);
  assert.equal(L.byId(p, 'n-p1').done, true);
  assert.equal(L.byId(p, 'n-pantry').links[0].url, 'https://ikea.com/x');
  assert.equal(p.lists.find((x) => x.text === 'Somewhere else').space, 'house');
  assert.equal(r.skipped.length, 1);
  const r2 = applyUpdate(p, Object.assign({}, u, { id: 'lists-2', ops: u.ops.slice(0, 2) }));
  assert.equal(r2.skipped.length, 2); assert.equal(p.lists.length, 3);
  assert.deepEqual(validateUpdate({ schema: 'measureme-update/1', id: 'x', ops: [{ op: 'add', collection: 'lists', item: {} }] }).length, 1);
  const r3 = applyUpdate(p, { schema: 'measureme-update/1', id: 'lists-3', ops: [{ op: 'remove', ref: 'li:n-pantry' }] });
  assert.equal(r3.applied.length, 1); assert.equal(p.lists.length, 1);
});
t('migrate gives old projects an empty list', () => {
  const p = seed(); delete p.lists;
  m.migrate(p);
  assert.deepEqual(p.lists, []);
});

/* ---------- where to measure, copy sizes, 3D rulers ---------- */
t('every measurement has a place to show it', () => {
  const p = m.migrate(seed());
  const app = { p, scene: m.derive(p), room: null, view: 'plan', ui: { elevEdge: 0 } };
  const refs = ['house', ...p.openings.map((o) => 'op:' + o.id), ...p.rooms.map((r) => 'rm:' + r.id), ...p.rooms.flatMap((r) => (r.features || []).map((f) => 'ft:' + f.id)), ...p.objects.filter((o) => o.track).map((o) => 'ob:' + o.id)];
  let n = 0;
  for (const ref of refs) for (const s of m.slots(p, ref)) {
    const g = measureGuide(app, ref, s.key);
    assert.ok(g, `${ref} ${s.key}`);
    for (const l of g.lines) for (const q of l) assert.ok(q.every(Number.isFinite));
    n++;
  }
  assert.ok(n > 500);
  // a window's width is along its wall, from edge to edge; its sill is a height on a wall seen from inside
  const o = app.scene.openings.find((x) => x.item.id === 'F3');
  const w = measureGuide(app, 'op:F3', 'width');
  assert.equal(w.view, 'plan'); assert.ok(near(m.dist(w.lines[0][0], w.lines[0][1]), o.w));
  const sill = measureGuide(app, 'op:F3', 'sill');
  assert.equal(sill.view, 'elev'); assert.ok(sill.ctx.room); assert.ok(near(sill.lines[0][1][1] - sill.lines[0][0][1], o.z0));
  // on the outside elevation of its wall, the width is drawn there instead
  const we = measureGuide(app, 'op:F3', 'width', { wall: o.wall });
  assert.equal(we.view, 'elev'); assert.ok(near(Math.abs(we.lines[0][1][0] - we.lines[0][0][0]), o.w));
  // a room wall is its own edge
  const r = app.scene.rooms.find((x) => x.item.id === 'kit');
  assert.ok(near(m.dist(...measureGuide(app, 'rm:kit', 'e1').lines[0]), r.g.edges[1].len));
});
t('copy sizes from the same window measured elsewhere', () => {
  const p = m.migrate(seed());
  m.setMeasure(p, 'op:F2', 'width', 35.5); m.setMeasure(p, 'op:F4', 'width', 35.5); m.setMeasure(p, 'op:L2', 'width', 29.75);
  m.setMeasure(p, 'op:B1', 'width', 36);
  const g = m.copySuggestions(p, 'op:F3', 'width');
  assert.equal(g[0].v, 35.5); assert.deepEqual(g[0].names.sort(), ['F2', 'F4']);
  assert.ok(!g.some((x) => x.names.includes('B4'))); // sliders are a different type
  const sk = m.sameKind(p, 'op:F3');
  assert.ok(sk.every((c) => c.it.type === 'window'));
  assert.ok(sk[0].score >= sk[sk.length - 1].score);
  assert.deepEqual(m.sizeKeys(p, 'rm:kit'), ['h']);
  assert.ok(!m.sizeKeys(p, 'op:F3').includes('fromA'));
  // ceiling heights of other rooms
  m.setMeasure(p, 'rm:liv', 'h', 96);
  assert.equal(m.copySuggestions(p, 'rm:kit', 'h')[0].v, 96);
});
t('3D ruler: floor corner to ceiling corner follows the room', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const r = sc.rooms.find((x) => x.item.id === 'liv');
  const a = { rm: 'liv', e: 0, f: 0, za: { k: 'floor' } }, b = { rm: 'liv', e: 0, f: 0, za: { k: 'ceil', rm: 'liv' } };
  const H = m.val(r.item.dims.h);
  assert.deepEqual(point3(sc, b).map((v) => Math.round(v * 16) / 16), [...r.g.pts[0], H].map((v) => Math.round(v * 16) / 16));
  p.rulers.push({ id: 'r3', kind: 'ruler', name: '', view: '3d', ctx: null, pts: [a, b], hidden: false });
  const ru = m.getItem(p, 'ru:r3');
  assert.ok(near(legsOf(rulerPts(sc, ru))[0].len, H));
  let A = analyzeRuler(p, ru);
  assert.equal(A.basis, 'estimate');
  assert.ok(A.needs.some((n) => n.ref === 'rm:liv' && n.key === 'h'));
  m.setMeasure(p, 'rm:liv', 'h', 97);
  A = analyzeRuler(p, ru);
  assert.ok(near(A.total, 97));
  assert.ok(!A.needs.some((n) => n.key === 'h'));
  // across the room: walls count too
  ru.pts[1] = { rm: 'liv', e: 1, f: 1, za: { k: 'floor' } };
  A = analyzeRuler(p, ru);
  assert.ok(A.needs.some((n) => n.ref === 'rm:liv' && /^e\d/.test(n.key)));
  assert.match(describeAnchor(p, { rm: 'liv', e: 0, f: 0, za: { k: 'ceil', rm: 'liv' } }), /ceiling/);
  // a loose height with no attachment is flagged
  ru.pts[1] = { x: 300, y: 250, z: 40 };
  A = analyzeRuler(p, ru);
  assert.equal(A.basis, 'sketch');
});
t('3D ruler on an item top and a window bottom', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const o = p.objects.find((x) => x.id === 'fx1');
  const top = point3(sc, { ob: 'fx1', fu: 0.5, fv: 0.5, za: { k: 'obj', ob: 'fx1', side: 't' } });
  assert.ok(near(top[2], (o.z || 0) + o.h));
  const win = sc.openings.find((x) => x.item.id === 'F3');
  assert.ok(near(point3(sc, { op: 'F3', s: 's', q: 'in', za: { k: 'hole', ref: 'op:F3', side: 'b' } })[2], win.z0));
});

t('gaps around an item: nearest wall or item each way, at overlapping heights', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const r = sc.rooms.find((x) => x.item.id === 'liv'), bb = r.g.bbox;
  const sofa = { id: 'sofa1', kind: 'object', name: 'Sofa', room: 'liv', x: 300, y: 300, z: 0, w: 84, d: 38, h: 34, rot: 0 };
  const cl = m.clearances(p, sc, sofa);
  const F = cl.find((c) => c.dir === 'F');
  assert.ok(near(F.gap, bb[3] - (300 + 19)), 'front gap to the front wall face');
  assert.equal(F.target.kind, 'wall');
  assert.ok(near(m.dist(F.from, F.to), F.gap));
  // turned 90 degrees, its own front faces the other way
  const turned = m.clearances(p, sc, Object.assign({}, sofa, { rot: 90 }));
  assert.ok(turned.find((c) => c.dir === 'F').n[0] < -0.99);
  // a rug never blocks, an upper cabinet does not block a floor item under it
  const rug = { id: 'rug', kind: 'object', name: 'Rug', x: 300, y: 300, z: 0, w: 96, d: 60, h: 0.5, rot: 0 };
  sc.objects.push({ item: rug, ref: 'ob:rug', corners: m.objCorners(rug), box: m.objBox(rug) });
  const up = { id: 'up', kind: 'object', name: 'Upper', x: 300, y: 330, z: 54, w: 30, d: 12, h: 30, rot: 0 };
  sc.objects.push({ item: up, ref: 'ob:up', corners: m.objCorners(up), box: m.objBox(up) });
  assert.ok(near(m.clearances(p, sc, sofa).find((c) => c.dir === 'F').gap, F.gap));
  // a chair in front of it does
  const chair = { id: 'ch', kind: 'object', name: 'Chair', x: 300, y: 340, z: 0, w: 30, d: 20, h: 32, rot: 0 };
  sc.objects.push({ item: chair, ref: 'ob:ch', corners: m.objCorners(chair), box: m.objBox(chair) });
  const F2 = m.clearances(p, sc, sofa).find((c) => c.dir === 'F');
  assert.equal(F2.target.name, 'Chair'); assert.ok(near(F2.gap, 330 - 319));
  assert.equal(m.wallStop(p, sofa), m.trimSpec(p).bt);
});

/* ---------- importing: add, never overwrite, never duplicate, undo ---------- */
t('merge import adds what is new and changes nothing that is here', () => {
  const mine = m.migrate(seed()), theirs = m.migrate(seed());
  m.setMeasure(mine, 'op:F2', 'width', 35.5);
  m.setMeasure(theirs, 'op:F2', 'width', 36); // a different value: mine is kept
  m.setMeasure(theirs, 'op:F3', 'width', 35.25); // not measured here: filled in
  mine.objects[0].name = 'My island';
  theirs.objects.push({ id: 'sofa1', kind: 'object', name: 'Sofa', room: 'liv', x: 300, y: 300, z: 0, w: 84, d: 38, h: 34, rot: 0, track: false, dims: null });
  theirs.objects.push({ id: 'sofa1-copy', kind: 'object', name: 'sofa', room: 'liv', x: 300.4, y: 300, z: 0, w: 84, d: 38, h: 34, rot: 0, track: false, dims: null }); // same sofa twice
  theirs.lists = [{ id: 'n1', space: 'kit', text: 'Pantry', order: 1 }, { id: 'n2', parent: 'n1', text: 'Brackets', order: 1 }, { id: 'n3', space: 'kit', text: 'pantry ', order: 2 }];
  const n0 = mine.objects.length;
  const rc = mergeProject(mine, theirs);
  assert.equal(m.getItem(mine, 'op:F2').dims.width.val, 35.5);
  assert.equal(m.getItem(mine, 'op:F3').dims.width.val, 35.25);
  assert.equal(mine.objects[0].name, 'My island');
  assert.equal(mine.objects.length, n0 + 1);
  assert.deepEqual(rc.objects, ['sofa1']);
  assert.equal(mine.lists.length, 2);
  assert.equal(rc.dup, 2);
  // importing the same file again adds nothing
  const rc2 = mergeProject(mine, theirs);
  assert.equal(receiptCount(rc2), 0); assert.equal(rc2.dims.length, 0);
  // undo takes out what it added, and keeps a measurement changed since
  m.setMeasure(mine, 'op:F3', 'width', 35.3125);
  const u = undoMerge(mine, rc);
  assert.equal(mine.objects.length, n0);
  assert.equal(mine.lists.length, 0);
  assert.equal(m.getItem(mine, 'op:F3').dims.width.val, 35.3125);
  assert.equal(u.kept, 1);
});
t('list import attaches steps under a line that is already here', () => {
  const p = m.migrate(seed());
  p.lists = [{ id: 'a', space: 'kit', parent: null, order: 1, text: 'Pantry shelves', done: true, images: [], links: [] }];
  const r = mergeListLines(p, [{ id: 'x', space: 'kit', text: 'Pantry Shelves' }, { id: 'y', parent: 'x', text: 'Buy brackets' }, { id: 'y2', parent: 'x', text: 'buy brackets' }]);
  assert.equal(r.added.length, 1); assert.equal(r.dup, 2);
  assert.equal(p.lists.find((q) => q.text === 'Buy brackets').parent, 'a');
  assert.equal(p.lists.find((q) => q.id === 'a').done, true);
});

/* ---------- electrical ---------- */
t('electrical: the sheet arrives with devices, circuits and switch legs', () => {
  const p = m.migrate(seed());
  const devs = p.objects.filter(E.isDevice);
  assert.ok(devs.length > 150, 'devices from the sheet');
  assert.ok(p.circuits.length >= 20, 'circuits');
  assert.ok(devs.every((o) => o.pinned), 'devices start pinned');
  assert.ok(devs.every((o) => !o.circuit || E.circuitById(p, o.circuit)), 'every circuit number has a circuit');
  assert.ok(devs.some((o) => o.dev === 'panel'));
  assert.ok(devs.filter((o) => o.dev === 'register').length >= 6, 'floor registers');
  // wall devices sit on a wall face, facing into their room
  const sc = m.derive(p);
  for (const o of devs.filter((d) => d.mount === 'wall')) {
    const sn = E.snapDevice(sc, o, o.x, o.y);
    assert.ok(Math.hypot(sn.x - o.x, sn.y - o.y) < 0.6, `${o.id} on its wall`);
  }
  const sw = devs.find((o) => o.id === 'el-pbr-switch3-1');
  assert.ok(sw.controls.includes('el-pbr-fanlight-1'));
  // devices never block furniture or count as its neighbors
  assert.equal(m.physical(devs[0]), false);
  assert.equal(new Set(p.appliedUpdates).has('2026-12-06-electrical'), true);
});
t('electrical: built-in items start pinned, items made here do not', () => {
  const p = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url)));
  for (const o of p.objects) delete o.pinned;
  p.objects.push(Object.assign(m.newObject(p, { name: 'Sofa', x: 300, y: 300 }), { pinned: undefined }));
  m.migrate(p);
  assert.equal(p.objects.find((o) => o.id === 'kit-island-top').pinned, true);
  assert.equal(p.objects.find((o) => o.id === 'fx1').pinned, true);
  assert.equal(p.objects[p.objects.length - 1].pinned, false);
  assert.equal(m.newObject(p, {}).pinned, false);
  // a pinned item can still be measured
  const fx = p.objects.find((o) => o.id === 'fx1');
  m.setMeasure(p, 'ob:fx1', 'w', fx.w);
  assert.equal(fx.dims.w.val, fx.w);
});
t('electrical: loads, voltage drop and wire size', () => {
  const v = E.voltDrop({ amps: 16, feet: 50, awg: 12, volts: 120 });
  assert.ok(near(v.v, (2 * 50 * 16 * 1.98) / 1000));
  assert.ok(v.ok);
  assert.equal(E.voltDrop({ amps: 16, feet: 150, awg: 12 }).ok, false);
  assert.equal(E.minAWG(15), 14); assert.equal(E.minAWG(20), 12); assert.equal(E.minAWG(30), 10); assert.equal(E.minAWG(50), 6);
  const p = m.migrate(seed());
  const c = E.circuitById(p, '15');
  const L = E.circuitLoad(p, c);
  assert.equal(L.va, 4500);
  assert.ok(near(L.pct, 4500 / 7200));
  assert.equal(L.over, false);
  const c24 = E.circuitById(p, '24');
  assert.ok(E.circuitLoad(p, c24).outlets >= 10);
  const run = E.runEstimate(p, c24);
  assert.ok(run.feet > 50 && run.order.length === E.devicesOn(p, '24').length);
  const D = E.houseDemand(p, 2070);
  assert.ok(D.demand > 10000 && D.amps240 < 200);
});
t('electrical: circuits come in with updates and merges, and keep what was checked at the panel', () => {
  const p = m.migrate(seed());
  p.circuits.find((c) => c.id === '6').confirmed = true;
  const r = applyUpdate(p, { schema: 'measureme-update/1', id: 'u-c', title: 't', ops: [
    { op: 'add', collection: 'circuits', item: { id: '40', name: 'Shop', amps: 20 } },
    { op: 'update', ref: 'ci:6', set: { amps: 15 } },
    { op: 'add', collection: 'objects', item: E.deviceInit('recept', { id: 'shop-r1', circuit: '40', x: 800, y: 200 }) },
  ] });
  assert.equal(E.circuitById(p, '40').volts, 120);
  assert.equal(E.circuitById(p, '6').amps, 20, 'checked at the panel: kept');
  assert.ok(r.skipped.some((x) => /confirmed/.test(x)));
  assert.equal(p.objects.find((o) => o.id === 'shop-r1').pinned, true);
  const q = m.migrate(seed());
  const rc = mergeProject(q, JSON.parse(JSON.stringify(p)));
  assert.deepEqual(rc.circuits, ['40']);
  assert.ok(rc.objects.includes('shop-r1'));
  undoMerge(q, rc);
  assert.equal(E.circuitById(q, '40'), null);
});
t('electrical: devices snap to the nearest wall and face out from it', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const g = sc.rooms.find((r) => r.item.id === 'liv').g;
  const o = E.deviceInit('recept', { x: 300, y: 300 });
  const sn = E.snapDevice(sc, o, g.bbox[0] + 5, 260);
  assert.ok(near(sn.x, g.bbox[0] + o.d / 2));
  assert.equal(sn.room, 'liv');
  assert.equal(sn.rot, 270);
  const out = E.snapDevice(sc, E.deviceInit('extlight', {}), 450, 350);
  assert.ok(out.y > sc.M.D);
  assert.equal(out.rot, 0);
  assert.equal(out.room, null);
});
t('electrical: wall receptacles sit under the windows, clear of doors and windows', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const z = E.outletHeight(p);
  assert.ok(z + E.DEV.recept.h < 16 - m.trimSpec(p).cw, 'plate top under the casing of a 16 in sill');
  for (const o of p.objects.filter(E.isStandardOutlet)) if (o.dev === 'recept') assert.equal(o.z, z, o.id);
  // nothing standing in a doorway or across a window
  for (const o of p.objects.filter((x) => E.isDevice(x) && (x.mount === 'wall' || x.mount === 'ext') && !['extlight', 'return'].includes(x.dev))) {
    const c = E.clearOpenings(p, sc, o);
    assert.equal(c.moved, false, `${o.id} sits in ${c.past}`);
  }
  // outdoor lights: one each side of every outside door
  for (const d of sc.openings.filter((op) => op.item.type !== 'window')) {
    const along = d.wall === 'back' || d.wall === 'front' ? 'x' : 'y';
    const ls = p.objects.filter((o) => o.dev === 'extlight' && Math.abs(o[along] - (d.s + d.e) / 2) < 70 && (d.wall === 'back' ? o.y < 0 : d.wall === 'front' ? o.y > sc.M.D : d.wall === 'left' ? o.x < 0 : o.x > sc.M.L));
    assert.equal(ls.length, 2, d.item.id);
    assert.ok(ls.some((o) => o[along] < d.s) && ls.some((o) => o[along] > d.e), `${d.item.id}: a light each side`);
  }
  // one height for all of them
  p.settings.outletZ = 12;
  assert.equal(E.outletHeight(p), 12);
});
t('electrical: the Lights chip hides lights and ceiling devices only', () => {
  const p = m.migrate(seed());
  const by = (dev) => p.objects.find((o) => o.dev === dev);
  p.settings.showDevices = true; p.settings.showLights = false;
  assert.equal(E.deviceShown(p, by('light')), false);
  assert.equal(E.deviceShown(p, by('smoke')), false);
  assert.equal(E.deviceShown(p, by('extlight')), false);
  assert.equal(E.deviceShown(p, by('recept')), true);
  assert.equal(E.deviceShown(p, by('switch')), true);
  assert.equal(E.deviceShown(p, by('register')), true);
  assert.equal(E.deviceShown(p, by('light'), { sel: 'ob:' + by('light').id }), true, 'a picked light still shows');
  p.settings.showDevices = false;
  assert.equal(E.deviceShown(p, by('recept')), false);
  assert.equal(E.deviceShown(p, by('recept'), { elec: true }), true);
});
t('electrical: the panel lays out breakers, moves them, and lights up what an item is tied to', () => {
  const p = m.migrate(seed());
  const L = E.panelLayout(p);
  assert.equal(L.spaces % 2, 0);
  const one = L.at.get('1');
  assert.deepEqual([one.slot, one.poles], [1, 2], '2-pole at its own number');
  assert.notEqual(L.at.get('3').slot, 3, 'circuit 3 cannot sit under the 2-pole');
  const used = [...L.used.keys()];
  assert.equal(used.length, new Set(used).size);
  // move circuit 24 to an empty space; then swap it with 25
  const free = [...Array(L.spaces)].map((_, i) => i + 1).find((s) => !L.used.has(s));
  assert.equal(E.moveBreaker(p, '24', free), true);
  assert.equal(E.panelLayout(p).at.get('24').slot, free);
  const s25 = E.panelLayout(p).at.get('25').slot;
  assert.equal(E.moveBreaker(p, '24', s25), true);
  assert.equal(E.panelLayout(p).at.get('25').slot, free);
  assert.equal(E.moveBreaker(p, '14', s25), false, 'a 2-pole will not swap with a 1-pole');
  // what lights up
  const sw = p.objects.find((o) => o.id === 'el-ent-switch-1');
  const r = E.relatedCircuits(p, 'ob:' + sw.id, E.panelOpts(p));
  assert.equal(r.get('5'), 'its circuit');
  const fridge = p.objects.find((o) => !o.dev && /refrig/i.test(o.name));
  if (fridge) assert.ok(E.relatedCircuits(p, 'ob:' + fridge.id).has('34'), 'the refrigerator receptacle behind it');
  const room = E.relatedCircuits(p, 'rm:pbr');
  assert.ok(room.has('24') && room.has('5'));
  const withRoom = E.relatedCircuits(p, 'ob:el-pbr-recept-1', Object.assign(E.panelOpts(p), { room: true }));
  assert.ok(withRoom.has('5'));
  assert.equal(E.relatedCircuits(p, 'ob:el-pbr-recept-1').has('5'), false);
});
t('guide: every step has a picture, lines that match its callouts, and no broken numbers', () => {
  const steps = G.tourSteps();
  assert.ok(steps.length >= 15);
  for (const s of steps) {
    const svg = G.tourArt(s.art);
    assert.ok(/^<svg/.test(svg) && !/NaN|undefined/.test(svg), s.art);
    const nums = new Set([...svg.matchAll(/class="t-accink"[^>]*>(\d)</g)].map((x) => x[1]));
    for (const [k] of s.lines) if (k) assert.ok(nums.has(k), `${s.title}: callout ${k} is in the picture`);
    assert.equal(nums.size, s.lines.filter(([k]) => k).length, `${s.title}: every callout has a line`);
  }
});
t('key spans: a room length stretches the plan through its walls, and comes back when cleared', () => {
  const p = m.migrate(seed());
  const bb = (id) => m.roomGeom(p, p.rooms.find((r) => r.id === id)).bbox;
  const pbr0 = bb('pbr'), liv0 = bb('liv'), fam0 = bb('fam');
  const isl = p.objects.find((o) => o.id === 'fx1'), ix0 = isl.x;
  m.setMeasure(p, 'rm:pbr', 'kx', 198.5);
  const pbr1 = bb('pbr'), liv1 = bb('liv');
  assert.ok(Math.abs(pbr1[2] - pbr1[0] - 198.5) < 0.01, 'bedroom is as measured');
  assert.ok(Math.abs((liv1[0] - pbr1[2]) - (liv0[0] - pbr0[2])) < 0.05, 'the wall between keeps its thickness');
  assert.ok(Math.abs(bb('fam')[2] - fam0[2]) < 0.01, 'the outside of the house stays put');
  assert.ok(isl.x > ix0, 'items between the walls move with them');
  // a span across the open kitchen and dining
  m.setMeasure(p, 'rm:kit', 'kx', 316);
  const sl = m.spanLine(p, p.rooms.find((r) => r.id === 'kit'), 'kx');
  assert.ok(Math.abs(m.dist(sl[0], sl[1]) - 316) < 0.01);
  assert.ok(m.checks(p, 'rm:kit').some((c) => c.ok == null && Math.abs(c.diff - 3) < 0.01), 'shows how far the plan was off');
  m.clearMeasure(p, 'rm:kit', 'kx'); m.clearMeasure(p, 'rm:pbr', 'kx');
  assert.deepEqual(bb('pbr').map((v) => +v.toFixed(3)), pbr0.map((v) => +v.toFixed(3)));
  assert.ok(Math.abs(isl.x - ix0) < 1e-3, 'items come back too');
});
t('key spans: every one is a real wall-to-wall line inside the house', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  let n = 0;
  for (const r of p.rooms) for (const sp of r.spans) {
    const ln = m.spanLine(p, r, sp.key);
    assert.ok(ln && ln.flat().every(Number.isFinite), r.id + ' ' + sp.key);
    const len = m.dist(ln[0], ln[1]);
    assert.ok(Math.abs(len - r.dims[sp.key].plan) < 0.1, `${r.id} ${sp.key} plan matches its line`);
    for (const q of ln) assert.ok(q[0] > 0 && q[0] < sc.M.L && q[1] > 0 && q[1] < sc.M.D);
    // both ends sit on a wall face
    for (const q of ln) assert.ok(sc.rooms.some((x) => x.g.edges.some((e) => e.type !== 'open' && Math.abs((q[0] - e.a[0]) * e.n[0] + (q[1] - e.a[1]) * e.n[1]) < 0.05 && (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1] >= -0.05 && (q[0] - e.a[0]) * e.u[0] + (q[1] - e.a[1]) * e.u[1] <= e.len + 0.05)), `${r.id} ${sp.key} ends on a wall`);
    n++;
  }
  assert.ok(n >= 30);
});
t('same-size windows: measure one, the rest follow; positions stay optional', () => {
  const p = m.migrate(seed());
  const f1 = p.openings.find((o) => o.id === 'F1');
  assert.equal(f1.group, p.openings.find((o) => o.id === 'B5').group);
  m.setMeasure(p, 'op:F5', 'width', 35.5);
  assert.equal(m.val(f1.dims.width), 35.5);
  assert.equal(m.doneBy(p, m.getItem(p, 'op:B5'), 'width').id, 'F5');
  assert.equal(m.status(p, 'op:B5').done, 1, 'the lead counts a sibling\'s measurement');
  assert.ok(m.slots(p, 'op:F1').every((s) => !s.req));
  m.clearMeasure(p, 'op:F5', 'width');
  assert.equal(m.val(f1.dims.width), 36);
});
t('center on wall: between a doorway and the corner, not the whole side', () => {
  const p = m.migrate(seed());
  const sc = m.derive(p);
  const e = sc.rooms.find((x) => x.item.id === 'pbr').g.edges[1];
  const sp = m.wallSpaces(p, sc, e);
  assert.equal(sp.length, 2, 'a door splits the wall');
  const c = m.wallCenter(p, sc, e, sp[1][0] + 5, 30);
  assert.ok(Math.abs(c - (sp[1][0] + sp[1][1]) / 2) < 1e-6);
  assert.ok(Math.abs(c - e.len / 2) > 5, 'not the middle of the whole wall');
  // too wide for the short side: the long side
  assert.ok(Math.abs(m.wallCenter(p, sc, e, 10, 60) - (sp[1][0] + sp[1][1]) / 2) < 1e-6);
});
t('grid: 1 ft major and 6 in minor by default, minor lines can be turned off', () => {
  const app = { ui: {} };
  assert.equal(GR.gridLines(app, 0, 0, 120, 60), null, 'off until turned on');
  app.ui.grid = { on: true };
  const g = GR.gridLines(app, 0, 0, 120, 60);
  assert.equal(g.major.length, 11 + 6, 'a line every foot');
  assert.equal(g.minor.length, 10 + 5, 'the half feet in between');
  app.ui.grid = { on: true, minorOn: false };
  assert.equal(GR.gridLines(app, 0, 0, 120, 60).minor.length, 0);
  app.ui.grid = { on: true, major: 24, minor: 12 };
  assert.equal(GR.gridLines(app, 0, 0, 120, 60).major.length, 6 + 3);
  // on screen: too fine to see is left out, never thousands of lines
  app.ui.grid = { on: true };
  const svg = GR.gridSvg(app, [0, 0, 912, 360], 0.4, { ink: '#000' });
  assert.equal((svg.match(/<path/g) || []).length, 1, 'minor lines skipped when they would be under 5 px apart');
  assert.ok((svg.match(/M/g) || []).length < 200);
});

console.log(`${n} tests passed${process.exitCode ? ', some failed' : ''}`);
