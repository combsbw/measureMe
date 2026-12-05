// node tests/run.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { parseLength, fmtFtIn, fmtDim, toEntry, fmtSigned } from '../js/measure.js';
import * as m from '../js/model.js';
import { applyUpdate, validateUpdate } from '../js/updates.js';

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

const seed = () => JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url)));

t('seed: everything unverified', () => {
  const p = seed();
  const tot = m.totals(p);
  assert.equal(tot.done, 0);
  assert.ok(tot.dims > 200, 'expected many lock-in dims, got ' + tot.dims);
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
  const p = seed();
  for (const s of m.slots(p, 'op:F7')) if (s.req) m.setMeasure(p, 'op:F7', s.key, m.val(m.getItem(p, 'op:F7').dims[s.key]));
  assert.equal(m.status(p, 'op:F7').state, 'complete');
  m.setLock(p, 'op:F7', true);
  assert.equal(m.status(p, 'op:F7').state, 'locked');
  assert.throws(() => m.setMeasure(p, 'op:F7', 'width', 30));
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

console.log(`${n} tests passed${process.exitCode ? ', some failed' : ''}`);
