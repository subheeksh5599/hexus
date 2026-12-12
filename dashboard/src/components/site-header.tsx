import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { ConnectButton, WalletErrorBar } from "@/components/wallet-ui"
import { NAV } from "@/components/app-sidebar"
import { useEffect, useState } from "react"
import { START_COMMAND, pendingWrites, post, short, useStore, type PendingWrite } from "@/lib/api"
import { Button } from "@/components/ui/button"
import type { Route } from "@/lib/router"

function ApiDownBar() {
  const down = useStore((s) => s.down)
  if (!down) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-unpaid-soft px-4 py-2 text-sm text-unpaid md:px-6">
      <span>The Hexus API is not answering. Start it from the repository root:</span>
      <code className="code rounded bg-card px-2 py-0.5 text-xs text-foreground">{START_COMMAND}</code>
      <span className="text-xs">This page reads again on its own.</span>
    </div>
  )
}

/** Writes whose Arc transaction went through but whose text has not reached Walrus yet. */
function PendingWritesBar() {
  const [list, setList] = useState<PendingWrite[]>(() => pendingWrites())
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState("")
  const refresh = useStore((s) => s.refresh)
  useEffect(() => {
    const on = () => setList(pendingWrites())
    window.addEventListener("hexus:pending", on)
    window.addEventListener("storage", on)
    return () => {
      window.removeEventListener("hexus:pending", on)
      window.removeEventListener("storage", on)
    }
  }, [])
  if (!list.length) return null
  const retry = async () => {
    setBusy(true)
    setNote("")
    let failed = ""
    for (const p of list) {
      try {
        await post(p.path, p.body)
      } catch (e: any) {
        failed = e?.message ?? String(e)
      }
    }
    setBusy(false)
    setNote(failed)
    void refresh()
  }
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-sm md:px-6">
      <span>
        {list.length === 1 ? `${list[0].label}: paid on Arc, text not on Walrus yet.` : `${list.length} writes paid on Arc, text not on Walrus yet.`}
      </span>
      <Button size="sm" variant="outline" onClick={() => void retry()} disabled={busy}>
        {busy ? "Storing on Walrus…" : "Store on Walrus now"}
      </Button>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </div>
  )
}

function ChainState() {
  const health = useStore((s) => s.health)
  const down = useStore((s) => s.down)
  if (down) return <span className="text-xs text-unpaid">API not answering</span>
  if (!health) return <span className="text-xs text-muted-foreground">Reading…</span>
  return (
    <span className="num hidden text-xs text-muted-foreground lg:inline">
      Arc block {health.arc.head ? Number(health.arc.head).toLocaleString("en-US") : "—"}
    </span>
  )
}

export function SiteHeader({ route }: { route: Route }) {
  const page = NAV.find((n) => n.page === route.page)?.label ?? "Overview"
  const sub = route.page === "posts" ? route.slug : route.page === "authors" ? route.address : undefined
  return (
    <div className="sticky top-0 z-10">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 md:px-6">
        <SidebarTrigger className="-ms-1" />
        <Separator orientation="vertical" className="mx-1 h-4" />
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
          {sub ? (
            <>
              <a href={`#/${route.page}`} className="text-muted-foreground transition-colors hover:text-foreground">
                {page}
              </a>
              <span className="text-muted-foreground" aria-hidden>
                /
              </span>
              <span className="code truncate text-xs" title={sub}>{route.page === "authors" && sub ? short(sub, 6, 4) : sub}</span>
            </>
          ) : (
            <span className="font-medium">{page}</span>
          )}
        </nav>
        <div className="ms-auto flex items-center gap-3">
          <ChainState />
          <ConnectButton />
        </div>
      </header>
      <ApiDownBar />
      <PendingWritesBar />
      <WalletErrorBar />
    </div>
  )
}
