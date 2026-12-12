// Hexus API: publishes to Morse only what an author committed on Arc, and labels every revision.
import { Hono } from "hono";
import type { Hex } from "viem";
import {
  POSTS_COLLECTION,
  REPORTS_COLLECTION,
  contentHash,
  diffLines,
  morseRef,
  parsePost,
  postBytes,
  quoteHash,
  reportEntryName,
  validSlug,
  normalize,
  type ArcEvent,
} from "../shared/hexus";
import { HEXUS, allEvents, arc as arcClient, eventsInTx, postIdForRef, readPost } from "./arc";
import { Refusal, buildPost, pub, reportCache, revisionInputs, tally, type Tally } from "./post";
import * as morse from "./morse";

const app = new Hono();

// One Sui writer at a time: the publisher key's gas coin cannot be shared by concurrent txs.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

app.get("/api/config", (c) => {
  const s = morse.state();
  return c.json({
    hexus: process.env.HEXUS_ADDRESS ?? null,
    chainId: 5042002,
    arcExplorer: "https://explorer.testnet.arc.io",
    suiExplorer: "https://suiscan.xyz/testnet",
    walrusAggregator: "https://aggregator.walrus-testnet.walrus.space",
    publicationId: s?.publicationId ?? null,
    morseSlug: s?.slug ?? null,
    publisher: morse.publisherAddress,
    check: 2.56,
    deposit: 0.32,
  });
});

/** What is live right now, read from both chains. */
app.get("/api/health", async (c) => {
  const s = morse.state();
  const [bal, head, events] = await Promise.all([
    morse.suiBalances().catch(() => null),
    arcClient.getBlockNumber().catch(() => null),
    process.env.HEXUS_ADDRESS ? allEvents().catch(() => null) : null,
  ]);
  return c.json({
    arc: { contract: process.env.HEXUS_ADDRESS ?? null, head: head?.toString() ?? null, events: events?.length ?? null, checks: events?.filter((e) => e.kind === "check").length ?? null },
    morse: { publicationId: s?.publicationId ?? null, publisher: morse.publisherAddress, sui: bal?.SUI ?? null, wal: bal?.WAL ?? null },
    ready: !!(s && process.env.HEXUS_ADDRESS && bal && bal.WAL > 0),
  });
});

