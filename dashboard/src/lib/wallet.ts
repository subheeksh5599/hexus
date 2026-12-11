// The user's browser wallet on Arc testnet: EIP-6963 discovery, one connection for the
// whole app, simulate-then-send for every Hexus write, and plain-words refusals.
import { useSyncExternalStore } from "react"
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  formatEther,
  http,
  type Hex,
} from "viem"
import { arcTestnet } from "viem/chains"
import { hexusAbi } from "@shared/abi"

export interface Eip1193 {
  request: (args: { method: string; params?: unknown[] | object }) => Promise<any>
  on?: (event: string, fn: (...a: any[]) => void) => void
  removeListener?: (event: string, fn: (...a: any[]) => void) => void
}

export interface WalletInfo {
  uuid: string
  name: string
  icon: string
  rdns: string
}

export interface Discovered {
  info: WalletInfo
  provider: Eip1193
}

declare global {
  interface Window {
    ethereum?: Eip1193
    phantom?: { ethereum?: Eip1193 }
  }
}

export const publicClient = createPublicClient({ chain: arcTestnet, transport: http(arcTestnet.rpcUrls.default.http[0]) })

export const CHAIN_ID = arcTestnet.id
const CHAIN_HEX = "0x" + arcTestnet.id.toString(16)
const SAVED = "hexus.wallet"

interface State {
  wallets: Discovered[]
  active: Discovered | null
  address: Hex | null
  chainId: number | null
  connecting: boolean
  pickerOpen: boolean
  balance: bigint | null
  error: string
}

let state: State = {
  wallets: [],
  active: null,
  address: null,
  chainId: null,
  connecting: false,
  pickerOpen: false,
  balance: null,
  error: "",
}
const subs = new Set<() => void>()
function set(s: Partial<State>) {
  state = { ...state, ...s }
  subs.forEach((f) => f())
}

export function useWallet() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
}

export const walletState = () => state
export const setWalletError = (error: string) => set({ error })
export const closePicker = () => set({ pickerOpen: false })

// ------------------------------------------------------------------ discovery

function addWallet(d: Discovered) {
  if (state.wallets.some((w) => w.info.uuid === d.info.uuid || (w.info.rdns && w.info.rdns === d.info.rdns))) return
  set({ wallets: [...state.wallets, d] })
}

/** Listen for EIP-6963 announcements, then ask wallets to announce. Call once, after the app mounts. */
export function discover() {
  window.addEventListener("eip6963:announceProvider", (e: Event) => {
    const detail = (e as CustomEvent<Discovered>).detail
    if (detail?.provider && detail?.info) addWallet(detail)
  })
  window.dispatchEvent(new Event("eip6963:requestProvider"))
  // Wallets that do not speak EIP-6963 yet.
  setTimeout(() => {
    if (state.wallets.length) return
    const legacy = window.ethereum ?? window.phantom?.ethereum
    if (legacy)
      addWallet({
        info: { uuid: "legacy", name: window.ethereum ? "Browser wallet" : "Phantom", icon: "", rdns: "legacy" },
        provider: legacy,
      })
  }, 400)
  setTimeout(() => void restore(), 450)
}

// ------------------------------------------------------------------ connection

async function readBalance() {
  if (!state.address) return
  try {
    const balance = await publicClient.getBalance({ address: state.address })
    set({ balance })
  } catch {
    // keep the last value
  }
}

function listen(d: Discovered) {
  d.provider.on?.("accountsChanged", (a: string[]) => {
    if (state.active !== d) return
    set({ address: (a?.[0] as Hex) ?? null, balance: null })
    if (!a?.[0]) localStorage.removeItem(SAVED)
    void readBalance()
  })
  d.provider.on?.("chainChanged", (id: string) => {
    if (state.active !== d) return
    set({ chainId: parseInt(id, 16) })
  })
}

async function restore() {
  const saved = localStorage.getItem(SAVED)
  if (!saved) return
  const d = state.wallets.find((w) => w.info.rdns === saved || w.info.uuid === saved)
  if (!d) return
  try {
    const accts: string[] = await d.provider.request({ method: "eth_accounts" })
    if (!accts?.[0]) return
    const id: string = await d.provider.request({ method: "eth_chainId" })
    set({ active: d, address: accts[0] as Hex, chainId: parseInt(id, 16) })
    listen(d)
    void readBalance()
  } catch {
    // silent: the user can connect by hand
  }
}

/** Opens the picker when several wallets announced; connects directly when there is one. */
export async function connect(chosen?: Discovered): Promise<Hex | null> {
  if (!chosen) {
    if (state.wallets.length === 0) {
      set({ error: "No browser wallet found. Install an EVM wallet such as MetaMask or Rabby to sign on Arc testnet." })
      return null
    }
    if (state.wallets.length > 1) {
      set({ pickerOpen: true })
      return null
    }
    chosen = state.wallets[0]
  }
  set({ connecting: true, pickerOpen: false, error: "" })
  try {
    const accts: string[] = await chosen.provider.request({ method: "eth_requestAccounts" })
    const id: string = await chosen.provider.request({ method: "eth_chainId" })
    localStorage.setItem(SAVED, chosen.info.rdns || chosen.info.uuid)
    set({ active: chosen, address: accts[0] as Hex, chainId: parseInt(id, 16) })
    listen(chosen)
    if (parseInt(id, 16) !== CHAIN_ID) await switchChain()
    void readBalance()
    return accts[0] as Hex
  } catch (e) {
    set({ error: explainError(e) })
    return null
  } finally {
    set({ connecting: false })
  }
}

