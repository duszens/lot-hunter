/*
 * Service worker Lot Hunter (PWA). Zasady:
 * - strona (HTML) i dane (data/*.json): najpierw sieć, przy braku zasięgu ostatnia zapisana wersja,
 * - pliki z hashem w nazwie (assets/*): z pamięci podręcznej (nigdy się nie zmieniają),
 * - zdjęcia z Wikimedia: z pamięci podręcznej, najwyżej 300 sztuk,
 * - wszystko inne (API przewoźników, prognoza, mapy): bez udziału service workera.
 * Do tego powiadomienia o spadkach cen obserwowanych kierunków (bez serwera): lista kierunków leży w pamięci
 * podręcznej „lh-watch” (zapisuje ją strona), ceny bierzemy z data/history.json (najtańszy lot w jedną stronę
 * na trasie). Sprawdzanie: zdarzenie periodicsync (zainstalowana aplikacja w Chrome/Edge) albo wiadomość od strony.
 */
const VERSION = 'lh-1';
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const IMAGES = `${VERSION}-img`;
const WATCH = 'lh-watch';
const WATCH_KEY = new URL('watch-state.json', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION) && k !== WATCH).map((k) => caches.delete(k))))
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

/* ---------- powiadomienia o spadkach cen ---------- */

async function readWatch() {
  const cache = await caches.open(WATCH);
  const res = await cache.match(WATCH_KEY);
  return res ? res.json() : null;
}

async function writeWatch(state) {
  const cache = await caches.open(WATCH);
  await cache.put(WATCH_KEY, new Response(JSON.stringify(state), { headers: { 'content-type': 'application/json' } }));
}

/** Najtańszy lot w jedną stronę do kierunku z dowolnego z lotnisk wylotu (ostatni dzień w historii). */
function cheapestNow(history, origins, code) {
  let best = null;
  for (const o of origins) {
    const s = history.routes[`${o}-${code}`];
    if (!s) continue;
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i] != null) {
        if (best == null || s[i] < best) best = s[i];
        break;
      }
    }
  }
  return best;
}

async function checkWatch() {
  const state = await readWatch();
  if (!state || !state.enabled || !state.items?.length) return;
  if (self.Notification?.permission !== 'granted') return;
  const res = await fetch(new URL('data/history.json', self.registration.scope), { cache: 'no-cache' });
  if (!res.ok) return;
  const history = await res.json();
  const drops = [];
  for (const it of state.items) {
    const now = cheapestNow(history, state.origins, it.code);
    if (now == null) continue;
    const seen = state.seen[it.code];
    // spadek o co najmniej 7% i 10 zł względem ceny, o której ostatnio wiedział użytkownik
    if (seen != null && now <= seen * 0.93 && seen - now >= 10) drops.push({ ...it, now, seen });
    if (seen == null || now < seen || now > seen * 1.15) state.seen[it.code] = now;
  }
  await writeWatch(state);
  for (const d of drops) {
    await self.registration.showNotification(`${d.city}: taniej — od ${d.now} zł`, {
      body: `Najtańszy lot w jedną stronę: ${d.now} zł (wcześniej ${d.seen} zł). Sprawdź terminy w Lot Hunter.`,
      tag: `lh-watch-${d.code}`,
      icon: new URL('icon-192.png', self.registration.scope).href,
      badge: new URL('icon-192.png', self.registration.scope).href,
      data: { url: new URL(`./?cel=${d.code}&rabat=-100&sort=price`, self.registration.scope).href },
    });
  }
}

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'lh-watch') e.waitUntil(checkWatch());
});
self.addEventListener('message', (e) => {
  if (e.data === 'lh-watch-check') e.waitUntil(checkWatch());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url ?? self.registration.scope;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.navigate(url).then((w) => w?.focus());
      return self.clients.openWindow(url);
    }),
  );
});
