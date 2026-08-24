import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const port = process.env.PORT || "3100";
const url = `http://127.0.0.1:${port}`;
const serverEntry = path.join(root, "dist", "server", "index.js");

if (!fs.existsSync(serverEntry)) {
  console.error("未找到生产构建文件，请先运行：npm run build");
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

const server = spawn(process.execPath, [serverEntry], {
  cwd: root,
  env: { ...process.env, PORT: port },
  stdio: "inherit"
});

setTimeout(() => openBrowser(url), 900);

function stop() {
  server.kill("SIGINT");
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => process.exit(code ?? 0));
