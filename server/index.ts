// Local / self-hosted entry: the API plus the landing at / and the dashboard at /dashboard/.
import { app } from "./app";
import * as morse from "./morse";

// ------------------------------------------------------------------ web

// Two static surfaces on one origin: the landing at / and the dashboard at /dashboard/.
const ROOT = new URL("../", import.meta.url).pathname;
const LANDING = ROOT + "site/landing/";
const DASHBOARD = ROOT + "dashboard/dist/";

async function serveFrom(dir: string, rel: string, fallback: string | null) {
  const safe = rel.split("/").filter((p) => p && p !== "." && p !== "..").join("/");
  const f = Bun.file(dir + (safe || "index.html"));
  if (await f.exists()) {
    const immutable = /^(assets|_next\/static)\//.test(safe);
    return new Response(f, { headers: immutable ? { "cache-control": "public, max-age=31536000, immutable" } : {} });
  }
  if (fallback) {
    const idx = Bun.file(dir + fallback);
    if (await idx.exists()) return new Response(idx, { status: fallback === "404.html" ? 404 : 200, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  return null;
}

app.get("/dashboard", (c) => c.redirect("/dashboard/", 301));
app.get("*", async (c) => {
  const path = decodeURIComponent(new URL(c.req.url).pathname);
  if (path.startsWith("/api/")) return c.json({ error: "Not found" }, 404);
  if (path.startsWith("/dashboard/")) {
    return (await serveFrom(DASHBOARD, path.slice("/dashboard/".length), "index.html")) ?? c.text("dashboard/dist missing: run `bun run build:dashboard`", 503);
  }
  // Old reader links (/p/<slug>) open the post in the dashboard.
  const post = path.match(/^\/p\/([a-z0-9-]+)\/?$/);
  if (post) return c.redirect(`/dashboard/#/posts/${post[1]}`, 301);
  return (await serveFrom(LANDING, path.slice(1), "404.html")) ?? (await serveFrom(LANDING, "", null)) ?? c.text("site/landing missing: run `python3 scripts/site/reskin.py`", 503);
});

const port = Number(process.env.PORT ?? 8787);
export default { port, fetch: app.fetch, idleTimeout: 120 };
console.log(`hexus on :${port} · Hexus ${process.env.HEXUS_ADDRESS ?? "(not deployed)"} · Sui publisher ${morse.publisherAddress}`);