export function disconnect() {
  localStorage.removeItem(SAVED)
  set({ active: null, address: null, chainId: null, balance: null })
}

/** Switch the wallet to Arc testnet, adding the network first if the wallet does not know it. */
export async function switchChain() {
  const p = state.active?.provider
  if (!p) return
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] })
  } catch (e: any) {
    const unknown = e?.code === 4902 || e?.data?.originalError?.code === 4902 || /Unrecognized|not added|unknown chain/i.test(String(e?.message))
    if (!unknown) throw e
    await p.request({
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
    })
  }
  const id: string = await p.request({ method: "eth_chainId" })
  set({ chainId: parseInt(id, 16) })
}

// ------------------------------------------------------------------ reads and writes

export type HexusFn = "backPost" | "fileReport" | "payCheck" | "rejectReport" | "recordEdit" | "addFund" | "withdraw"

/** eth_call the write as the connected account. Throws the contract's refusal; costs nothing. */
export async function simulate(hexus: Hex, functionName: HexusFn, args: readonly unknown[], value?: bigint) {
  if (!state.address) throw new Error("Connect a wallet first.")
  return publicClient.simulateContract({
    address: hexus,
    abi: hexusAbi,
    functionName,
    args: args as any,
    account: state.address,
    value,
  } as any)
}

export interface Sent {
  hash: Hex
  /** Gas paid, in native USDC wei. */
  fee: bigint
}

/**
 * Simulate first (a refusal is explained before any popup), then sign in the wallet,
 * then wait for the receipt. onStage reports progress for the button label.
 */
export async function send(
  hexus: Hex,
  functionName: HexusFn,
  args: readonly unknown[],
  value: bigint | undefined,
  onStage: (s: "checking" | "signing" | "mining") => void,
): Promise<Sent> {
  const p = state.active?.provider
  if (!p || !state.address) throw new Error("Connect a wallet first.")
  onStage("checking")
  if (value && value > 0n) {
    const balance = await publicClient.getBalance({ address: state.address })
    set({ balance })
    if (balance < value)
      throw new Error(`Not enough USDC in this wallet: it holds ${fmtUsdc(balance)}, this needs ${fmtUsdc(value)} plus gas.`)
  }
  const { request } = await simulate(hexus, functionName, args, value)
  if (state.chainId !== CHAIN_ID) await switchChain()
  onStage("signing")
  const client = createWalletClient({ account: state.address, chain: arcTestnet, transport: custom(p) })
  const hash = await client.writeContract(request as any)
  onStage("mining")
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 })
  void readBalance()
  if (receipt.status !== "success") throw new Error("The transaction was mined but failed on Arc.")
  return { hash, fee: receipt.gasUsed * receipt.effectiveGasPrice }
}

/** reportId + 1 of the open-or-paid report on these words, or 0 if nobody holds them. */
export async function claimByQuote(hexus: Hex, postId: number, qHash: Hex): Promise<number> {
  const v = (await publicClient.readContract({
    address: hexus,
    abi: hexusAbi,
    functionName: "claimByQuote",
    args: [BigInt(postId), qHash],
  })) as bigint
  return Number(v)
}

export const fmtUsdc = (v: bigint | null) =>
  v === null ? "—" : Number(formatEther(v)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })

// ------------------------------------------------------------------ errors in plain words

const KNOWN: Record<string, (args: readonly unknown[]) => string> = {
  NotAuthor: () => "Only the post's author can do that.",
  AlreadyBacked: () => "This post address is already backed on Arc. Pick another address.",
  FundTooSmall: () => "The fund must hold at least one check, 2.56 USDC.",
  ReportNotOpen: () => "That report was already answered.",
  OwnReport: () => "Authors cannot report their own post.",
  FundEmpty: () => "The post's fund cannot cover a 2.56 USDC check. Add to the fund first.",
  ReportsOpen: () => "Answer the open reports before withdrawing from the fund.",
  TransferFailed: () => "The reader's wallet refused the payment, so nothing changed.",
  WrongDeposit: () => "A report needs a deposit of exactly 0.32 USDC. It comes back with the check.",
  AlreadyReported: (a) =>
    `Someone already reported these exact words (report ${String(a?.[0] ?? "")}). Only the first finder is paid.`,
  EmptyHash: () => "The text hash is empty. Write some text first.",
  UnknownPost: () => "Arc has no backed post with that id.",
  UnknownReport: () => "Arc has no report with that id.",
}

/** The decoded custom error name and args, when the contract refused. */
export function revertOf(e: unknown): { name: string; args: readonly unknown[] } | null {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null
    if (r?.data?.errorName) return { name: r.data.errorName, args: r.data.args ?? [] }
  }
  return null
}

export function explainError(e: unknown): string {
  const rev = revertOf(e)
  if (rev && KNOWN[rev.name]) return KNOWN[rev.name](rev.args)
  if (rev) return `Arc refused: ${rev.name}.`
  if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError))
    return "Arc refused this call without giving a reason. Check the amount and the wallet's balance."
  const any = e as any
  const msg: string = any?.shortMessage || any?.message || String(e)
  if (any?.code === 4001 || /User rejected|User denied|rejected the request/i.test(msg)) return "You cancelled in the wallet. Nothing was sent."
  if (/insufficient funds|exceeds the balance/i.test(msg)) return "Not enough USDC in this wallet for the amount plus gas."
  for (const k of Object.keys(KNOWN)) if (msg.includes(k)) return KNOWN[k]([])
  return msg.split("\n")[0]
}
