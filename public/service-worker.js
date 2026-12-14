const CACHE_NAME = 'tramo-app-shell-v2';
const CORE_FILES = ['index.html', 'manifest.webmanifest', 'tramo-icono-192.png', 'tramo-icono-512.png', 'tramo-icono-maskable-512.png', 'foco-mark.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const scopeUrl = self.registration.scope;
    await Promise.allSettled(CORE_FILES.map((file) => cache.add(new URL(file, scopeUrl))));

    try {
      const response = await fetch(new URL('asset-manifest.json', scopeUrl), { cache: 'no-cache' });
      if (response.ok) {
        const manifest = await response.json();
        const assets = Object.values(manifest.files || {})
          .filter((file) => /\.(?:js|css|woff2?|svg|png)$/.test(file))
          .map((file) => new URL(file, scopeUrl))
          .filter((url) => url.origin === self.location.origin);
        await Promise.allSettled(assets.map((url) => cache.add(url)));
      }
    } catch (_) {
      // Keep the app installable even if precaching optional assets fails.
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('tramo-app-shell-') && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) (await caches.open(CACHE_NAME)).put(new URL('index.html', self.registration.scope), response.clone());
        return response;
      } catch (_) {
        return (await caches.match(new URL('index.html', self.registration.scope))) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
    return response;
  })());
});
