// Generates the two service keys into .env (gitignored). Prints addresses only.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";

const path = new URL("../.env", import.meta.url).pathname;
const env = existsSync(path) ? readFileSync(path, "utf8") : "";
let out = env;

if (!/^ARC_DEPLOYER_KEY=/m.test(env)) {
  const pk = generatePrivateKey();
  if (!/^0x[0-9a-f]{64}$/.test(pk)) throw new Error("bad evm key");
  out += `ARC_DEPLOYER_KEY=${pk}\n`;
}
if (!/^SUI_PUBLISHER_KEY=/m.test(env)) {
  const kp = new Ed25519Keypair();
  const sk = kp.getSecretKey();
  if (!sk.startsWith("suiprivkey1")) throw new Error("bad sui key");
  out += `SUI_PUBLISHER_KEY=${sk}\n`;
}
writeFileSync(path, out);
chmodSync(path, 0o600);

const vars = Object.fromEntries(out.trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
const arc = privateKeyToAccount(vars.ARC_DEPLOYER_KEY as `0x${string}`).address;
const sui = Ed25519Keypair.fromSecretKey(vars.SUI_PUBLISHER_KEY).toSuiAddress();
writeFileSync(new URL("../.env.addresses", import.meta.url).pathname, `ARC_DEPLOYER ${arc}\nSUI_PUBLISHER ${sui}\n`);
console.log("ARC_DEPLOYER ", arc);
console.log("SUI_PUBLISHER", sui);
