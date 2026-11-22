// Offline-schil voor Duinduel. Verhoog CACHE bij elke release.
const CACHE = 'duinduel-v2';
const TILES = 'duinduel-tiles';
const SHELL = [
  './', 'index.html', 'app.css', 'app.js', 'route.js', 'questions.js', 'manifest.json', 'icon.svg', 'icon-180.png', 'icon-512.png',
  'vendor/leaflet.js', 'vendor/leaflet.css'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tile.openstreetmap.org') {
    // Kaarttegels: eerst uit de cache, anders ophalen en bewaren.
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      try {
        const r = await fetch(req);
        if (r.ok) c.put(req.url, r.clone());
        return r;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // App-schil: cache eerst, querystring negeren (?sim=1 enz.).
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req)));
});
