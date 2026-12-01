import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { mkdtemp, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";

async function freePort() {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

test("viewer reads host data and live updates, proxies attachments, denies writes and reports host offline", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "museum-presentation-host-"));
  const viewerRoot = await mkdtemp(path.join(os.tmpdir(), "museum-presentation-viewer-"));
  const hostPort = await freePort();
  const viewerPort = await freePort();
  const host = `http://127.0.0.1:${hostPort}`;
  const viewer = `http://127.0.0.1:${viewerPort}`;
  const children: ReturnType<typeof spawn>[] = [];
  const launch = async (port: number, dataRoot: string, upstream?: string) => {
    const child = spawn(process.execPath, [path.resolve("dist/server/src/index.js")], {
      env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), WORKBENCH_DATA_ROOT: dataRoot, WORKBENCH_UPSTREAM_URL: upstream || "" }, stdio: "ignore"
    });
    children.push(child);
    for (let at = 0; at < 100; at++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return child; } catch { /* starting */ }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("presentation test service did not start");
  };
  const stop = async (child: ReturnType<typeof spawn>) => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await new Promise((resolve) => child.once("exit", resolve)); } };
  t.after(async () => { for (const child of children) await stop(child); });
  const json = async (base: string, url: string, method = "GET", value?: unknown) => {
    const response = await fetch(base + url, { method, headers: { "Content-Type": "application/json" }, body: value === undefined ? undefined : JSON.stringify(value) });
    return { status: response.status, data: await response.json() };
  };
  const hostProcess = await launch(hostPort, root);
  await launch(viewerPort, viewerRoot, host);
  const project = (await json(host, "/api/projects", "POST", { name: "展示验收项目", note: "主机说明" })).data;
  const item = (await json(host, `/api/projects/${project.id}/items`, "POST", { inch: "21.5寸", screenType: "常规屏", quantity: 2 })).data;
  await json(host, "/api/settings", "PATCH", { expectedVersion: 1, aiRecognition: { apiKey: "TEST_PRIVATE_KEY" } });
  const first = await json(viewer, "/api/presentation/state");
  assert.equal(first.data.mode, "viewer");
  assert.equal(first.data.canEdit, false);
  assert.equal(first.data.projects[0].name, "展示验收项目");
  assert.equal(first.data.stats.totalDeviceQuantity, 2);
  assert.equal(JSON.stringify(first.data).includes("TEST_PRIVATE_KEY"), false);
  await assert.rejects(access(path.join(viewerRoot, "data/database.json")));
  assert.equal((await json(viewer, "/api/projects", "POST", { name: "must not create" })).status, 405);
  assert.equal((await json(viewer, "/api/state")).status, 403);

  const stream = await fetch(viewer + "/api/presentation/events");
  const reader = stream.body!.getReader();
  t.after(() => reader.cancel().catch(() => undefined));
  const initial = await reader.read();
  assert.ok(new TextDecoder().decode(initial.value).includes("revision"));
  await json(host, `/api/projects/${project.id}`, "PATCH", { expectedVersion: 1, name: "已实时更新", note: "项目最新信息" });
  const next = await Promise.race([reader.read(), new Promise<never>((_resolve, reject) => { const timer = setTimeout(() => reject(new Error("live notification missing")), 2500); timer.unref(); })]);
  assert.ok(new TextDecoder().decode(next.value).includes("revision"));
  const latest = await json(viewer, "/api/presentation/state");
  assert.equal(latest.data.projects[0].name, "已实时更新");
  assert.equal(latest.data.projects[0].note, "项目最新信息");
  const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz1kAAAAASUVORK5CYII=", "base64");
  const form = new FormData(); form.append("file", new Blob([picture], { type: "image/png" }), "render.png");
  const upload = await fetch(`${host}/api/uploads/${project.id}/${item.id}/render`, { method: "POST", body: form });
  const attachment = await upload.json() as { url: string };
  assert.equal(upload.status, 201);
  const proxiedImage = Buffer.from(await (await fetch(viewer + attachment.url)).arrayBuffer());
  assert.deepEqual(proxiedImage, picture);
  await reader.cancel();
  await stop(hostProcess);
  const offline = await json(viewer, "/api/presentation/state");
  assert.equal(offline.status, 503);
  assert.match(offline.data.message, /下线|离线/);
  assert.equal(offline.data.projects, undefined);
});

test("a viewer pointed at itself fails clearly instead of creating an empty database or proxy loop", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "museum-viewer-loop-"));
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.resolve("dist/server/src/index.js")], { env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", WORKBENCH_DATA_ROOT: root, WORKBENCH_UPSTREAM_URL: url }, stdio: "ignore" });
  t.after(async () => { if (child.exitCode === null) { child.kill(); await new Promise((resolve) => child.once("exit", resolve)); } });
  for (let at = 0; at < 100; at++) { try { if ((await fetch(url + "/api/health")).ok) break; } catch {} await new Promise((resolve) => setTimeout(resolve, 50)); }
  const response = await fetch(url + "/api/presentation/state", { signal: AbortSignal.timeout(2000) });
  assert.equal(response.status, 503);
  await assert.rejects(access(path.join(root, "data/database.json")));
});
