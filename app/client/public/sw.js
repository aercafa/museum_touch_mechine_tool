// Cache only the application shell. Business data and attachments are never cached here.
const CACHE = "museum-workbench-shell-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add("/")));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/attachments/")) return;
  if (event.request.mode !== "navigate" && !url.pathname.startsWith("/assets/")) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request.mode === "navigate" ? "/" : event.request, response.clone());
      return response;
    } catch {
      const saved = await cache.match(event.request.mode === "navigate" ? "/" : event.request);
      return saved || Response.error();
    }
  })());
});
