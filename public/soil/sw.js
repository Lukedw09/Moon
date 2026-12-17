const CACHE = 'moonwatch-soil-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith('moonwatch-soil-') && key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  const local =
    url.origin === self.location.origin &&
    (url.pathname.includes('/soil/tiles/') || url.pathname.includes('/soil/data/'));
  const trek =
    url.hostname === 'trek.nasa.gov' &&
    ((url.pathname.includes('/LRO_WAC_Mosaic_Global_303ppd_v02/') && url.pathname.endsWith('.jpg')) ||
      url.pathname.includes('/LRO_WAC_Mosaic_NPole60_100m_v02/') ||
      url.pathname.includes('/LRO_WAC_Mosaic_SPole60_100m_v02/'));
  if (!local && !trek) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const response = await fetch(event.request);
      if (response.ok) cache.put(event.request, response.clone());
      return response;
    })(),
  );
});
