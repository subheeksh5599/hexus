// One wallet connection for the whole app (EIP-1193 browser wallet on Arc testnet).
import { useSyncExternalStore } from "react";
import { createPublicClient, createWalletClient, custom, http, type Hex, type WalletClient } from "viem";
import { arcTestnet } from "viem/chains";
import { hexusAbi } from "../../shared/abi";

declare global {
  interface Window {
    ethereum?: any;
  }
}

export const publicClient = createPublicClient({ chain: arcTestnet, transport: http(arcTestnet.rpcUrls.default.http[0]) });

type State = { address: Hex | null; chainOk: boolean; busy: boolean };
let state: State = { address: null, chainOk: false, busy: false };
const subs = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};

export function useWallet() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );
}

const CHAIN_HEX = "0x" + arcTestnet.id.toString(16);

async function ensureChain() {
  const eth = window.ethereum;
  const id = await eth.request({ method: "eth_chainId" });
  if (id?.toLowerCase() === CHAIN_HEX) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
  } catch (e: any) {
    if (e?.code !== 4902 && !String(e?.message).includes("Unrecognized")) throw e;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: CHAIN_HEX,
          chainName: "Arc Testnet",
          nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
          rpcUrls: [arcTestnet.rpcUrls.default.http[0]],
          blockExplorerUrls: [arcTestnet.blockExplorers.default.url],
        },
      ],
    });
  }
}

export async function connect(): Promise<Hex> {
  if (!window.ethereum) throw new Error("No browser wallet found. Install MetaMask (or any EVM wallet) to sign on Arc.");
  set({ busy: true });
  try {
    const [addr] = await window.ethereum.request({ method: "eth_requestAccounts" });
    await ensureChain();
    localStorage.setItem("hexus.wallet", "1");
    set({ address: addr, chainOk: true });
    return addr;
  } finally {
    set({ busy: false });
  }
}

export async function restore() {
  if (!window.ethereum || !localStorage.getItem("hexus.wallet")) return;
  const accts = await window.ethereum.request({ method: "eth_accounts" });
  if (accts?.[0]) {
    const id = await window.ethereum.request({ method: "eth_chainId" });
    set({ address: accts[0], chainOk: id?.toLowerCase() === CHAIN_HEX });
  }
  window.ethereum.on?.("accountsChanged", (a: string[]) => set({ address: (a[0] as Hex) ?? null }));
  window.ethereum.on?.("chainChanged", (id: string) => set({ chainOk: id?.toLowerCase() === CHAIN_HEX }));
}

export function disconnect() {
  localStorage.removeItem("hexus.wallet");
  set({ address: null });
}

/** Reads the live connection at click time; connects if needed. */
async function signer(): Promise<{ client: WalletClient; account: Hex }> {
  const account = state.address ?? (await connect());
  await ensureChain();
  set({ chainOk: true });
  const client = createWalletClient({ account, chain: arcTestnet, transport: custom(window.ethereum) });
  return { client, account };
}

export type HexusFn = "backPost" | "fileReport" | "payCheck" | "rejectReport" | "recordEdit" | "addFund" | "withdraw";

/** Simulate first (so a refusal is explained before any popup), then send, then wait. */
export async function send(hexus: Hex, functionName: HexusFn, args: readonly unknown[], value?: bigint): Promise<Hex> {
  const { client, account } = await signer();
  const { request } = await publicClient.simulateContract({ address: hexus, abi: hexusAbi, functionName, args: args as any, account, value } as any);
  const hash = await client.writeContract(request as any);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed on Arc");
  return hash;
}

export function explainError(e: any): string {
  const msg: string = e?.shortMessage || e?.message || String(e);
  const known: Record<string, string> = {
    NotAuthor: "Only the post's author can do that.",
    AlreadyBacked: "This post address is already backed.",
    FundTooSmall: "The fund must hold at least one check (2.56 USDC).",
    ReportNotOpen: "That report was already answered.",
    OwnReport: "Authors cannot report their own post.",
    FundEmpty: "The post's fund cannot cover a check. Add to the fund first.",
    ReportsOpen: "Answer the open reports before withdrawing.",
    TransferFailed: "The reader's wallet refused the payment.",
    WrongDeposit: "A report needs a deposit of exactly 0.32 USDC. You get it back with the check.",
    AlreadyReported: "Someone already reported these exact words. Only the first finder is paid.",
    "User rejected": "You cancelled in the wallet. Nothing was sent.",
    "insufficient funds": "Not enough USDC in this wallet for the amount plus gas.",
  };
  for (const [k, v] of Object.entries(known)) if (msg.includes(k)) return v;
  return msg.split("\n")[0];
}
