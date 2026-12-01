// Cache only the application shell. Business data and attachments are never cached here.
const CACHE = "museum-workbench-shell-v2";
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const response = await fetch("/", { cache: "no-cache" });
    if (!response.ok) throw new Error("Application shell unavailable");
    const html = await response.clone().text();
    const assets = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map((match) => match[1]);
    const manifest = await fetch("/shell-assets.json", { cache: "no-cache" });
    if (manifest.ok) {
      const files = await manifest.json();
      if (Array.isArray(files)) assets.push(...files.filter((name) => typeof name === "string" && /^assets\/[a-zA-Z0-9_.-]+\.(js|css)$/.test(name)).map((name) => `/${name}`));
    }
    // Cache initial modules before taking control, including a first-ever visit.
    await cache.addAll([...new Set(assets)]);
    await cache.put("/", response);
  })());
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
