// Real end-to-end run on Arc testnet + Sui/Walrus testnet, through the running Hexus API.
//
//   author backs a post  →  reader reports a mistake  →  author fixes it and pays the check
//   reader reports another line → author "fixes" it as an own edit (dodged)
//   a revision written straight to Morse with no Arc record (silent)
//
// Usage: bun --env-file=.env scripts/e2e.ts [--api http://localhost:8787]
import { createWalletClient, http, parseEther, formatEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";
import { appendFileSync } from "node:fs";
import { hexusAbi } from "../shared/abi";
import { POSTS_COLLECTION, contentHash, morseRef, postBytes, quoteHash, type PostContent } from "../shared/hexus";
import { arc } from "../server/arc";
import { env } from "../server/env";

const API = process.argv.includes("--api") ? process.argv[process.argv.indexOf("--api") + 1] : "http://localhost:8787";
const HEXUS = env("HEXUS_ADDRESS") as Hex;
const EXPLORER = "https://explorer.testnet.arc.io/tx/";
const ENV = new URL("../.env", import.meta.url).pathname;

function key(name: string): Hex {
  if (process.env[name]) return process.env[name] as Hex;
  const k = generatePrivateKey();
  appendFileSync(ENV, `${name}=${k}\n`);
  process.env[name] = k;
  return k;
}

const deployer = privateKeyToAccount(env("ARC_DEPLOYER_KEY") as Hex);
const author = privateKeyToAccount(key("E2E_AUTHOR_KEY"));
const reader = privateKeyToAccount(key("E2E_READER_KEY"));
const wallet = (acct: typeof author) => createWalletClient({ account: acct, chain: arcTestnet, transport: http(arcTestnet.rpcUrls.default.http[0]) });

const log: { step: string; arc?: string; result?: string }[] = [];

async function topUp(to: Hex, want: bigint) {
  const have = await arc.getBalance({ address: to });
  if (have >= want) return;
  const hash = await wallet(deployer).sendTransaction({ to, value: want - have });
  await arc.waitForTransactionReceipt({ hash });
  log.push({ step: `fund ${to.slice(0, 8)}… with ${formatEther(want - have)} USDC`, arc: hash });
}

async function call(acct: typeof author, functionName: any, args: any[], value?: bigint): Promise<Hex> {
  const { request } = await arc.simulateContract({ address: HEXUS, abi: hexusAbi, functionName, args, account: acct, value } as any);
  const hash = await wallet(acct).writeContract(request as any);
  const r = await arc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${functionName} failed: ${hash}`);
  return hash;
}

async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error}`);
  return j;
}

const cfg = await api("/api/config");
if (!cfg.publicationId) throw new Error("Server has no Morse publication; run scripts/setup-morse.ts");

await topUp(author.address, parseEther("6"));
await topUp(reader.address, parseEther("0.3"));

const slug = `deposit-rules-${Date.now().toString(36)}`;
const v0: PostContent = {
  title: "What a landlord can keep from your deposit",
  body: [
    "In most cities the deposit is capped at 3 months of rent.",
    "The landlord must return it within 60 days of the keys coming back.",
    "Normal wear and tear cannot be deducted: faded paint, small scuffs, worn carpet.",
    "Keep dated photos of every room on the day you move in.",
  ].join("\n"),
};
const v1: PostContent = { ...v0, body: v0.body.replace("3 months of rent", "2 months of rent") };
const v2: PostContent = { ...v1, body: v1.body.replace("within 60 days", "within 30 days") };
const v3: PostContent = { ...v2, body: v2.body.replace("Keep dated photos of every room", "Keep photos of the rooms") };

// 1. author backs the post on Arc, then Hexus publishes revision 0 to Walrus through Morse
const ref = morseRef(cfg.publicationId, POSTS_COLLECTION, slug);
const backTx = await call(author, "backPost", [ref, contentHash(postBytes(v0))], parseEther("5.12"));
const created = await api("/api/posts", { slug, ...v0, arcTx: backTx });
log.push({ step: "author backs the post with 5.12 USDC; revision 0 stored on Walrus", arc: backTx, result: `Morse entry ${created.entryId} · Sui ${created.suiTx}` });
const postId = Number((await arc.readContract({ address: HEXUS, abi: hexusAbi, functionName: "postIdByRef", args: [ref] })) - 1n);

