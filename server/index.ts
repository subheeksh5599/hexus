// Hexus API: publishes to Morse only what an author committed on Arc, and labels every revision.
import { Hono } from "hono";
import type { Hex } from "viem";
import { formatUnits } from "viem";
import {
  POSTS_COLLECTION,
  REPORTS_COLLECTION,
  classify,
  contentHash,
  describe,
  diffLines,
  morseRef,
  parsePost,
  postBytes,
  postText,
  quoteHash,
  validSlug,
  normalize,
  type ArcEvent,
  type ReportText,
  type RevisionInput,
} from "../shared/hexus";
import { HEXUS, allEvents, arc as arcClient, eventsInTx, postIdForRef, readPost } from "./arc";
import * as morse from "./morse";

const app = new Hono();

// One Sui writer at a time: the publisher key's gas coin cannot be shared by concurrent txs.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

class Refusal extends Error {
  constructor(message: string, public status: 400 | 403 | 404 | 409 = 400) {
    super(message);
  }
}

function pub() {
  const s = morse.state();
  if (!s) throw new Refusal("Hexus has no Morse publication yet", 409);
  return s;
}

const usd = (v: bigint) => Number(formatUnits(v, 18));

// ------------------------------------------------------------------ reads

const reportCache = new Map<number, any>();

async function reportTexts(reportIds: number[]): Promise<Map<number, any>> {
  const missing = reportIds.filter((id) => !reportCache.has(id));
  if (missing.length) {
    const entries = await morse.listEntries(REPORTS_COLLECTION);
    await Promise.all(
      entries
        .filter((e) => /^report-\d+$/.test(e.name) && missing.includes(Number(e.name.slice(7))))
        .map(async (e) => {
          const head = e.revisions[e.publicHead ?? 0];
          const bytes = head ? await morse.readRevision(head) : null;
          if (!bytes) return;
          try {
            reportCache.set(Number(e.name.slice(7)), { ...JSON.parse(new TextDecoder().decode(bytes)), entryId: e.id, blobObjectId: head.blobRef.kind === "blob" ? head.blobRef.blobObjectId : null });
          } catch {}
        }),
    );
  }
  return new Map(reportIds.filter((id) => reportCache.has(id)).map((id) => [id, reportCache.get(id)]));
}

async function revisionInputs(entry: Awaited<ReturnType<typeof morse.getEntry>>) {
  return Promise.all(
    entry.revisions.map(async (r): Promise<RevisionInput & { title: string | null; body: string | null }> => {
      const bytes = await morse.readRevision(r);
      const post = bytes ? parsePost(bytes) : null;
      return {
        index: r.id,
        hash: bytes ? contentHash(bytes) : null,
        text: post ? postText(post) : bytes ? new TextDecoder().decode(bytes) : null,
        title: post?.title ?? null,
        body: post?.body ?? (bytes && !post ? new TextDecoder().decode(bytes) : null),
        suiAuthor: r.author,
        blobObjectId: String(r.blobRef.kind === "blob" ? r.blobRef.blobObjectId : r.blobRef.patchId),
      };
    }),
  );
}

