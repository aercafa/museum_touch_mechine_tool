import express from "express";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import type { PresentationPayload } from "../../shared/src/domain.js";
import { trackStream } from "./changes.js";

// A viewer has no local database, storage initialization or write API.
export function viewerGateway(upstream: string) {
  const target = new URL(upstream);
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password || target.pathname !== "/" || target.search || target.hash) {
    throw new Error("WORKBENCH_UPSTREAM_URL 必须是主机的 HTTP/HTTPS 根地址，不能包含凭据、路径或查询参数。");
  }
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.get("x-workbench-viewer-hop")) { res.status(502).json({ message: "连接地址指向了观看端，请填写真正的主机地址。" }); return; }
    if (!["GET", "HEAD"].includes(req.method)) { res.status(405).json({ message: "当前为观看端，请在主机维护项目。" }); return; }
    next();
  });
  app.get("/api/health", (_req, res) => { res.json({ ok: true, mode: "viewer" }); });
  app.get("/api/presentation/state", async (req, res) => {
    try {
      const response = await fetch(new URL("/api/presentation/state", target), {
        headers: { "X-Workbench-Viewer-Hop": "1", ...(req.get("authorization") ? { Authorization: req.get("authorization")! } : {}) },
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) {
        if (response.headers.get("www-authenticate")) res.setHeader("WWW-Authenticate", response.headers.get("www-authenticate")!);
        res.status(response.status === 401 ? 401 : 503).json({ message: "主机暂时离线、尚未更新，或当前地址不正确。请检查主机连接。" }); return;
      }
      const payload = await response.json() as PresentationPayload;
      if (payload.mode !== "host" || !Array.isArray(payload.projects)) {
        res.status(502).json({ message: "上游不是项目主机，请检查连接地址并更新主机版本。" }); return;
      }
      res.json({ ...payload, mode: "viewer", canEdit: false, connectedHost: target.origin });
    } catch { res.status(503).json({ message: "主机已下线或当前网络无法连接。主机恢复后会自动重连。" }); }
  });
  const proxy: express.RequestHandler = (req, res) => {
    const headers: http.OutgoingHttpHeaders = { "X-Workbench-Viewer-Hop": "1" };
    for (const name of ["accept", "range", "authorization"]) if (req.get(name)) headers[name] = req.get(name);
    const url = new URL(req.originalUrl, target);
    const request = (target.protocol === "https:" ? https : http).request(url, { method: req.method, headers }, (response) => {
      res.status(response.statusCode || 502);
      for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "www-authenticate"]) {
        if (response.headers[name]) res.setHeader(name, response.headers[name]!);
      }
      if (req.path.endsWith("/events")) { trackStream(res); res.setHeader("X-Accel-Buffering", "no"); res.flushHeaders(); }
      response.pipe(res);
    });
    request.setTimeout(45000, () => request.destroy(new Error("upstream timeout")));
    request.on("error", () => {
      if (res.headersSent) { res.destroy(); return; }
      res.status(503).json({ message: "服务器暂时离线，请稍后重试。" });
    });
    res.on("close", () => request.destroy());
    request.end();
  };
  app.get("/api/presentation/events", proxy);
  app.use("/attachments", proxy);
  app.use("/api", (_req, res) => { res.status(403).json({ message: "观看端仅提供项目展示，不能访问维护接口。" }); });
  app.get("/edit*", (_req, res) => { res.redirect("/"); });
  const client = path.join(process.cwd(), "dist/client");
  app.use(express.static(client));
  app.get("*", (_req, res) => res.sendFile(path.join(client, "index.html")));
  return app;
}
