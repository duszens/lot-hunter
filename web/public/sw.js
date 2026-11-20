/*
 * Service worker Lot Hunter (PWA). Zasady:
 * - strona (HTML) i dane (data/*.json): najpierw sieć, przy braku zasięgu ostatnia zapisana wersja,
 * - pliki z hashem w nazwie (assets/*): z pamięci podręcznej (nigdy się nie zmieniają),
 * - zdjęcia z Wikimedia: z pamięci podręcznej, najwyżej 300 sztuk,
 * - wszystko inne (API przewoźników, prognoza, mapy): bez udziału service workera.
 */
const VERSION = 'lh-1';
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const IMAGES = `${VERSION}-img`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) ?? (req.mode === 'navigate' ? await cache.match('./') : undefined);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    cache.put(req, res.clone());
    if (limit) {
      const keys = await cache.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - limit))) cache.delete(k);
    }
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate' || url.pathname.endsWith('.json')) return e.respondWith(networkFirst(req, PAGES));
    if (url.pathname.includes('/assets/')) return e.respondWith(cacheFirst(req, ASSETS));
    return;
  }
  if (url.hostname.endsWith('wikimedia.org') && req.destination === 'image') e.respondWith(cacheFirst(req, IMAGES, 300));
});
