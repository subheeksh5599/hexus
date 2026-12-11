// One-time setup of the Sui side:
//   1. swap part of the publisher's testnet SUI for WAL (Walrus storage is paid in WAL),
//   2. create the Hexus publication on Morse with its `posts` and `reports` collections.
// Usage: bun --env-file=.env scripts/setup-morse.ts [--wal-sui 1.5]
import { Transaction } from "@mysten/sui/transactions";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { sui, setupPublication, publisherAddress, state } from "../server/morse";
import { env } from "../server/env";

if (!publisherAddress) throw new Error("Set SUI_PUBLISHER_KEY in .env (bun scripts/gen-keys.ts)");

const WAL_EXCHANGE_PKG = "0x82593828ed3fcb8c6a235eac9abd0adbe9c5f9bbffa9b1e7a45cdd884481ef9f";
const WAL_EXCHANGE = "0xf4d164ea2def5fe07dc573992a029e010dba09b1a8dcbc44c5c2e79567f39073";
const WAL_TYPE_SUFFIX = "::wal::WAL";
const MIST = 1_000_000_000n;

const arg = process.argv.indexOf("--wal-sui");
const swapSui = arg > 0 ? Number(process.argv[arg + 1]) : 1;

async function balances() {
  const all = await sui.listBalances({ owner: publisherAddress! });
  const out: Record<string, bigint> = {};
  for (const b of all.balances) out[b.coinType.endsWith(WAL_TYPE_SUFFIX) ? "WAL" : b.coinType.endsWith("::sui::SUI") ? "SUI" : b.coinType] = BigInt(b.balance);
  return out;
}

const fmt = (v: bigint | undefined) => (Number(v ?? 0n) / 1e9).toFixed(3);

const before = await balances();
console.log(`publisher ${publisherAddress}  SUI ${fmt(before.SUI)}  WAL ${fmt(before.WAL)}`);
if ((before.SUI ?? 0n) < MIST / 2n) {
  console.error("Needs testnet SUI first: https://faucet.sui.io → testnet → the address above.");
  process.exit(2);
}

if ((before.WAL ?? 0n) < MIST / 2n && swapSui > 0) {
  const keypair = Ed25519Keypair.fromSecretKey(env("SUI_PUBLISHER_KEY"));
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [BigInt(Math.round(swapSui * 1e9))]);
  const wal = tx.moveCall({ target: `${WAL_EXCHANGE_PKG}::wal_exchange::exchange_all_for_wal`, arguments: [tx.object(WAL_EXCHANGE), coin] });
  tx.transferObjects([wal], publisherAddress);
  const res = await sui.signAndExecuteTransaction({ transaction: tx, signer: keypair });
  if (res.$kind === "FailedTransaction") throw new Error(`WAL swap failed: ${res.FailedTransaction.digest}`);
  console.log(`swapped ${swapSui} SUI for WAL · tx ${res.Transaction.digest}`);
  await sui.waitForTransaction({ result: res });
}

const after = await balances();
console.log(`now SUI ${fmt(after.SUI)}  WAL ${fmt(after.WAL)}`);

if (state()) {
  console.log("publication already set up:", state());
} else {
  const slug = `hexus-${Date.now().toString(36)}`;
  const s = await setupPublication(slug);
  console.log("created publication", s);
  console.log("add these to .env for deploys:\n" + `MORSE_PUBLICATION_ID=${s.publicationId}\nMORSE_PUBLISHER_CAP_ID=${s.publisherCapId}\nMORSE_SLUG=${s.slug}`);
}
