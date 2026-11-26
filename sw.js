// Offline-schil voor Duinduel. Verhoog CACHE bij elke release.
// App-bestanden: eerst het netwerk (met korte time-out), anders de cache.
// Zo komt een nieuwe versie direct door als er bereik is, en werkt de app offline toch.
const CACHE = 'duinduel-v4';
const TILES = 'duinduel-tiles';
const SHELL = [
  './', 'index.html', 'app.css', 'app.js', 'route.js', 'questions.js', 'manifest.json', 'icon.svg', 'icon-180.png', 'icon-512.png',
  'vendor/leaflet.js', 'vendor/leaflet.css'
];
const NET_TIMEOUT = 3000;

self.addEventListener('install', e => {
  // cache: 'reload' omzeilt de HTTP-cache, zodat we nooit een oude versie opslaan.
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' }).then(r => { if (r.ok) return c.put(u, r); }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function withTimeout(p, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, err => { clearTimeout(t); reject(err); });
  });
}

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
  // App-schil: netwerk eerst (querystring genegeerd voor de cache), anders cache.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const keyUrl = url.origin + url.pathname;
    try {
      const r = await withTimeout(fetch(req, { cache: 'no-cache' }), NET_TIMEOUT);
      if (r.ok) c.put(keyUrl, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(keyUrl) || await c.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});
