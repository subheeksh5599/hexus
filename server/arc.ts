// Reads the Hexus contract on Arc testnet and turns its logs into ArcEvents.
import { createPublicClient, http, parseEventLogs, type Hex, type Log } from "viem";
import { arcTestnet } from "viem/chains";
import { hexusAbi } from "../shared/abi";
import type { ArcEvent } from "../shared/hexus";
import { env } from "./env";

// Public RPC rate-limits bursts (429): batch contract reads into one multicall and retry with backoff.
export const arc = createPublicClient({
  chain: arcTestnet,
  batch: { multicall: { wait: 16 } },
  transport: http(process.env.ARC_RPC_URL ?? arcTestnet.rpcUrls.default.http[0], { retryCount: 6, retryDelay: 400, timeout: 20_000 }),
});
export const HEXUS = () => env("HEXUS_ADDRESS") as Hex;
const DEPLOY_BLOCK = () => BigInt(env("HEXUS_DEPLOY_BLOCK"));
const CHUNK = 9_000n;

let cache: { to: bigint; events: ArcEvent[] } | null = null;
let inflight: Promise<ArcEvent[]> | null = null;

function order(l: Log): number {
  return Number(l.blockNumber!) * 100_000 + Number(l.logIndex!);
}

export function toEvent(l: any): ArcEvent | null {
  const a = l.args;
  const base = { order: order(l), tx: l.transactionHash as Hex };
  switch (l.eventName) {
    case "PostBacked":
      return { kind: "backed", ...base, postId: Number(a.postId), author: a.author, contentHash: a.contentHash, amount: a.amount };
    case "FundAdded":
      return { kind: "fund", ...base, postId: Number(a.postId), from: a.from, amount: a.amount };
    case "FundWithdrawn":
      return { kind: "withdrawn", ...base, postId: Number(a.postId), amount: a.amount };
    case "ReportFiled":
      return { kind: "report", ...base, postId: Number(a.postId), reportId: Number(a.reportId), reporter: a.reporter, quoteHash: a.quoteHash };
    case "CheckPaid":
      return { kind: "check", ...base, postId: Number(a.postId), reportId: Number(a.reportId), reporter: a.reporter, checkNumber: Number(a.checkNumber), contentHash: a.contentHash, amount: a.amount };
    case "ReportRejected":
      return { kind: "rejected", ...base, postId: Number(a.postId), reportId: Number(a.reportId), reason: a.reason };
    case "EditRecorded":
      return { kind: "edit", ...base, postId: Number(a.postId), contentHash: a.contentHash, note: a.note };
  }
  return null;
}

/** All Hexus events so far, incrementally fetched. */
export async function allEvents(): Promise<ArcEvent[]> {
  if (inflight) return inflight;
  inflight = (async () => {
    const head = await arc.getBlockNumber();
    let from = cache ? cache.to + 1n : DEPLOY_BLOCK();
    const events = cache ? [...cache.events] : [];
    while (from <= head) {
      const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head;
      const logs = await arc.getLogs({ address: HEXUS(), fromBlock: from, toBlock: to });
      for (const l of parseEventLogs({ abi: hexusAbi, logs })) {
        const e = toEvent(l);
        if (e) events.push(e);
      }
      from = to + 1n;
    }
    events.sort((a, b) => a.order - b.order);
    cache = { to: head, events };
    return events;
  })().finally(() => (inflight = null));
  return inflight;
}

/** Hexus events emitted by one transaction, after confirming it succeeded against our contract. */
export async function eventsInTx(hash: Hex): Promise<{ from: Hex; events: ArcEvent[] }> {
  const receipt = await arc.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success") throw new Error("That Arc transaction failed");
  if (receipt.to?.toLowerCase() !== HEXUS().toLowerCase()) throw new Error("That Arc transaction was not sent to Hexus");
  const logs = parseEventLogs({ abi: hexusAbi, logs: receipt.logs.filter((l) => l.address.toLowerCase() === HEXUS().toLowerCase()) });
  return { from: receipt.from, events: logs.map(toEvent).filter((e): e is ArcEvent => e !== null) };
}

export async function readPost(postId: number) {
  return arc.readContract({ address: HEXUS(), abi: hexusAbi, functionName: "posts", args: [BigInt(postId)] });
}

export async function postIdForRef(ref: Hex): Promise<number | null> {
  const v = await arc.readContract({ address: HEXUS(), abi: hexusAbi, functionName: "postIdByRef", args: [ref] });
  return v === 0n ? null : Number(v - 1n);
}