app.get("/api/posts", async (c) => {
  const s = pub();
  const [all, events] = await Promise.all([morse.listEntries(POSTS_COLLECTION), allEvents()]);
  // Test runs leave posts behind. HEXUS_UNLISTED hides them from lists; their pages stay readable.
  const unlisted = new Set((process.env.HEXUS_UNLISTED ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  const entries = c.req.query("all") ? all : all.filter((e) => !unlisted.has(e.name));
  const out = await Promise.all(
    entries.map(async (e) => {
      const ref = morseRef(s.publicationId, POSTS_COLLECTION, e.name);
      const postId = await postIdForRef(ref);
      const mine = postId === null ? [] : events.filter((x) => x.postId === postId);
      const head = e.revisions[e.publicHead ?? e.revisions.length - 1];
      const bytes = head ? await morse.readRevision(head) : null;
      const post = bytes ? parsePost(bytes) : null;
      return {
        slug: e.name,
        entryId: e.id,
        title: post?.title ?? e.name,
        excerpt: post?.body.slice(0, 180) ?? "",
        revisions: e.revisions.length,
        backed: postId !== null,
        checks: mine.filter((x) => x.kind === "check").length,
        reports: mine.filter((x) => x.kind === "report").length,
      };
    }),
  );
  return c.json(out.reverse());
});

app.get("/api/posts/:slug", async (c) => c.json(await buildPost(c.req.param("slug"))));

/** An author's record across every post they backed: what they paid, what they dodged. */
app.get("/api/authors/:address", async (c) => {
  const address = c.req.param("address").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) throw new Refusal("Author must be a 0x address");
  const s = pub();
  const events = await allEvents();
  const mine = new Set(events.filter((e) => e.kind === "backed" && e.author.toLowerCase() === address).map((e) => e.postId));
  const entries = await morse.listEntries(POSTS_COLLECTION);
  const slugs: string[] = [];
  for (const e of entries) {
    const postId = await postIdForRef(morseRef(s.publicationId, POSTS_COLLECTION, e.name));
    if (postId !== null && mine.has(postId)) slugs.push(e.name);
  }
  const posts = await Promise.all(slugs.map((slug) => buildPost(slug)));
  const rows = posts.map((v) => ({ slug: v.slug, title: v.current?.title ?? v.slug, fund: v.fund, ...tally(v) }));
  const total = rows.reduce(
    (a, r) => ({ checks: a.checks + r.checks, ownFixes: a.ownFixes + r.ownFixes, dodged: a.dodged + r.dodged, silent: a.silent + r.silent, openReports: a.openReports + r.openReports, rejected: a.rejected + r.rejected }),
    { checks: 0, ownFixes: 0, dodged: 0, silent: 0, openReports: 0, rejected: 0 } as Tally,
  );
  const paidTo = new Set(events.filter((e) => e.kind === "check" && mine.has(e.postId)).map((e) => (e as any).reporter.toLowerCase()));
  return c.json({ address, posts: rows, total, paidToWallets: paidTo.size, usdcPaid: Math.round(total.checks * 2.56 * 100) / 100 });
});

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Embeddable badge for any site: live counts read from Arc and Walrus. */
app.get("/api/badge/:file", async (c) => {
  const file = c.req.param("file");
  if (!file.endsWith(".svg")) throw new Refusal("Badge must end in .svg", 404);
  const view = await buildPost(file.slice(0, -4));
  const t = tally(view);
  const bad = t.dodged + t.silent;
  const right = `${t.checks} check${t.checks === 1 ? "" : "s"} paid · ${bad === 0 ? "no silent edits" : `${bad} unpaid edit${bad === 1 ? "" : "s"}`}`;
  const left = "hexus";
  const lw = 46;
  const rw = Math.round(right.length * 6.4) + 16;
  const color = !view.backed ? "#8a8a8a" : bad > 0 ? "#c4302b" : "#2f7d4f";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="${esc(left)}: ${esc(right)}"><title>${esc(left)}: ${esc(right)}</title><rect width="${lw}" height="20" fill="#1b1b1b"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14" text-anchor="middle">${left}</text><text x="${lw + rw / 2}" y="14" text-anchor="middle">${esc(right)}</text></g></svg>`;
  return c.body(svg, 200, { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "max-age=60" });
});

/** Any Morse entry, from any publication: revision history with diffs, read from Sui + Walrus. */
app.get("/api/track", async (c) => {
  const publicationId = c.req.query("publication") ?? "";
  const collection = c.req.query("collection") ?? "";
  const entryId = Number(c.req.query("entry"));
  if (!/^0x[0-9a-fA-F]{64}$/.test(publicationId)) throw new Refusal("Publication id must be 0x followed by 64 hex characters");
  if (!collection) throw new Refusal("Collection name is required");
  if (!Number.isInteger(entryId) || entryId < 0) throw new Refusal("Entry id must be a whole number");
  let entry;
  try {
    entry = await morse.getEntry(collection, entryId, publicationId);
  } catch (e: any) {
    throw new Refusal(`Morse has no entry ${entryId} in “${collection}” of that publication`, 404);
  }
  const revs = await revisionInputs(entry);
  return c.json({
    publicationId,
    collection,
    entryId,
    name: entry.name,
    publicHead: entry.publicHead,
    revisions: revs.map((r, i) => ({
      index: r.index,
      hash: r.hash,
      suiAuthor: r.suiAuthor,
      blobObjectId: r.blobObjectId,
      title: r.title,
      body: r.body,
      readable: r.hash !== null,
      diff: i > 0 && revs[i - 1].text !== null && r.text !== null ? diffLines(revs[i - 1].text!, r.text!).filter((d) => d.op !== "same") : [],
    })),
  });
});

// ------------------------------------------------------------------ writes (each one needs an Arc tx first)

const titleOk = (t: unknown) => typeof t === "string" && t.trim().length >= 3 && t.length <= 160;
const bodyOk = (b: unknown) => typeof b === "string" && b.trim().length >= 20 && b.length <= 40_000;
const txOk = (h: unknown): h is Hex => typeof h === "string" && /^0x[0-9a-fA-F]{64}$/.test(h);

app.post("/api/posts", async (c) => {
  const s = pub();
  const { slug, title, body, arcTx } = await c.req.json<any>();
  if (!validSlug(slug)) throw new Refusal("Address must be 3–63 lowercase letters, digits or dashes");
  if (!titleOk(title)) throw new Refusal("Title must be 3–160 characters");
  if (!bodyOk(body)) throw new Refusal("Post must be at least 20 characters");
  if (!txOk(arcTx)) throw new Refusal("Missing the Arc transaction that backs this post");
  const bytes = postBytes({ title, body });
  const ref = morseRef(s.publicationId, POSTS_COLLECTION, slug);
  const { events } = await eventsInTx(arcTx);
  const backed = events.find((e) => e.kind === "backed") as Extract<ArcEvent, { kind: "backed" }> | undefined;
  if (!backed) throw new Refusal("That Arc transaction did not back a post");
  const onchain = await readPost(backed.postId);
  if (onchain.morseRef.toLowerCase() !== ref.toLowerCase()) throw new Refusal("That backing is for a different post address");
  if (backed.contentHash !== contentHash(bytes)) throw new Refusal("The text differs from what was committed on Arc", 409);

  return c.json(
    await serial(async () => {
      const existing = await morse.findEntryId(POSTS_COLLECTION, slug);
      if (existing !== null) return { slug, entryId: existing, already: true };
      const r = await morse.addEntry(POSTS_COLLECTION, slug, bytes);
      return { slug, entryId: r.entryId, suiTx: r.digest };
    }),
  );
});

app.post("/api/posts/:slug/revisions", async (c) => {
  const s = pub();
  const slug = c.req.param("slug");
  const { title, body, arcTx } = await c.req.json<any>();
  if (!titleOk(title)) throw new Refusal("Title must be 3–160 characters");
  if (!bodyOk(body)) throw new Refusal("Post must be at least 20 characters");
  if (!txOk(arcTx)) throw new Refusal("Missing the Arc transaction that records this revision");
  const entryId = await morse.findEntryId(POSTS_COLLECTION, slug);
  if (entryId === null) throw new Refusal("No such post", 404);
  const postId = await postIdForRef(morseRef(s.publicationId, POSTS_COLLECTION, slug));
  if (postId === null) throw new Refusal("This post is not backed on Arc", 409);
  const bytes = postBytes({ title, body });
  const hash = contentHash(bytes);
  const { from, events } = await eventsInTx(arcTx);
  const commit = events.find((e) => (e.kind === "check" || e.kind === "edit") && e.postId === postId && e.contentHash === hash);
  if (!commit) throw new Refusal("That Arc transaction does not commit this exact text for this post", 409);
  const onchain = await readPost(postId);
  if (from.toLowerCase() !== onchain.author.toLowerCase()) throw new Refusal("Only the post's author can record a revision", 403);

  return c.json(
    await serial(async () => {
      // Idempotent: one Walrus revision per commitment with this hash.
      const entry = await morse.getEntry(POSTS_COLLECTION, entryId);
      const revs = await revisionInputs(entry);
      const have = revs.filter((r) => r.hash === hash).length;
      const all = (await allEvents()).filter((e) => e.postId === postId && (e.kind === "check" || e.kind === "edit") && e.contentHash === hash).length;
      const committed = Math.max(all, 1);
      if (have >= committed) return { slug, already: true };
      const r = await morse.addRevision(POSTS_COLLECTION, entryId, bytes);
      return { slug, revisionId: r.revisionId, suiTx: r.digest, blobId: r.blobId };
    }),
  );
});

app.post("/api/reports", async (c) => {
  const s = pub();
  const { slug, quote, what, fix, arcTx } = await c.req.json<any>();
  if (typeof quote !== "string" || quote.trim().length < 3 || quote.length > 600) throw new Refusal("Select the exact words that are wrong (3–600 characters)");
  if (typeof what !== "string" || what.trim().length < 5 || what.length > 2000) throw new Refusal("Say what is wrong (at least 5 characters)");
  if (fix !== undefined && (typeof fix !== "string" || fix.length > 2000)) throw new Refusal("Suggested fix is too long");
  if (!txOk(arcTx)) throw new Refusal("Missing the Arc transaction that files this report");
  const postId = await postIdForRef(morseRef(s.publicationId, POSTS_COLLECTION, slug));
  if (postId === null) throw new Refusal("This post is not backed on Arc", 409);
  const { from, events } = await eventsInTx(arcTx);
  const filed = events.find((e) => e.kind === "report" && e.postId === postId) as Extract<ArcEvent, { kind: "report" }> | undefined;
  if (!filed) throw new Refusal("That Arc transaction did not file a report on this post");
  if (filed.quoteHash !== quoteHash(quote)) throw new Refusal("The quoted words differ from what was filed on Arc", 409);
  const name = reportEntryName(HEXUS(), filed.reportId);
  const doc = { v: 1, reportId: filed.reportId, post: slug, quote: normalize(quote), what: what.trim(), fix: (fix ?? "").trim(), reporter: from, arcTx };
  return c.json(
    await serial(async () => {
      const existing = await morse.findEntryId(REPORTS_COLLECTION, name);
      if (existing !== null) return { reportId: filed.reportId, entryId: existing, already: true };
      const r = await morse.addEntry(REPORTS_COLLECTION, name, new TextEncoder().encode(JSON.stringify(doc)));
      reportCache.delete(filed.reportId);
      return { reportId: filed.reportId, entryId: r.entryId, suiTx: r.digest };
    }),
  );
});

app.onError((err, c) => {
  if (err instanceof Refusal) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: `Unexpected: ${err.message}` }, 502);
});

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
void HEXUS;
