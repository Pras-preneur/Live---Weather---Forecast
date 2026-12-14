/* Offline support. vite.config.js writes this out as /sw.js and fills in the two constants. */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `shell-${VERSION}`;
const DATA = 'public-data-v1';
/* Public, non-personal lists only. Sign-in, progress and admin responses are never stored. */
const WARM = ['/api/v1/resources?limit=100', '/api/v1/resources/categories', '/api/v1/checklists'];
const isPublicData = (path) => path === '/api/v1/resources' || path === '/api/v1/resources/categories' || path === '/api/v1/checklists';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(PRECACHE);
    const data = await caches.open(DATA);
    await Promise.all(WARM.map((u) => data.add(u).catch(() => null))); // the API may be down; install anyway
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('shell-') && k !== SHELL);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, url) {
  const cache = await caches.open(DATA);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    if (res.status < 500) return res;
    return (await cache.match(request, { ignoreVary: true })) || res;
  } catch (err) {
    // Checklists differ only in order between ?risk= values, so any saved copy will do. Filtered resource searches must match exactly.
    const hit = (await cache.match(request, { ignoreVary: true })) ||
      (url.pathname === '/api/v1/checklists' ? await cache.match(url.pathname, { ignoreVary: true }) : null);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (isPublicData(url.pathname)) e.respondWith(networkFirst(request, url));
    return;
  }
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(() => caches.match('/index.html', { ignoreVary: true })));
    return;
  }
  if (PRECACHE.includes(url.pathname)) e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request)));
});
