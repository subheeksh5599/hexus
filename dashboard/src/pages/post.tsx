// One post: the current text with reported words marked, every revision with its label and
// diff, the reports, the fund, and the reader's report flow.
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react"
import { Flag, Plus } from "lucide-react"
import { parseEther, type Hex } from "viem"
import { hexCheck, quoteHash } from "@shared/hexus"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label as FieldLabel } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AddressLink,
  CopyLine,
  ErrorNote,
  Ext,
  LabelChip,
  Loadable,
  Section,
  StatusChip,
  TxLink,
  labelTone,
} from "@/components/bits"
import { NeedWallet, OutcomeLine } from "@/components/wallet-ui"
import { links, post as postJson, short, usdc, useStore, type PostView, type ReportView, type Rev } from "@/lib/api"
import { useAction } from "@/lib/actions"
import { claimByQuote, explainError, send, useWallet } from "@/lib/wallet"
import { cn } from "@/lib/utils"

export function PostPage({ slug }: { slug: string }) {
  const slot = useStore((s) => s.postBySlug[slug])
  const loadPost = useStore((s) => s.loadPost)
  useEffect(() => {
    void loadPost(slug, true)
  }, [slug, loadPost])
  const view = slot?.data ?? null
  return (
    <Loadable ready={!!view} error={slot?.error} skeleton={<PostSkeleton />}>
      {view && <PostBody view={view} />}
    </Loadable>
  )
}

function PostSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <div className="h-8 w-2/3 rounded-lg bg-muted" />
      <div className="h-20 rounded-xl bg-muted" />
      <p className="text-sm text-muted-foreground">Reading every revision from Walrus and the commitments on Arc…</p>
    </div>
  )
}

function PostBody({ view }: { view: PostView }) {
  const [reportOpen, setReportOpen] = useState(false)
  const [quote, setQuote] = useState("")
  const title = view.current?.title ?? view.slug
  const tally = {
    paid: view.revisions.filter((r) => r.label === "paid").length,
    unpaid: view.revisions.filter((r) => r.label === "dodged" || r.label === "silent").length,
  }
  const openReport = (q: string) => {
    setQuote(q)
    setReportOpen(true)
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-medium">{title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {view.author ? (
              <>
                by{" "}
                <a className="code text-xs text-link hover:underline" href={`#/authors/${view.author}`}>
                  {short(view.author)}
                </a>
              </>
            ) : (
              "Not backed on the current contract"
            )}
          </p>
        </div>
        <img src={links.badge(view.slug, `${view.revisions.length}-${view.checksPaid}-${view.reports.length}`)} alt={`Hexus badge for ${view.slug}`} className="h-5" />
      </div>

      <VerdictStrip revisions={view.revisions} paid={tally.paid} unpaid={tally.unpaid} />

      {view.pending.length > 0 && (
        <ErrorNote>
          {view.pending.length} commitment{view.pending.length === 1 ? "" : "s"} on Arc {view.pending.length === 1 ? "is" : "are"} not on Walrus
          yet. The author can store the text again from the Desk with the same transaction.
        </ErrorNote>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="space-y-6">
          <CurrentText view={view} onReport={openReport} />
          <ReportsList view={view} />
        </div>
        <div className="space-y-6 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:p-px">
          <Timeline view={view} />
          <FundPanel view={view} />
        </div>
      </div>

      <ReportDialog view={view} open={reportOpen} onOpenChange={setReportOpen} quote={quote} setQuote={setQuote} />
    </div>
  )
}

// ------------------------------------------------------------------ the verdict strip

