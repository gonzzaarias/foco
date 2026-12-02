const CACHE_NAME = "tramo-pwa-v1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.webmanifest",
  "/pwa-install.js",
  "/pwa-install.css",
  "/pwa-icon.svg",
  "/apple-touch-icon.png",
  "/favicon-96x96.png",
  "/web/",
  "/web/index.html",
  "/web/asset-manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async (url) => {
      try {
        const response = await fetch(url, { cache: "reload" });
        if (response.ok) await cache.put(url, response);
      } catch {}
    }));

    try {
      const response = await fetch("/web/asset-manifest.json", { cache: "reload" });
      if (response.ok) {
        const manifest = await response.json();
        const assets = Object.values(manifest.files || {})
          .filter((path) => typeof path === "string" && path.startsWith("./"))
          .map((path) => new URL(path, self.location.origin + "/web/").pathname);
        await Promise.all([...new Set(assets)].map(async (url) => {
          try {
            const asset = await fetch(url, { cache: "reload" });
            if (asset.ok) await cache.put(url, asset);
          } catch {}
        }));
      }
    } catch {}

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith("tramo-pwa-") && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        if (cached) return cached;
        const fallback = url.pathname.startsWith("/web/")
          ? await caches.match("/web/index.html")
          : await caches.match("/index.html");
        return fallback || new Response("Estás sin conexión. Abrí Tramo Web cuando vuelvas a conectarte.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  if (["script", "style", "image", "font", "manifest", "worker"].includes(request.destination)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
