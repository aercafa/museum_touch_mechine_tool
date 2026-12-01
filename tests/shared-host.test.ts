import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";

test("shared host: concurrency, version conflicts, idempotency, origin and persistent restart", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "museum-host-test-"));
  const listener = net.createServer();
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const port = (listener.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  const base = `http://127.0.0.1:${port}`;
  let child: ReturnType<typeof spawn>;
  const launch = async () => {
    child = spawn(process.execPath, [path.resolve("dist/server/src/index.js")], {
      env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), WORKBENCH_DATA_ROOT: root, WORKBENCH_SHARED: "true" }, stdio: "ignore"
    });
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(base + "/api/health")).ok) return; } catch { /* starting */ }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("test server did not start");
  };
  const stop = async () => { if (child.exitCode === null) { child.kill(); await new Promise((resolve) => child.once("exit", resolve)); } };
  t.after(async () => { await stop(); });
  const request = async (url: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  await launch();
  const created = await Promise.all(Array.from({ length: 12 }, (_, i) => request("/api/projects", "POST", { name: `project-${i}` })));
  assert.ok(created.every((result) => result.status === 201));
  let state = (await request("/api/state")).body;
  assert.equal(state.database.projects.length, 12);
  const project = created[0].body;
  const itemPath = `/api/projects/${project.id}/items`;
  const input = { id: "test-stable-item-123", inch: "21.5寸", screenType: "常规屏", quantity: 2 };
  const duplicate = await Promise.all([request(itemPath, "POST", input), request(itemPath, "POST", input)]);
  assert.deepEqual(duplicate.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await request(itemPath, "POST", { ...input, quantity: 7 })).status, 409);
  const item = duplicate[0].body;
  const competing = await Promise.all([
    request(`${itemPath}/${item.id}`, "PATCH", { quantity: 3, expectedVersion: 1 }),
    request(`${itemPath}/${item.id}`, "PATCH", { quantity: 4, expectedVersion: 1 })
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await request(`/api/projects/${project.id}`, "PATCH", { note: "metadata is separate from item edits", expectedVersion: 1 })).status, 200);
  assert.equal((await request("/api/projects", "POST", { name: "attack" }, { Origin: "https://other.invalid" })).status, 403);
  state = (await request("/api/state")).body;
  assert.equal(state.stats.projectCount, 12);
  assert.equal(state.database.projects.find((p: { id: string }) => p.id === project.id).items.length, 1);
  const settings = state.settings;
  assert.equal((await request("/api/settings", "PATCH", { ...settings, expectedVersion: settings.version })).status, 200);
  assert.equal((await request("/api/settings", "PATCH", { ...settings, expectedVersion: settings.version })).status, 409);
  assert.doesNotThrow(() => JSON.parse(Buffer.from(JSON.stringify(state.database)).toString()));
  assert.deepEqual(JSON.parse(await readFile(path.join(root, "data/database.json"), "utf8")), state.database);
  await stop();
  await launch();
  const restarted = (await request("/api/state")).body;
  assert.deepEqual(restarted.database, state.database);
});