function VerdictStrip({ revisions, paid, unpaid }: { revisions: Rev[]; paid: number; unpaid: number }) {
  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {revisions.length} revision{revisions.length === 1 ? "" : "s"} on Walrus, each matched against Arc
        </p>
        <p className="num text-sm text-muted-foreground">
          <span className={paid ? "text-paid" : undefined}>{paid} paid</span>
          <span aria-hidden> · </span>
          <span className={unpaid ? "text-unpaid" : undefined}>{unpaid} without a check</span>
        </p>
      </div>
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, revisions.length)}, minmax(0, 1fr))` }}>
        {revisions.map((r) => {
          const tone = labelTone(r.label)
          return (
            <li key={r.index}>
              <a
                href={`#rev-${r.index}`}
                onClick={(e) => {
                  e.preventDefault()
                  document.getElementById(`rev-${r.index}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })
                }}
                className={cn(
                  "block rounded-lg border-t-4 px-3 py-2 transition-colors",
                  tone === "paid" && "border-paid bg-paid-soft hover:bg-paid-soft/70",
                  tone === "unpaid" && "border-unpaid bg-unpaid-soft hover:bg-unpaid-soft/70",
                  tone === "neutral" && "border-neutral-label/40 bg-neutral-soft hover:bg-neutral-soft/70",
                  tone === "grey" && "border-grey-label/40 bg-neutral-soft",
                )}
              >
                <span className="num block text-xs text-muted-foreground">Revision {r.index}</span>
                <span
                  className={cn(
                    "block text-sm font-medium",
                    tone === "paid" && "text-paid",
                    tone === "unpaid" && "text-unpaid",
                    tone === "neutral" && "text-neutral-label",
                    tone === "grey" && "text-grey-label",
                  )}
                >
                  {r.label === "own-fix" ? "own fix" : r.label}
                </span>
              </a>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------ the current text

interface Span {
  text: string
  report?: ReportView
}

/** Split one line into plain runs and runs that a report quoted. */
function markLine(line: string, reports: ReportView[]): Span[] {
  const hits: { start: number; end: number; report: ReportView }[] = []
  for (const r of reports) {
    if (!r.quote || r.status === "rejected") continue
    const at = line.indexOf(r.quote)
    if (at >= 0 && !hits.some((h) => at < h.end && at + r.quote!.length > h.start)) hits.push({ start: at, end: at + r.quote.length, report: r })
  }
  hits.sort((a, b) => a.start - b.start)
  const out: Span[] = []
  let i = 0
  for (const h of hits) {
    if (h.start > i) out.push({ text: line.slice(i, h.start) })
    out.push({ text: line.slice(h.start, h.end), report: h.report })
    i = h.end
  }
  if (i < line.length) out.push({ text: line.slice(i) })
  return out
}

/** For each current line, the latest revision that wrote it (when it is not the original). */
function lineOrigins(revisions: Rev[]): Map<string, Rev> {
  const m = new Map<string, Rev>()
  for (const r of [...revisions].sort((a, b) => a.index - b.index)) {
    for (const d of r.diff) if (d.op === "add") m.set(d.text, r)
  }
  return m
}

function CurrentText({ view, onReport }: { view: PostView; onReport: (q: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null)
  const body = view.current?.body ?? ""
  const lines = body.split("\n")
  const origins = useMemo(() => lineOrigins(view.revisions), [view.revisions])

  const onUp = () => {
    const s = window.getSelection()
    const el = box.current
    if (!s || s.isCollapsed || !el || !s.rangeCount) return setSel(null)
    const range = s.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) return setSel(null)
    const text = s.toString().replace(/\s+\n/g, "\n").trim()
    if (text.length < 3 || text.length > 600) return setSel(null)
    const r = range.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    setSel({ text, x: Math.min(Math.max(r.left - b.left + r.width / 2, 80), b.width - 80), y: r.top - b.top })
  }

  return (
    <Section
      title="Current text"
      action={
        <Button size="sm" variant="outline" onClick={() => onReport(sel?.text ?? "")} disabled={!view.backed}>
          <Flag aria-hidden />
          Report words
        </Button>
      }
    >
      {view.current?.body == null ? (
        <p className="text-sm text-muted-foreground">The latest revision could not be read from Walrus.</p>
      ) : (
        <div ref={box} className="relative" onMouseUp={onUp} onKeyUp={onUp}>
          <div className="space-y-1">
            {lines.map((line, i) => {
              const from = origins.get(line)
              const tone = from ? labelTone(from.label) : null
              return (
                <p
                  key={i}
                  className={cn(
                    "relative border-s-2 ps-4 text-[15px] leading-7",
                    tone === "paid" && "border-paid",
                    tone === "unpaid" && "border-unpaid",
                    (tone === null || tone === "neutral" || tone === "grey") && "border-transparent",
                  )}
                  title={from ? `Changed in revision ${from.index}: ${from.label === "own-fix" ? "own fix" : from.label}` : undefined}
                >
                  {markLine(line, view.reports).map((s, j) =>
                    s.report ? (
                      <mark
                        key={j}
                        className={cn(
                          "rounded-sm px-0.5 text-inherit",
                          s.report.status === "paid" ? "bg-paid-soft" : "bg-mark",
                        )}
                        title={`Report ${s.report.reportId}: ${s.report.status}`}
                      >
                        {s.text}
                      </mark>
                    ) : (
                      <span key={j}>{s.text}</span>
                    ),
                  )}
                </p>
              )
            })}
          </div>
          {sel && view.backed && (
            <div className="absolute z-10 -translate-x-1/2 -translate-y-full pb-2" style={{ left: sel.x, top: sel.y }}>
              <Button
                size="sm"
                className="shadow-md"
                onMouseDown={(e: MouseEvent) => e.preventDefault()}
                onClick={() => {
                  onReport(sel.text)
                  setSel(null)
                }}
              >
                <Flag aria-hidden />
                Report these words
              </Button>
            </div>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Select the exact words that are wrong to report them. A left rule marks a line changed after the original: green when a check
        paid for it, red when it changed without one.
      </p>
    </Section>
  )
}

// ------------------------------------------------------------------ revisions

function Diff({ diff }: { diff: Rev["diff"] }) {
  if (!diff.length) return null
  return (
    <div className="code mt-3 overflow-x-auto rounded-lg border text-xs leading-5">
      {diff.map((d, i) => (
        <div key={i} className={cn("flex gap-2 px-3 py-1", d.op === "del" ? "bg-unpaid-soft/70" : "bg-paid-soft/70")}>
          <span aria-hidden className={d.op === "del" ? "text-unpaid" : "text-paid"}>
            {d.op === "del" ? "-" : "+"}
          </span>
          <span className="sr-only">{d.op === "del" ? "removed:" : "added:"}</span>
          <span className="whitespace-pre-wrap">{d.text}</span>
        </div>
      ))}
    </div>
  )
}

function Timeline({ view }: { view: PostView }) {
  const revs = [...view.revisions].sort((a, b) => b.index - a.index)
  return (
    <Section title="Revisions">
      <ol className="space-y-6">
        {revs.map((r) => (
          <li key={r.index} id={`rev-${r.index}`} className="scroll-mt-24">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num text-sm font-medium">Revision {r.index}</span>
              <LabelChip label={r.label} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{r.text}</p>
            {r.reportIds.length > 0 && (
              <p className="mt-1 text-sm text-unpaid">
                Removed words from report {r.reportIds.join(", ")}, which was not paid
              </p>
            )}
            {r.label === "paid" && r.arc?.reporter && (
              <p className="mt-1 text-sm text-paid">
                Check #{hexCheck(r.arc.checkNumber ?? 0)} paid to <AddressLink address={r.arc.reporter} />
              </p>
            )}
            <Diff diff={r.diff} />
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {r.arc ? <TxLink hash={r.arc.tx} label="Arc tx" /> : <span className="text-unpaid">No Arc record</span>}
              <Ext href={links.suiObject(r.blobObjectId)} className="text-xs">
                Sui object
              </Ext>
              <Ext href={links.walrusByObject(r.blobObjectId)} className="text-xs">
                Walrus blob
              </Ext>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  )
}

// ------------------------------------------------------------------ reports

function ReportsList({ view }: { view: PostView }) {
  const reports = [...view.reports].sort((a, b) => b.reportId - a.reportId)
  return (
    <Section title={`Reports (${reports.length})`}>
      {reports.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody has reported words in this post yet. The first finder of an error is paid 2.56 USDC.</p>
      ) : (
        <ul className="divide-y">
          {reports.map((r) => (
            <li key={r.reportId} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="num text-sm font-medium">Report {r.reportId}</span>
                <StatusChip status={r.status} />
                {r.check && <span className="num text-sm text-paid">check #{hexCheck(r.check.number)} · {usdc(r.check.amount)} USDC</span>}
              </div>
              {r.quote ? (
                <blockquote className="mt-2 border-s-2 border-foreground/20 ps-3 text-[15px]">“{r.quote}”</blockquote>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">The report text was never stored on Walrus; only the Arc record exists.</p>
              )}
              {r.what && <p className="mt-2 text-sm">{r.what}</p>}
              {r.fix && <p className="mt-1 text-sm text-muted-foreground">Suggested: {r.fix}</p>}
              {r.rejected && <p className="mt-1 text-sm">Rejected by the author: “{r.rejected.reason}”. The 0.32 USDC deposit was burned.</p>}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">by <AddressLink address={r.reporter} /></span>
                <TxLink hash={r.tx} label="filed" />
                {r.check && <TxLink hash={r.check.tx} label="paid" />}
                {r.rejected && <TxLink hash={r.rejected.tx} label="rejected" />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

// ------------------------------------------------------------------ fund

function FundPanel({ view }: { view: PostView }) {
  const config = useStore((s) => s.config)
  const afterWrite = useStore((s) => s.afterWrite)
  const w = useWallet()
  const [amount, setAmount] = useState("2.56")
  const act = useAction(`fund:${view.slug}`)
  const n = Number(amount)
  const valid = Number.isFinite(n) && n > 0
  const isAuthor = !!w.address && !!view.author && w.address.toLowerCase() === view.author.toLowerCase()
  return (
    <Section title="Fund">
      <dl className="grid grid-cols-3 gap-4">
        <div>
          <dt className="text-xs text-muted-foreground">In the fund</dt>
          <dd className="num mt-1 text-xl font-medium">{usdc(view.fund)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Checks paid</dt>
          <dd className="num mt-1 text-xl font-medium">{view.checksPaid}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Open reports</dt>
          <dd className="num mt-1 text-xl font-medium">{view.openReports}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        {view.fund >= (config?.check ?? 2.56)
          ? `Covers ${Math.floor(view.fund / (config?.check ?? 2.56))} more check${Math.floor(view.fund / (config?.check ?? 2.56)) === 1 ? "" : "s"}.`
          : "Too small for a check. Anyone can add to it."}
        {isAuthor && (
          <>
            {" "}
            You wrote this post: answer reports and withdraw on the <a href="#/desk" className="text-link hover:underline">Desk</a>.
          </>
        )}
      </p>
      {view.backed && view.postId !== null && (
        <div className="mt-4 border-t pt-4">
          <NeedWallet why="add to this fund" bare>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!config?.hexus || !valid) return
                void act.run(async (stage, partial) => {
                  partial.sent = await send(config.hexus as Hex, "addFund", [BigInt(view.postId!)], parseEther(amount), stage)
                  stage("reading")
                  await afterWrite(view.slug, view.author)
                  return { sent: partial.sent, note: `Added ${usdc(n)} USDC to the fund` }
                })
              }}
            >
              <div className="grid flex-1 gap-1.5">
                <FieldLabel htmlFor="fund-amount">Add to the fund, USDC</FieldLabel>
                <Input id="fund-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" />
              </div>
              <Button type="submit" disabled={!!act.stage || !valid || !config?.hexus}>
                <Plus aria-hidden />
                Add
              </Button>
            </form>
          </NeedWallet>
          <OutcomeLine stage={act.stage} outcome={act.outcome} className="mt-3" />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t pt-4 text-xs">
        <Ext href={links.suiObject(view.publicationId)}>Morse publication</Ext>
        {config?.hexus && <Ext href={links.address(config.hexus)}>Hexus contract</Ext>}
        <span className="text-muted-foreground">entry {view.entryId} in “{view.collection}”</span>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ report flow

type Claim = { state: "idle" } | { state: "checking" } | { state: "free" } | { state: "taken"; reportId: number } | { state: "error"; message: string }

function ReportDialog({
  view,
  open,
  onOpenChange,
  quote,
  setQuote,
}: {
  view: PostView
  open: boolean
  onOpenChange: (o: boolean) => void
  quote: string
  setQuote: (q: string) => void
}) {
  const config = useStore((s) => s.config)
  const afterWrite = useStore((s) => s.afterWrite)
  const w = useWallet()
  const [what, setWhat] = useState("")
  const [fix, setFix] = useState("")
  const [claim, setClaim] = useState<Claim>({ state: "idle" })
  const act = useAction(`report:${view.slug}`)
  const q = quote.trim()
  const inText = !!view.current?.body && view.current.body.includes(q)
  const isAuthor = !!w.address && !!view.author && w.address.toLowerCase() === view.author.toLowerCase()

  // First finder check, read from Arc before any wallet opens.
  useEffect(() => {
    if (!open || !config?.hexus || view.postId === null || q.length < 3) {
      setClaim({ state: "idle" })
      return
    }
    let live = true
    setClaim({ state: "checking" })
    const t = setTimeout(async () => {
      try {
        const v = await claimByQuote(config.hexus as Hex, view.postId!, quoteHash(q))
        if (live) setClaim(v === 0 ? { state: "free" } : { state: "taken", reportId: v - 1 })
      } catch (e) {
        if (live) setClaim({ state: "error", message: explainError(e) })
      }
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [open, q, config?.hexus, view.postId])

  const taken = claim.state === "taken" ? view.reports.find((r) => r.reportId === claim.reportId) : undefined
  const why =
    q.length < 3
      ? "Select or type at least 3 characters of the post."
      : q.length > 600
        ? "A quote can be at most 600 characters."
        : claim.state === "taken"
          ? "These words are already reported."
          : isAuthor
            ? "Authors cannot report their own post."
            : what.trim().length < 5
              ? "Say what is wrong in at least 5 characters."
              : claim.state === "checking"
                ? "Checking whether someone already reported these words…"
                : null

  const submit = () => {
    if (!config?.hexus || view.postId === null || why) return
    void act.run(async (stage, partial) => {
      partial.sent = await send(config.hexus as Hex, "fileReport", [BigInt(view.postId!), quoteHash(q)], parseEther(String(config.deposit)), stage)
      stage("storing")
      const r = await postJson<{ reportId: number; suiTx?: string }>("/api/reports", {
        slug: view.slug,
        quote: q,
        what: what.trim(),
        fix: fix.trim() || undefined,
        arcTx: partial.sent.hash,
      })
      stage("reading")
      await afterWrite(view.slug, view.author)
      setWhat("")
      setFix("")
      return { sent: partial.sent, suiTx: r.suiTx, note: `Report ${r.reportId} filed. You are the first finder of these words.` }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Report these words</DialogTitle>
          <DialogDescription>
            A report holds a {usdc(config?.deposit ?? 0.32)} USDC deposit. It comes back with a {usdc(config?.check ?? 2.56)} USDC check if the
            author fixes it, and is burned if they reject it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="r-quote">Exact words</FieldLabel>
            <Textarea id="r-quote" value={quote} onChange={(e) => setQuote(e.target.value)} rows={2} className="text-[15px]" />
            <p className="min-h-5 text-xs">
              {claim.state === "checking" && <span className="text-muted-foreground">Checking Arc for an earlier report…</span>}
              {claim.state === "free" && (
                <span className="text-muted-foreground">
                  {inText ? "Nobody has reported these words. You would be the first finder." : "Nobody has reported these words, but they are not in the current text."}
                </span>
              )}
              {claim.state === "taken" && (
                <span className="text-unpaid">
                  Already reported as report {claim.reportId}
                  {taken ? (taken.status === "paid" ? `, and paid with check #${hexCheck(taken.check?.number ?? 0)}` : `, ${taken.status}`) : ""}. Only
                  the first finder is paid, so Arc would refuse this report.
                </span>
              )}
              {claim.state === "error" && <span className="text-unpaid">{claim.message}</span>}
            </p>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="r-what">What is wrong</FieldLabel>
            <Textarea id="r-what" value={what} onChange={(e) => setWhat(e.target.value)} rows={2} />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="r-fix">Suggested fix, optional</FieldLabel>
            <Input id="r-fix" value={fix} onChange={(e) => setFix(e.target.value)} />
          </div>
          <NeedWallet why="file a report" bare>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={submit} disabled={!!act.stage || !!why}>
                <Flag aria-hidden />
                File report with {usdc(config?.deposit ?? 0.32)} USDC
              </Button>
              {why && !act.stage && <span className="text-xs text-muted-foreground">{why}</span>}
            </div>
          </NeedWallet>
          <OutcomeLine stage={act.stage} outcome={act.outcome} />
          {act.outcome?.sent && act.outcome.error && (
            <div className="grid gap-2">
              <p className="text-sm text-muted-foreground">The deposit is on Arc. Store the report text again with the same transaction:</p>
              <CopyLine text={act.outcome.sent.hash} />
              <Button
                variant="outline"
                onClick={() => {
                  const sent = act.outcome!.sent!
                  void act.run(async (stage) => {
                    stage("storing")
                    const r = await postJson<{ reportId: number; suiTx?: string }>("/api/reports", {
                      slug: view.slug,
                      quote: q,
                      what: what.trim(),
                      fix: fix.trim() || undefined,
                      arcTx: sent.hash,
                    })
                    stage("reading")
                    await afterWrite(view.slug, view.author)
                    return { sent, suiTx: r.suiTx, note: `Report ${r.reportId} stored on Walrus.` }
                  })
                }}
              >
                Store the report again
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
