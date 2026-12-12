// Renew the Walrus storage of every revision and report behind the listed posts.
// Walrus storage is paid per epoch; this keeps the demo readable past its first expiry.
// Usage: bun --env-file=.env scripts/extend-storage.ts [--epochs 25]
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { TESTNET_WALRUS_PACKAGE_CONFIG, walrus } from "@mysten/walrus";
import { POSTS_COLLECTION, REPORTS_COLLECTION } from "../shared/hexus";
import { config, listEntries, suiBalances } from "../server/morse";
import { env } from "../server/env";

const i = process.argv.indexOf("--epochs");
const epochs = i > 0 ? Number(process.argv[i + 1]) : 25;
const unlisted = new Set((process.env.HEXUS_UNLISTED ?? "").split(",").map((x) => x.trim()));
const signer = Ed25519Keypair.fromSecretKey(env("SUI_PUBLISHER_KEY"));
const client = new SuiGrpcClient({ network: "testnet", baseUrl: config.rpcUrl }).$extend(walrus({ packageConfig: TESTNET_WALRUS_PACKAGE_CONFIG }));

const blobs: { what: string; id: string }[] = [];
for (const e of await listEntries(POSTS_COLLECTION)) {
  if (unlisted.has(e.name)) continue;
  for (const r of e.revisions) if (r.blobRef.kind === "blob") blobs.push({ what: `${e.name} rev ${r.id}`, id: r.blobRef.blobObjectId });
}
for (const e of await listEntries(REPORTS_COLLECTION))
  for (const r of e.revisions) if (r.blobRef.kind === "blob") blobs.push({ what: `${e.name}`, id: r.blobRef.blobObjectId });

console.log(`renewing ${blobs.length} blobs by ${epochs} epochs · before`, await suiBalances());
let ok = 0;
for (const b of blobs) {
  try {
    const { digest } = await client.walrus.executeExtendBlobTransaction({ blobObjectId: b.id, epochs, signer });
    ok++;
    console.log(`  ✓ ${b.what}  ${digest}`);
  } catch (e: any) {
    console.log(`  ✗ ${b.what}  ${(e.message ?? String(e)).split("\n")[0]}`);
  }
}
console.log(`${ok}/${blobs.length} renewed · after`, await suiBalances());
process.exit(ok === blobs.length ? 0 : 1);
