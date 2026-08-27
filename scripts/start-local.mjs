import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const port = process.env.PORT || "3100";
const url = `http://127.0.0.1:${port}`;
const serverEntry = path.join(root, "dist", "server", "src", "index.js");

if (!fs.existsSync(serverEntry)) {
  console.error("Build output not found. Please run: npm run build");
  process.exit(1);
}

function openBrowser(targetUrl) {
  if (os.platform() === "win32") {
    spawn("cmd", ["/c", "start", "", targetUrl], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  if (os.platform() === "darwin") {
    spawn("open", [targetUrl], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  spawn("xdg-open", [targetUrl], { detached: true, stdio: "ignore" }).unref();
}

async function isServerReady() {
  try {
    const response = await fetch(`${url}/api/state`, { signal: AbortSignal.timeout(700) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitUntilReady(timeoutMs = 8000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await isServerReady()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

if (await isServerReady()) {
  openBrowser(url);
  process.exit(0);
}

const server = spawn(process.execPath, [serverEntry], {
  cwd: root,
  env: { ...process.env, PORT: port },
  stdio: "inherit"
});

waitUntilReady().then((ready) => {
  if (ready) {
    openBrowser(url);
  } else {
    console.error(`Server did not become ready at ${url}`);
  }
});

function stop() {
  server.kill("SIGINT");
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => process.exit(code ?? 0));
