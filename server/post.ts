// Builds the reader-facing view of a post from both chains: Morse revisions read back from
// Walrus, Hexus events from Arc, and the label each revision earns. No key needed.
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
  postText,
  quoteHash,
  reportEntryName,
  normalize,
  type ArcEvent,
  type ReportText,
  type RevisionInput,
} from "../shared/hexus";
import { HEXUS, allEvents, postIdForRef, readPost } from "./arc";
import * as morse from "./morse";

export class Refusal extends Error {
  constructor(message: string, public status: 400 | 403 | 404 | 409 | 503 = 400) {
    super(message);
  }
}

export function pub() {
  const s = morse.state();
  if (!s) throw new Refusal("Hexus has no Morse publication yet", 409);
  return s;
}

export const usd = (v: bigint) => Number(formatUnits(v, 18));

// ------------------------------------------------------------------ reads

export const reportCache = new Map<number, any>();

async function reportTexts(reportIds: number[]): Promise<Map<number, any>> {
  const missing = reportIds.filter((id) => !reportCache.has(id));
  if (missing.length) {
    const entries = await morse.listEntries(REPORTS_COLLECTION);
    const byName = new Map(missing.map((id) => [reportEntryName(HEXUS(), id), id]));
    await Promise.all(
      entries
        .filter((e) => byName.has(e.name))
        .map(async (e) => {
          const id = byName.get(e.name)!;
          const head = e.revisions[e.publicHead ?? 0];
          const bytes = head ? await morse.readRevision(head) : null;
          if (!bytes) return;
          try {
            reportCache.set(id, { ...JSON.parse(new TextDecoder().decode(bytes)), entryId: e.id, blobObjectId: head.blobRef.kind === "blob" ? head.blobRef.blobObjectId : null });
          } catch {}
        }),
    );
  }
  return new Map(reportIds.filter((id) => reportCache.has(id)).map((id) => [id, reportCache.get(id)]));
}

export async function revisionInputs(entry: Awaited<ReturnType<typeof morse.getEntry>>) {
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

export async function buildPost(slug: string) {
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
      const stored = texts.get(e.reportId);
      const t = stored && typeof stored.quote === "string" && quoteHash(stored.quote) === e.quoteHash ? stored : undefined;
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
        morseEntryId: t?.entryId ?? null,
        check: checkEv ? { number: checkEv.checkNumber, tx: checkEv.tx, amount: usd(checkEv.amount) } : null,
        rejected: rej ? { reason: rej.reason, tx: rej.tx } : null,
      };
    }),
    activity: events.map((e) => ({ kind: e.kind, tx: e.tx, ...("amount" in e ? { amount: usd(e.amount) } : {}) })),
  };
}

export type Tally = { checks: number; ownFixes: number; dodged: number; silent: number; openReports: number; rejected: number };

export function tally(view: Awaited<ReturnType<typeof buildPost>>): Tally {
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

