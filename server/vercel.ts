// Vercel function entry (Node launcher): turns a Node request into a Web Request for the Hono app.
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { app } from "./app";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = `https://${req.headers.host ?? "localhost"}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request(url, { method: req.method, headers, body: hasBody ? (Readable.toWeb(req) as any) : undefined, duplex: "half" } as any);
  const response = await app.fetch(request);
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  if (!response.body) return res.end();
  Readable.fromWeb(response.body as any).pipe(res);
}
