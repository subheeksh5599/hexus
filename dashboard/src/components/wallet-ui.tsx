// Wallet controls: header button, EIP-6963 picker, network check, error bar, and the gate
// that write forms sit behind.
import type { ReactNode } from "react"
import { AlertTriangle, LogOut, Wallet, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  CHAIN_ID,
  closePicker,
  connect,
  disconnect,
  explainError,
  fmtUsdc,
  setWalletError,
  switchChain,
  useWallet,
} from "@/lib/wallet"
import { links, short, usdc } from "@/lib/api"
import { formatEther } from "viem"
import { STAGE_TEXT, type Outcome, type Stage } from "@/lib/actions"
import { Ext, TxLink } from "@/components/bits"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

export function ConnectButton() {
  const w = useWallet()
  if (!w.address)
    return (
      <Button size="sm" onClick={() => void connect()} disabled={w.connecting}>
        <Wallet aria-hidden />
        {w.connecting ? "Connecting…" : "Connect wallet"}
      </Button>
    )
  const wrong = w.chainId !== CHAIN_ID
  return (
    <div className="flex items-center gap-2">
      {wrong && (
        <Button
          size="sm"
          variant="outline"
          className="border-unpaid/40 text-unpaid"
          onClick={() => switchChain().catch((e) => setWalletError(explainError(e)))}
        >
          <AlertTriangle aria-hidden />
          Switch to Arc testnet
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="code" />}>
          {w.active?.info.icon ? <img src={w.active.info.icon} alt="" className="size-4 rounded-sm" /> : <Wallet aria-hidden />}
          {short(w.address, 4, 4)}
          <span className="num hidden text-muted-foreground sm:inline">{w.balance === null ? "—" : usdc(Number(formatEther(w.balance)))} USDC</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="code text-xs break-all">{w.address}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => (location.hash = `#/authors/${w.address}`)}>Your author record</DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.open(links.address(w.address!), "_blank")}>Open on the Arc explorer</DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.open("https://faucet.circle.com", "_blank")}>Get testnet USDC</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => disconnect()}>
            <LogOut aria-hidden />
            Disconnect
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function WalletPicker() {
  const w = useWallet()
  return (
    <Dialog open={w.pickerOpen} onOpenChange={(o) => !o && closePicker()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Choose a wallet</DialogTitle>
          <DialogDescription>Hexus signs on Arc testnet with the wallet you pick.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {w.wallets.map((d) => (
            <Button key={d.info.uuid} variant="outline" className="h-11 justify-start gap-3" onClick={() => void connect(d)}>
              {d.info.icon ? <img src={d.info.icon} alt="" className="size-5 rounded" /> : <Wallet aria-hidden />}
              {d.info.name}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function WalletErrorBar() {
  const w = useWallet()
  if (!w.error) return null
  return (
    <div role="alert" className="flex items-start gap-3 border-b bg-unpaid-soft px-4 py-2 text-sm text-unpaid md:px-6">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="flex-1">{w.error}</p>
      <button
        type="button"
        aria-label="Dismiss"
        className="rounded p-0.5 transition-colors hover:bg-unpaid/10"
        onClick={() => setWalletError("")}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}

/** Wraps a write form: says what is missing (a wallet, the right network) instead of a dead button. */
export function NeedWallet({ children, why, bare = false }: { children: ReactNode; why: string; bare?: boolean }) {
  const w = useWallet()
  const box = bare ? "" : "rounded-xl border border-dashed bg-card p-6"
  if (!w.address)
    return (
      <div className={box}>
        <p className="text-sm font-medium">Connect a wallet to {why}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {w.wallets.length
            ? "Every action is signed on Arc testnet by your own wallet. Nothing is sent before the contract accepts it."
            : "No browser wallet was found in this browser. Install an EVM wallet such as MetaMask or Rabby, then reload."}
        </p>
        <Button className="mt-4" onClick={() => void connect()} disabled={w.connecting || !w.wallets.length}>
          <Wallet aria-hidden />
          {w.connecting ? "Connecting…" : "Connect wallet"}
        </Button>
      </div>
    )
  if (w.chainId !== CHAIN_ID)
    return (
      <div className={box}>
        <p className="text-sm font-medium">Your wallet is on another network</p>
        <p className="mt-1 text-sm text-muted-foreground">Hexus runs on Arc testnet, chain 5042002.</p>
        <Button className="mt-4" onClick={() => switchChain().catch((e) => setWalletError(explainError(e)))}>
          Switch to Arc testnet
        </Button>
      </div>
    )
  return <>{children}</>
}

/** The busy label while running, then the tx and what the server stored, or the refusal. */
export function OutcomeLine({ stage, outcome, className }: { stage: Stage | null; outcome: Outcome | null; className?: string }) {
  if (stage)
    return (
      <p className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)} aria-live="polite">
        <Spinner className="size-4" />
        {STAGE_TEXT[stage]}
      </p>
    )
  if (!outcome) return null
  return (
    <div className={cn("space-y-1 text-sm", className)} aria-live="polite">
      {outcome.sent && (
        <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
          Mined on Arc <TxLink hash={outcome.sent.hash} />
          <span className="num">gas {fmtUsdc(outcome.sent.fee)} USDC</span>
        </p>
      )}
      {outcome.suiTx && (
        <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
          Stored on Walrus <Ext href={links.suiTx(outcome.suiTx)} className="code text-xs">{short(outcome.suiTx)}</Ext>
        </p>
      )}
      {outcome.note && <p className="text-paid">{outcome.note}</p>}
      {outcome.error && (
        <p role="alert" className="rounded-lg bg-unpaid-soft px-3 py-2 text-unpaid">
          {outcome.error}
        </p>
      )}
    </div>
  )
}
