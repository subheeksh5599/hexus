// Re-read a Hexus post from the chains alone: no server, no keys.
// Morse revisions come from Sui, their bytes from the public Walrus aggregator, the commitments
// from the Hexus contract's logs on Arc. Every revision is re-hashed and labelled here.
//
// Usage: bun --env-file=.env.example scripts/verify.ts <slug>
import { POSTS_COLLECTION } from "../shared/hexus";
import { buildPost, tally } from "../server/post";

const slug = process.argv[2];
if (!slug) {
  console.error("usage: bun --env-file=.env.example scripts/verify.ts <slug>");
  process.exit(2);
}

const v = await buildPost(slug);
const short = (h: string | null | undefined) => (h ? `${h.slice(0, 10)}…` : "—");
console.log(`post       ${slug}`);
console.log(`morse      publication ${v.publicationId} · ${POSTS_COLLECTION} entry ${v.entryId}`);
console.log(`arc        post ${v.postId ?? "not backed"} · author ${v.author ?? "—"} · fund ${v.fund} USDC`);
console.log("");
for (const r of v.revisions) {
  console.log(`rev ${r.index}  ${r.label.padEnd(10)} bytes ${short(r.hash)}  blob ${short(r.blobObjectId)}  arc ${short(r.arc?.tx)}`);
  console.log(`        ${r.text}`);
  for (const d of r.diff) console.log(`        ${d.op === "add" ? "+" : "-"} ${d.text}`);
}
console.log("");
for (const r of v.reports) console.log(`report ${r.reportId}  ${r.status.padEnd(8)} “${r.quote ?? "?"}”${r.rejected ? `  reason: ${r.rejected.reason}` : ""}${r.check ? `  check #${r.check.number}` : ""}`);
const t = tally(v);
console.log(`\nchecks ${t.checks} · own fixes ${t.ownFixes} · dodged ${t.dodged} · silent ${t.silent} · open reports ${t.openReports}`);
process.exit(0);
