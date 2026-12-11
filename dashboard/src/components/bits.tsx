// Small shared pieces: page header, reading and empty states, links to the chains, copy buttons.
import { useState, type ReactNode } from "react"
import { Check, Copy, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { START_COMMAND, links, short, useStore, type Label } from "@/lib/api"

export function PageHeader({ title, sentence, actions }: { title: ReactNode; sentence?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
        {sentence && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{sentence}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Shown wherever a read failed because the API is not running. */
export function ApiDownNote({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border border-dashed bg-card p-6 text-sm", className)}>
      <p className="font-medium">The Hexus API is not answering</p>
      <p className="mt-1 text-muted-foreground">Start it from the repository root, then this page reads again on its own.</p>
      <CopyLine text={START_COMMAND} className="mt-3" />
    </div>
  )
}

export function Reading({ className, label = "Reading…" }: { className?: string; label?: string }) {
  return <span className={cn("text-sm text-muted-foreground", className)}>{label}</span>
}

export function ErrorNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn("rounded-lg bg-unpaid-soft px-3 py-2 text-sm text-unpaid", className)}>
      {children}
    </p>
  )
}

/** The usual "reading / failed / down" switch for one region. */
export function Loadable({
  ready,
  error,
  children,
  skeleton,
}: {
  ready: boolean
  error?: string
  children: ReactNode
  skeleton?: ReactNode
}) {
  const down = useStore((s) => s.down)
  if (ready) return <>{children}</>
  if (down) return <p className="text-sm text-muted-foreground">Not read: the Hexus API is not answering.</p>
  if (error) return <ErrorNote>{error}</ErrorNote>
  return <>{skeleton ?? <Reading />}</>
}

export function Ext({ href, children, className, title }: { href: string; children: ReactNode; className?: string; title?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={title}
      className={cn("inline-flex items-center gap-1 text-link underline-offset-2 hover:underline", className)}
    >
      {children}
      <ExternalLink className="size-3 shrink-0 opacity-70" aria-hidden />
    </a>
  )
}

export function TxLink({ hash, label }: { hash: string; label?: string }) {
  return (
    <Ext href={links.tx(hash)} className="code text-xs" title={`Arc transaction ${hash}`}>
      {label ?? short(hash)}
    </Ext>
  )
}

export function AddressLink({ address }: { address: string }) {
  return (
    <Ext href={links.address(address)} className="code text-xs" title={address}>
      {short(address)}
    </Ext>
  )
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {
          setDone(false)
        }
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      {done ? "Copied" : label}
    </Button>
  )
}

export function CopyLine({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("flex w-full min-w-0 items-center gap-2 rounded-lg border bg-muted/60 py-1 ps-3 pe-1", className)}>
      <code className="code min-w-0 flex-1 overflow-x-auto text-xs whitespace-nowrap">{text}</code>
      <CopyButton text={text} />
    </div>
  )
}

const LABEL_TEXT: Record<Label, string> = {
  original: "original",
  paid: "paid",
  "own-fix": "own fix",
  dodged: "dodged",
  silent: "silent",
  unreadable: "unreadable",
}

export const labelTone = (l: Label) =>
  l === "paid" ? "paid" : l === "dodged" || l === "silent" ? "unpaid" : l === "unreadable" ? "grey" : "neutral"

/** The revision label: green paid, red dodged or silent, neutral otherwise. */
export function LabelChip({ label, className }: { label: Label; className?: string }) {
  const tone = labelTone(label)
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md px-2 text-xs font-medium",
        tone === "paid" && "bg-paid-soft text-paid",
        tone === "unpaid" && "bg-unpaid-soft text-unpaid",
        tone === "neutral" && "bg-neutral-soft text-neutral-label",
        tone === "grey" && "bg-neutral-soft text-grey-label",
        className,
      )}
    >
      {LABEL_TEXT[label]}
    </span>
  )
}

export function StatusChip({ status }: { status: "open" | "paid" | "rejected" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md px-2 text-xs font-medium",
        status === "paid" && "bg-paid-soft text-paid",
        status === "open" && "bg-mark text-link",
        status === "rejected" && "bg-neutral-soft text-neutral-label",
      )}
    >
      {status}
    </span>
  )
}

/** A label and a figure. Never a placeholder zero: pass null while reading. */
export function Stat({ label, value, hint, className }: { label: string; value: ReactNode | null; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl bg-card p-5 ring-1 ring-foreground/10", className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="num mt-2 text-3xl font-medium tracking-tight">{value ?? <span className="text-muted-foreground">—</span>}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl bg-card ring-1 ring-foreground/10", className)}>
      <div className="flex min-h-12 items-center justify-between gap-3 border-b px-5 py-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      <div className="min-w-0 p-5">{children}</div>
    </section>
  )
}
