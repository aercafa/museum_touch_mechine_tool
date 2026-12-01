import { EventEmitter } from "node:events";
import { nanoid } from "nanoid";
import type { RequestHandler, Response } from "express";

const events = new EventEmitter();
events.setMaxListeners(200);
const boot = nanoid(8);
let sequence = 0;
const streams = new Set<Response>();
export function trackStream(response: Response) { streams.add(response); response.on("close", () => streams.delete(response)); }
export function closeChangeStreams() { for (const response of streams) response.end(); }
export const revision = () => `${boot}:${sequence}`;
export function notifyChange() { sequence += 1; events.emit("change"); }

export const changeStream: RequestHandler = (_req, res) => {
  trackStream(res);
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  const send = () => { res.write(`data: ${JSON.stringify({ revision: revision() })}\n\n`); };
  send();
  events.on("change", send);
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 15000);
  res.on("close", () => { clearInterval(heartbeat); events.off("change", send); });
};
