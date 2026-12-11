// Local test signer for the dashboard's browser e2e (scripts/ui_e2e.py). Listens on 127.0.0.1 only.
// It answers EIP-1193 requests for one of the e2e wallets in .env (author or reader), so a real
// browser can sign real Arc testnet transactions through the dashboard's own wallet code.
// Keys never leave this process.
import { createWalletClient, createPublicClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";

const accounts = {
  author: privateKeyToAccount(process.env.E2E_AUTHOR_KEY as Hex),
  reader: privateKeyToAccount(process.env.E2E_READER2_KEY as Hex),
};
let role: keyof typeof accounts = "author";
const pub = createPublicClient({ chain: arcTestnet, transport: http() });
const hex = (n: number | bigint) => "0x" + n.toString(16);

Bun.serve({
  hostname: "127.0.0.1",
  port: 8799,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/role") {
      role = url.searchParams.get("as") === "reader" ? "reader" : "author";
      return Response.json({ role, address: accounts[role].address });
    }
    const { method, params = [] } = await req.json();
    const acct = accounts[role];
    try {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return Response.json({ result: [acct.address] });
        case "eth_chainId":
          return Response.json({ result: hex(arcTestnet.id) });
        case "wallet_switchEthereumChain":
        case "wallet_addEthereumChain":
          return Response.json({ result: null });
        case "eth_sendTransaction": {
          const t = params[0];
          const w = createWalletClient({ account: acct, chain: arcTestnet, transport: http() });
          const hash = await w.sendTransaction({ to: t.to, data: t.data, value: t.value ? BigInt(t.value) : undefined });
          console.log(`${role} sent ${hash}`);
          return Response.json({ result: hash });
        }
        default:
          return Response.json({ result: await pub.request({ method, params } as any) });
      }
    } catch (e: any) {
      return Response.json({ error: { code: e.code ?? -32000, message: e.shortMessage ?? e.message } });
    }
  },
});
console.log(`ui-signer on 127.0.0.1:8799 · author ${accounts.author.address} · reader ${accounts.reader.address}`);
