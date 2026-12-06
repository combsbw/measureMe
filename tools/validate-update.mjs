// Check a design update against the starting plan before pushing it.
// Run: node tools/validate-update.mjs updates/2026-12-10-living-room.json [--base older-seed.json]
// --base checks it against an older starting plan (for updates made with tools/seed-diff.mjs).
import { readFileSync } from 'node:fs';
import { validateUpdate, applyUpdate } from '../js/updates.js';
import { derive, totals } from '../js/model.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node tools/validate-update.mjs <update.json>'); process.exit(2); }
let upd;
try { upd = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error('Not valid JSON:', e.message); process.exit(1); }
const errs = validateUpdate(upd);
if (errs.length) { console.error('Invalid update:\n- ' + errs.join('\n- ')); process.exit(1); }
const bi = process.argv.indexOf('--base');
const seed = JSON.parse(readFileSync(bi > 0 ? process.argv[bi + 1] : new URL('../data/seed.json', import.meta.url), 'utf8'));
const before = totals(seed);
const res = applyUpdate(seed, upd);
derive(seed); // throws if geometry is broken
const after = totals(seed);
console.log(`${upd.id}: ${upd.title || ''}`);
console.log(`Applied ${res.applied.length}:`); res.applied.forEach((a) => console.log('  + ' + a));
if (res.skipped.length) { console.log(`Skipped ${res.skipped.length}:`); res.skipped.forEach((a) => console.log('  - ' + a)); }
console.log(`Lock-in measurements: ${before.dims} -> ${after.dims}. Objects: ${seed.objects.length}. Structures: ${seed.structures.length}.`);
if ((seed.lists || []).length) {
  const carried = new Set(Object.keys(upd.media || {}));
  const missing = [...new Set(seed.lists.flatMap((x) => x.images))].filter((id) => !carried.has(id));
  console.log(`List lines: ${seed.lists.length}. Photos carried: ${carried.size}.${missing.length ? ` Photo ids not in this update (must already be on the device): ${missing.join(', ')}` : ''}`);
}
const idx = JSON.parse(readFileSync(new URL('../updates/index.json', import.meta.url), 'utf8'));
if (!idx.updates.some((u) => u.id === upd.id)) console.log('Reminder: add this update to updates/index.json');
if (res.skipped.length) process.exitCode = 3;
