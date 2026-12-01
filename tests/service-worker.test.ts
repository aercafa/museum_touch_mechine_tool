import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";

test("first successful visit caches entry modules for offline reopening, excluding business data", async () => {
  const listeners: Record<string, (event: any) => void> = {};
  const cached = new Map<string, Response>();
  let online = true;
  const key = (request: any) => new URL(typeof request === "string" ? request : request.url, "https://host.test").pathname;
  const fetcher = async (request: any) => {
    if (!online) throw new Error("host offline");
    if (key(request) === "/shell-assets.json") return new Response(JSON.stringify(["assets/lazy-project.js"]));
    return new Response(key(request) === "/" ? '<script src="/assets/main.js"></script><link href="/assets/style.css">' : "module or CSS");
  };
  const cache = {
    put: async (request: any, response: Response) => { cached.set(key(request), response.clone()); },
    match: async (request: any) => cached.get(key(request))?.clone(),
    addAll: async (requests: string[]) => { for (const request of requests) cached.set(key(request), await fetcher(request)); }
  };
  vm.runInNewContext(fs.readFileSync("app/client/public/sw.js", "utf8"), {
    URL, Response, fetch: fetcher, caches: { open: async () => cache },
    self: { location: { origin: "https://host.test" }, skipWaiting() {}, clients: { claim: async () => undefined }, addEventListener: (name: string, listener: any) => { listeners[name] = listener; } }
  });
  let installed: Promise<unknown> = Promise.resolve();
  listeners.install({ waitUntil: (promise: Promise<unknown>) => { installed = promise; } });
  await installed;
  online = false;
  for (const [url, mode] of [["/", "navigate"], ["/assets/main.js", "cors"], ["/assets/style.css", "cors"], ["/assets/lazy-project.js", "cors"]]) {
    let result!: Promise<Response>;
    listeners.fetch({ request: { url: "https://host.test" + url, method: "GET", mode }, respondWith: (promise: Promise<Response>) => { result = promise; } });
    assert.equal((await result).status, 200);
  }
  for (const url of ["/api/state", "/attachments/private.png"]) {
    let intercepted = false;
    listeners.fetch({ request: { url: "https://host.test" + url, method: "GET" }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});
