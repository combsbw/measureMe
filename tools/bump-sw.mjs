// Bumps the service worker cache version so installed apps pick up new files.
// Run: node tools/bump-sw.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const f = new URL('../sw.js', import.meta.url);
const s = readFileSync(f, 'utf8');
const next = s.replace(/const VERSION = 'mm-v([\d.]+)-(\d+)';/, (_, v, n) => `const VERSION = 'mm-v${v}-${+n + 1}';`);
writeFileSync(f, next);
console.log(next.match(/const VERSION = '([^']+)'/)[1]);
