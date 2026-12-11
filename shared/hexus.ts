// Shared between server and browser: the exact bytes a post revision is stored as,
// the hashes committed on Arc, and the rule that labels every revision.
import { encodeAbiParameters, keccak256, toBytes, type Hex } from "viem";

export const CHECK_USDC = 2.56;
export const POSTS_COLLECTION = "posts";
export const REPORTS_COLLECTION = "reports";

export interface PostContent {
  title: string;
  body: string;
}

/** Canonical bytes of a post revision. Both sides must produce the same bytes. */
export function postBytes(c: PostContent): Uint8Array {
  const title = normalize(c.title).trim();
  const body = normalize(c.body).replace(/[ \t]+$/gm, "").trim();
  return new TextEncoder().encode(JSON.stringify({ v: 1, title, body }));
}

export function parsePost(bytes: Uint8Array): PostContent | null {
  try {
    const o = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof o?.title === "string" && typeof o?.body === "string") return { title: o.title, body: o.body };
  } catch {}
  return null;
}

export function normalize(s: string): string {
  return s.replace(/\r\n?/g, "\n").normalize("NFC");
}

export function contentHash(bytes: Uint8Array): Hex {
  return keccak256(bytes);
}

export function quoteHash(quote: string): Hex {
  return keccak256(toBytes(normalize(quote)));
}

/** Arc-side key for a Morse entry: publication + collection + entry name. */
export function morseRef(publicationId: string, collection: string, entryName: string): Hex {
  return keccak256(encodeAbiParameters([{ type: "string" }, { type: "string" }, { type: "string" }], [publicationId.toLowerCase(), collection, entryName]));
}

/** Morse entry name of a report. Scoped to the contract, so a redeploy never reuses an old report's entry. */
export function reportEntryName(hexus: string, reportId: number): string {
  return `report-${hexus.slice(2, 10).toLowerCase()}-${reportId}`;
}

export function validSlug(s: string): boolean {
  return /^[a-z0-9][a-z0-9-]{2,62}$/.test(s);
}

// ------------------------------------------------------------------ timeline

/** One event read from the Hexus contract on Arc, in chain order. */
export type ArcEvent =
  | { kind: "backed"; order: number; tx: Hex; postId: number; author: Hex; contentHash: Hex; amount: bigint }
  | { kind: "fund"; order: number; tx: Hex; postId: number; from: Hex; amount: bigint }
  | { kind: "withdrawn"; order: number; tx: Hex; postId: number; amount: bigint }
  | { kind: "report"; order: number; tx: Hex; postId: number; reportId: number; reporter: Hex; quoteHash: Hex }
  | { kind: "check"; order: number; tx: Hex; postId: number; reportId: number; reporter: Hex; checkNumber: number; contentHash: Hex; amount: bigint }
  | { kind: "rejected"; order: number; tx: Hex; postId: number; reportId: number; reason: string }
  | { kind: "edit"; order: number; tx: Hex; postId: number; contentHash: Hex; note: string };

export interface RevisionInput {
  index: number;
  /** keccak256 of the bytes read back from Walrus; null if the bytes could not be read. */
  hash: Hex | null;
  text: string | null;
  suiAuthor: string;
  blobObjectId: string;
}

export interface ReportText {
  reportId: number;
  quote: string;
}

export type RevisionLabel =
  | { label: "original"; arc: ArcEvent }
  | { label: "paid"; arc: Extract<ArcEvent, { kind: "check" }> }
  | { label: "own-fix"; arc: Extract<ArcEvent, { kind: "edit" }> }
  | { label: "dodged"; arc: Extract<ArcEvent, { kind: "edit" }>; reportIds: number[] }
  | { label: "silent"; reportIds: number[] }
  | { label: "unreadable" };

export interface PendingCommit {
  arc: Extract<ArcEvent, { kind: "check" | "edit" }>;
}

/**
 * Label every Morse revision of a backed post against the commitments on Arc.
 *
 * - revision 0 must match the hash committed when the post was backed;
 * - a later revision matching a CheckPaid commitment is a paid correction;
 * - one matching an EditRecorded commitment is the author's own fix, unless it removes
 *   text a reader had reported before that commitment and the report was not paid
 *   ("dodged");
 * - anything else is a silent edit: written to Morse with no record on Arc.
 * Each commitment can account for at most one revision.
 */