async function buildPost(slug: string) {
  const s = pub();
  const entryId = await morse.findEntryId(POSTS_COLLECTION, slug);
  if (entryId === null) throw new Refusal("No such post", 404);
  const entry = await morse.getEntry(POSTS_COLLECTION, entryId);
  const ref = morseRef(s.publicationId, POSTS_COLLECTION, slug);
  const postId = await postIdForRef(ref);
  const events: ArcEvent[] = postId === null ? [] : (await allEvents()).filter((e) => e.postId === postId);
  const revs = await revisionInputs(entry);
  const reportEvents = events.filter((e): e is Extract<ArcEvent, { kind: "report" }> => e.kind === "report");
  const texts = await reportTexts(reportEvents.map((e) => e.reportId));
  const reports: ReportText[] = [...texts.entries()].filter(([id, t]) => {
    const ev = reportEvents.find((e) => e.reportId === id);
    return ev && typeof t.quote === "string" && quoteHash(t.quote) === ev.quoteHash;
  }).map(([reportId, t]) => ({ reportId, quote: normalize(t.quote) }));
  const { rows, pending } = classify(revs, events, reports);
  const onchain = postId === null ? null : await readPost(postId);

  const status = (id: number) => {
    if (events.some((e) => e.kind === "check" && e.reportId === id)) return "paid";
    if (events.some((e) => e.kind === "rejected" && e.reportId === id)) return "rejected";
    return "open";
  };

  return {
    slug,
    publicationId: s.publicationId,
    collection: POSTS_COLLECTION,
    entryId,
    morseRef: ref,
    backed: postId !== null,
    postId,
    author: onchain?.author ?? null,
    fund: onchain ? usd(onchain.fund) : 0,
    checksPaid: onchain ? Number(onchain.checksPaid) : 0,
    openReports: onchain ? Number(onchain.openReports) : 0,
    current: (() => {
      const head = revs.find((r) => r.index === (entry.publicHead ?? revs.length - 1));
      return head ? { title: head.title, body: head.body, index: head.index } : null;
    })(),
    revisions: rows.map(({ rev, result }, i) => {
      const prev = i > 0 ? rows[i - 1].rev : null;
      const full = revs.find((r) => r.index === rev.index)!;
      return {
        index: rev.index,
        hash: rev.hash,
        blobObjectId: rev.blobObjectId,
        suiAuthor: rev.suiAuthor,
        title: full.title,
        body: full.body,
        label: result.label,
        text: describe(result),
        arc: "arc" in result ? { tx: result.arc.tx, ...(result.arc.kind === "check" ? { checkNumber: result.arc.checkNumber, reporter: result.arc.reporter, reportId: result.arc.reportId } : {}) } : null,
        reportIds: "reportIds" in result ? result.reportIds : [],
        diff: prev && prev.text !== null && rev.text !== null ? diffLines(prev.text, rev.text).filter((d) => d.op !== "same") : [],
      };
    }),
    pending: pending.map((p) => ({ tx: p.arc.tx, kind: p.arc.kind, contentHash: p.arc.contentHash })),
    reports: reportEvents.map((e) => {
      const t = texts.get(e.reportId);
      const checkEv = events.find((x) => x.kind === "check" && x.reportId === e.reportId) as Extract<ArcEvent, { kind: "check" }> | undefined;
      const rej = events.find((x) => x.kind === "rejected" && x.reportId === e.reportId) as Extract<ArcEvent, { kind: "rejected" }> | undefined;
      return {
        reportId: e.reportId,
        reporter: e.reporter,
        tx: e.tx,
        status: status(e.reportId),
        quote: t?.quote ?? null,
        what: t?.what ?? null,
        fix: t?.fix ?? null,
        stored: !!t,
        quoteMatches: t ? quoteHash(t.quote) === e.quoteHash : false,
        morseEntryId: t?.entryId ?? null,
        check: checkEv ? { number: checkEv.checkNumber, tx: checkEv.tx, amount: usd(checkEv.amount) } : null,
        rejected: rej ? { reason: rej.reason, tx: rej.tx } : null,
      };
    }),
    activity: events.map((e) => ({ kind: e.kind, tx: e.tx, ...("amount" in e ? { amount: usd(e.amount) } : {}) })),
  };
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
  const [entries, events] = await Promise.all([morse.listEntries(POSTS_COLLECTION), allEvents()]);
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

type Tally = { checks: number; ownFixes: number; dodged: number; silent: number; openReports: number; rejected: number };

function tally(view: Awaited<ReturnType<typeof buildPost>>): Tally {
  const n = (l: string) => view.revisions.filter((r) => r.label === l).length;
  return {
    checks: n("paid"),
    ownFixes: n("own-fix"),
    dodged: n("dodged"),
    silent: n("silent"),
    openReports: view.reports.filter((r) => r.status === "open").length,
    rejected: view.reports.filter((r) => r.status === "rejected").length,
  };
}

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
  const name = `report-${filed.reportId}`;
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

const DIST = new URL("../web/dist/", import.meta.url).pathname;
app.get("*", async (c) => {
  const path = new URL(c.req.url).pathname;
  if (path.startsWith("/api/")) return c.json({ error: "Not found" }, 404);
  const safe = path.replace(/\.\.+/g, "").replace(/^\/+/, "");
  const f = Bun.file(DIST + (safe || "index.html"));
  if (safe && (await f.exists())) return new Response(f, { headers: safe.startsWith("assets/") ? { "cache-control": "public, max-age=31536000, immutable" } : {} });
  const index = Bun.file(DIST + "index.html");
  if (await index.exists()) return new Response(index, { headers: { "content-type": "text/html; charset=utf-8" } });
  return c.text("web/dist missing: run `bun run build`", 503);
});

const port = Number(process.env.PORT ?? 8787);
export default { port, fetch: app.fetch, idleTimeout: 120 };
console.log(`hexus on :${port} · Hexus ${process.env.HEXUS_ADDRESS ?? "(not deployed)"} · Sui publisher ${morse.publisherAddress}`);
void HEXUS;
