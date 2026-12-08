// measureMe service worker: precache the app so it runs offline.
// Bump VERSION whenever app files change (tools/bump-sw.mjs does it for you).
const VERSION = 'mm-v1.11.0-1';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/model.js', 'js/keyplan.js', 'js/measure.js', 'js/store.js', 'js/panzoom.js', 'js/plan.js', 'js/elev.js',
  'js/view3d.js', 'js/ruler.js', 'js/keypad.js', 'js/color.js', 'js/inspector.js', 'js/sheets.js', 'js/updates.js',
  'js/lists.js', 'js/listmodel.js', 'js/media.js', 'js/guide.js', 'js/locator.js', 'js/merge.js',
  'js/elec.js', 'js/elecdraw.js', 'js/elecui.js', 'js/tour.js', 'js/grid.js',
  'vendor/three/three.module.min.js', 'vendor/three/OrbitControls.js', 'vendor/three/RoundedBoxGeometry.js',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/favicon-32.png',
  'data/seed.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // design updates: always try the network first so new ones show up
  if (url.pathname.includes('/updates/')) {
    e.respondWith(fetch(req).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req).then((res) => {
    if (res.ok) { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(req, cp)); }
    return res;
  })));
});