export function classify(
  revisions: RevisionInput[],
  events: ArcEvent[],
  reports: ReportText[],
): { rows: { rev: RevisionInput; result: RevisionLabel }[]; pending: PendingCommit[] } {
  const backed = events.find((e) => e.kind === "backed");
  const used = new Set<number>(); // event order numbers already matched
  const quoteById = new Map(reports.map((r) => [r.reportId, r.quote]));
  const paidIds = new Set(events.filter((e) => e.kind === "check").map((e) => (e as any).reportId as number));
  const rows: { rev: RevisionInput; result: RevisionLabel }[] = [];

  const sorted = [...revisions].sort((a, b) => a.index - b.index);
  for (let i = 0; i < sorted.length; i++) {
    const rev = sorted[i];
    if (rev.hash === null) {
      rows.push({ rev, result: { label: "unreadable" } });
      continue;
    }
    if (i === 0 && backed && backed.contentHash === rev.hash) {
      used.add(backed.order);
      rows.push({ rev, result: { label: "original", arc: backed } });
      continue;
    }
    const prevText = i > 0 ? sorted[i - 1].text : null;
    const removedReports = (before: number): number[] => {
      if (prevText === null || rev.text === null) return [];
      const out: number[] = [];
      for (const e of events) {
        if (e.kind !== "report" || e.order > before || paidIds.has(e.reportId)) continue;
        const q = quoteById.get(e.reportId);
        if (q && prevText.includes(q) && !rev.text.includes(q)) out.push(e.reportId);
      }
      return out;
    };
    const match = events.find(
      (e) => (e.kind === "check" || e.kind === "edit") && e.contentHash === rev.hash && !used.has(e.order),
    ) as Extract<ArcEvent, { kind: "check" | "edit" }> | undefined;
    if (match) {
      used.add(match.order);
      if (match.kind === "check") rows.push({ rev, result: { label: "paid", arc: match } });
      else {
        const dodged = removedReports(match.order);
        rows.push({ rev, result: dodged.length ? { label: "dodged", arc: match, reportIds: dodged } : { label: "own-fix", arc: match } });
      }
      continue;
    }
    rows.push({ rev, result: { label: "silent", reportIds: removedReports(Number.MAX_SAFE_INTEGER) } });
  }

  const pending = events
    .filter((e): e is Extract<ArcEvent, { kind: "check" | "edit" }> => (e.kind === "check" || e.kind === "edit") && !used.has(e.order))
    .map((arc) => ({ arc }));
  return { rows, pending };
}

/** Plain-words line for each label, shown on the post page. */
export function describe(result: RevisionLabel): string {
  switch (result.label) {
    case "original":
      return "Original, as backed on Arc";
    case "paid":
      return `Correction paid: check #${hexCheck(result.arc.checkNumber)} to the reader who found it`;
    case "own-fix":
      return `Author's own edit, recorded on Arc${result.arc.note ? `: “${result.arc.note}”` : ""}`;
    case "dodged":
      return `Changed text a reader had reported, without paying the check`;
    case "silent":
      return "Silent edit: changed on Walrus with no record on Arc";
    case "unreadable":
      return "Content could not be read from Walrus (expired or unavailable)";
  }
}

export function hexCheck(n: number): string {
  return "0x" + n.toString(16).toUpperCase().padStart(2, "0");
}

/** Line-level diff (LCS) for showing what a revision changed. */
export function diffLines(a: string, b: string): { op: "same" | "add" | "del"; text: string }[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { op: "same" | "add" | "del"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) out.push({ op: "same", text: x[i++] }), j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: "del", text: x[i++] });
    else out.push({ op: "add", text: y[j++] });
  }
  while (i < n) out.push({ op: "del", text: x[i++] });
  while (j < m) out.push({ op: "add", text: y[j++] });
  return out;
}

export function postText(c: PostContent): string {
  return `${c.title}\n\n${c.body}`;
}