// 2. reader reports a wrong number
const q1 = "3 months of rent";
const rep1Tx = await call(reader, "fileReport", [BigInt(postId), quoteHash(q1)]);
const rep1 = await api("/api/reports", { slug, quote: q1, what: "The cap in most cities is two months, not three.", fix: "2 months of rent", arcTx: rep1Tx });
log.push({ step: `reader reports “${q1}”`, arc: rep1Tx, result: `report ${rep1.reportId} stored on Walrus (Morse entry ${rep1.entryId})` });

// 3. author fixes it and pays the check in the same Arc transaction
const readerBefore = await arc.getBalance({ address: reader.address });
const payTx = await call(author, "payCheck", [BigInt(rep1.reportId), contentHash(postBytes(v1))]);
const rev1 = await api(`/api/posts/${slug}/revisions`, { ...v1, arcTx: payTx });
const readerAfter = await arc.getBalance({ address: reader.address });
log.push({ step: "author fixes it and pays the check", arc: payTx, result: `reader +${formatEther(readerAfter - readerBefore)} USDC · revision ${rev1.revisionId} on Walrus` });

// 4. reader reports a second line; the author changes it as an "own edit" instead of paying
const q2 = "within 60 days";
const rep2Tx = await call(reader, "fileReport", [BigInt(postId), quoteHash(q2)]);
const rep2 = await api("/api/reports", { slug, quote: q2, what: "The legal deadline is 30 days after the keys are returned.", fix: "within 30 days", arcTx: rep2Tx });
log.push({ step: `reader reports “${q2}”`, arc: rep2Tx, result: `report ${rep2.reportId} stored on Walrus` });
const dodgeTx = await call(author, "recordEdit", [BigInt(postId), contentHash(postBytes(v2)), "tidied wording"]);
const rev2 = await api(`/api/posts/${slug}/revisions`, { ...v2, arcTx: dodgeTx });
log.push({ step: "author changes the reported line as an own edit, no check", arc: dodgeTx, result: `revision ${rev2.revisionId} on Walrus` });

// 5. a revision written straight to Morse with the publisher key, never recorded on Arc
const morse = await import("../server/morse");
const entryId = await morse.findEntryId(POSTS_COLLECTION, slug);
const silent = await morse.addRevision(POSTS_COLLECTION, entryId!, postBytes(v3));
log.push({ step: "a revision written straight to Morse, bypassing Hexus", result: `revision ${silent.revisionId} · Sui ${silent.digest}` });

// 6. what any reader now sees
const view = await api(`/api/posts/${slug}`);
const labels = view.revisions.map((r: any) => r.label);
const expected = ["original", "paid", "dodged", "silent"];

console.log(`\nPost: ${API}/p/${slug}\nPublication ${cfg.publicationId} · entry ${view.entryId} · Arc post ${postId}\n`);
for (const l of log) console.log(`• ${l.step}${l.arc ? `\n    ${EXPLORER}${l.arc}` : ""}${l.result ? `\n    ${l.result}` : ""}`);
console.log("\nRevision labels:");
for (const r of view.revisions) console.log(`  #${r.index} ${r.label.padEnd(9)} ${r.text}`);
console.log(`\nReports: ${view.reports.map((r: any) => `#${r.reportId} ${r.status}`).join(", ")} · fund left ${view.fund} USDC`);

if (JSON.stringify(labels) !== JSON.stringify(expected)) {
  console.error(`\nFAIL: expected ${expected.join(",")} got ${labels.join(",")}`);
  process.exit(1);
}
if (readerAfter - readerBefore !== parseEther("2.56")) {
  console.error("\nFAIL: reader was not paid exactly 2.56 USDC");
  process.exit(1);
}
console.log("\nPASS: original → paid → dodged → silent, reader paid exactly 2.56 USDC");
