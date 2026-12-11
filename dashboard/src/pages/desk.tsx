// The author's desk: posts backed by the connected wallet, open reports to answer, own edits,
// and the fund. Every button that cannot act says why.
import { useEffect, useState, type ReactNode } from "react"
import { Check, PenLine, Wand2, X } from "lucide-react"
import { parseEther, type Hex } from "viem"
import { contentHash, postBytes } from "@shared/hexus"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ErrorNote, Loadable, PageHeader, Section, StatusChip, TxLink } from "@/components/bits"
import { NeedWallet, OutcomeLine } from "@/components/wallet-ui"
import { post as postJson, usdc, useBackedPosts, useStore, type PostView, type ReportView } from "@/lib/api"
import { useAction } from "@/lib/actions"
import { send, useWallet } from "@/lib/wallet"

export function DeskPage() {
  return (
    <>
      <PageHeader title="Desk" sentence="Answer reports on your posts: fix and pay, reject with a reason, or record your own edit." />
      <NeedWallet why="see the posts you backed">
        <DeskBody />
      </NeedWallet>
      <OpenQueue />
    </>
  )
}

/** Every open report on every backed post: public, so anyone can see who is waiting. */
function OpenQueue() {
  const posts = useBackedPosts()
  const bySlug = useStore((s) => s.postBySlug)
  const views = posts?.map((p) => bySlug[p.slug]?.data ?? null)
  const ready = !!views && views.every(Boolean)
  const open = ready ? (views as PostView[]).flatMap((v) => v.reports.filter((r) => r.status === "open").map((r) => ({ v, r }))) : []
  return (
    <Section title="Waiting on an author, every post" className="mt-6">
      <Loadable ready={ready}>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">No report is waiting for an answer right now. Readers report words from a post page.</p>
        ) : (
          <ul className="divide-y">
            {open.map(({ v, r }) => (
              <li key={`${v.slug}-${r.reportId}`} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <a href={`#/posts/${v.slug}`} className="code block truncate text-xs text-muted-foreground hover:underline">
                    {v.slug}
                  </a>
                  <p className="truncate text-sm">{r.quote ? `“${r.quote}”` : `Report ${r.reportId}`}</p>
                </div>
                <TxLink hash={r.tx} label="filed" />
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </Section>
  )
}

function DeskBody() {
  const w = useWallet()
  const address = w.address!.toLowerCase()
  const slot = useStore((s) => s.authorByAddress[address])
  const loadAuthor = useStore((s) => s.loadAuthor)
  useEffect(() => {
    void loadAuthor(address, true)
  }, [address, loadAuthor])
  const author = slot?.data
  return (
    <Loadable ready={!!author} error={slot?.error} skeleton={<p className="text-sm text-muted-foreground">Reading the posts this wallet backed…</p>}>
      {author && author.posts.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-6 text-sm">
          <p className="font-medium">This wallet has not backed a post</p>
          <p className="mt-1 text-muted-foreground">Reports on your posts land here. Back one from Write.</p>
          <Button className="mt-4" nativeButton={false} render={<a href="#/write" />}>
            <PenLine aria-hidden />
            Write a post
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {author?.posts
            .slice()
            .sort((a, b) => b.openReports - a.openReports)
            .map((p) => <DeskPost key={p.slug} slug={p.slug} />)}
        </div>
      )}
    </Loadable>
  )
}

function DeskPost({ slug }: { slug: string }) {
  const slot = useStore((s) => s.postBySlug[slug])
  const loadPost = useStore((s) => s.loadPost)
  useEffect(() => {
    void loadPost(slug)
  }, [slug, loadPost])
  const view = slot?.data
  if (!view)
    return (
      <Section title={<span className="code text-xs">{slug}</span>}>
        {slot?.error ? <ErrorNote>{slot.error}</ErrorNote> : <p className="text-sm text-muted-foreground">Reading…</p>}
      </Section>
    )
  const open = view.reports.filter((r) => r.status === "open")
  return (
    <Section
      title={
        <a href={`#/posts/${slug}`} className="hover:underline">
          {view.current?.title ?? slug} <span className="code ms-1 text-xs font-normal text-muted-foreground">{slug}</span>
        </a>
      }
      action={
        <span className="num text-xs text-muted-foreground">
          fund {usdc(view.fund)} USDC · {view.openReports} open
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <h3 className="text-sm font-medium">Open reports</h3>
          {open.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing to answer. Answered reports stay listed on the post page.</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {open.map((r) => (
                <OpenReport key={r.reportId} view={view} report={r} />
              ))}
            </ul>
          )}
          {view.pending.length > 0 && (
            <ErrorNote className="mt-4">
              {view.pending.length} commitment{view.pending.length === 1 ? " is" : "s are"} on Arc but not on Walrus (
              {view.pending.map((p) => p.tx.slice(0, 10)).join(", ")}). Record the same text again to store it.
            </ErrorNote>
          )}
        </div>
        <div className="divide-y xl:border-s xl:ps-6">
          <OwnEdit view={view} />
          <FundControls view={view} />
        </div>
      </div>
    </Section>
  )
}

function OpenReport({ view, report }: { view: PostView; report: ReportView }) {
  const config = useStore((s) => s.config)
  const afterWrite = useStore((s) => s.afterWrite)
  const [fixOpen, setFixOpen] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  const reject = useAction(`reject:${report.reportId}`)
  const check = config?.check ?? 2.56
  const fundShort = view.fund < check
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="num text-sm font-medium">Report {report.reportId}</span>
        <StatusChip status={report.status} />
        <TxLink hash={report.tx} label="filed" />
      </div>
      {report.quote ? (
        <blockquote className="mt-2 border-s-2 border-foreground/20 ps-3 text-[15px]">“{report.quote}”</blockquote>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">The report text is not on Walrus yet.</p>
      )}
      {report.what && <p className="mt-2 text-sm">{report.what}</p>}
      {report.fix && <p className="mt-1 text-sm text-muted-foreground">Suggested: {report.fix}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setFixOpen(true)} disabled={fundShort || !!reject.stage}>
          <Check aria-hidden />
          Fix and pay {usdc(check)}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRejecting((v) => !v)} disabled={!!reject.stage}>
          <X aria-hidden />
          Reject
        </Button>
        {fundShort && <span className="text-xs text-muted-foreground">The fund holds {usdc(view.fund)} USDC, less than one check. Add to it first.</span>}
      </div>
      {rejecting && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!config?.hexus || reason.trim().length < 3) return
            void reject.run(async (stage, partial) => {
              partial.sent = await send(config.hexus as Hex, "rejectReport", [BigInt(report.reportId), reason.trim()], undefined, stage)
              stage("reading")
              await afterWrite(view.slug, view.author)
              return { sent: partial.sent, note: "Rejected. The reason is public and the reader's deposit was burned." }
            })
          }}
        >
          <Label htmlFor={`reason-${report.reportId}`}>Reason, shown on the post</Label>
          <div className="flex gap-2">
            <Input id={`reason-${report.reportId}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            <Button type="submit" variant="outline" disabled={!!reject.stage || reason.trim().length < 3}>
              Reject on Arc
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The deposit is burned, not paid to you. If you later change these words anyway, that revision shows as dodged.
          </p>
        </form>
      )}
      <OutcomeLine stage={reject.stage} outcome={reject.outcome} className="mt-3" />
      <EditDialog view={view} report={report} open={fixOpen} onOpenChange={setFixOpen} />
    </li>
  )
}

function OwnEdit({ view }: { view: PostView }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="pb-5">
      <h3 className="text-sm font-medium">Own edit</h3>
      <p className="mt-1 text-sm text-muted-foreground">Change the text yourself, recorded on Arc. Removing words a reader reported, without paying, shows as dodged.</p>
      <Button size="sm" variant="outline" className="mt-3" onClick={() => setOpen(true)} disabled={view.current?.body == null}>
        <PenLine aria-hidden />
        Edit the text
      </Button>
      {view.current?.body == null && <p className="mt-2 text-xs text-muted-foreground">The latest revision could not be read from Walrus.</p>}
      <EditDialog view={view} open={open} onOpenChange={setOpen} />
    </div>
  )
}

function FundControls({ view }: { view: PostView }) {
  const config = useStore((s) => s.config)
  const afterWrite = useStore((s) => s.afterWrite)
  const [add, setAdd] = useState("2.56")
  const [take, setTake] = useState("")
  const addAct = useAction(`fund:${view.slug}`)
  const takeAct = useAction(`withdraw:${view.slug}`)
  const addN = Number(add)
  const takeN = Number(take)
  const takeWhy =
    view.openReports > 0
      ? `Locked while ${view.openReports} report${view.openReports === 1 ? " is" : "s are"} open.`
      : view.fund <= 0
        ? "The fund is empty."
        : !take || !Number.isFinite(takeN) || takeN <= 0
          ? "Enter an amount."
          : takeN > view.fund
            ? `At most ${usdc(view.fund)} USDC.`
            : null
  return (
    <div className="pt-5">
      <h3 className="text-sm font-medium">Fund</h3>
      <p className="num mt-1 text-2xl font-medium">{usdc(view.fund)} <span className="text-sm font-normal text-muted-foreground">USDC</span></p>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!config?.hexus || view.postId === null || !(addN > 0)) return
          void addAct.run(async (stage, partial) => {
            partial.sent = await send(config.hexus as Hex, "addFund", [BigInt(view.postId!)], parseEther(add), stage)
            stage("reading")
            await afterWrite(view.slug, view.author)
            return { sent: partial.sent, note: `Added ${usdc(addN)} USDC` }
          })
        }}
      >
        <div className="grid flex-1 gap-1.5">
          <Label htmlFor={`add-${view.slug}`}>Add, USDC</Label>
          <Input id={`add-${view.slug}`} className="num" inputMode="decimal" value={add} onChange={(e) => setAdd(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={!!addAct.stage || !(addN > 0)}>
          Add
        </Button>
      </form>
      <OutcomeLine stage={addAct.stage} outcome={addAct.outcome} className="mt-2" />
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!config?.hexus || view.postId === null || takeWhy) return
          void takeAct.run(async (stage, partial) => {
            partial.sent = await send(config.hexus as Hex, "withdraw", [BigInt(view.postId!), parseEther(take)], undefined, stage)
            stage("reading")
            await afterWrite(view.slug, view.author)
            setTake("")
            return { sent: partial.sent, note: `Withdrew ${usdc(takeN)} USDC` }
          })
        }}
      >
        <div className="grid flex-1 gap-1.5">
          <Label htmlFor={`take-${view.slug}`}>Withdraw, USDC</Label>
          <Input
            id={`take-${view.slug}`}
            className="num"
            inputMode="decimal"
            value={take}
            placeholder={usdc(view.fund)}
            onChange={(e) => setTake(e.target.value)}
            disabled={view.openReports > 0}
          />
        </div>
        <Button type="submit" variant="outline" disabled={!!takeAct.stage || !!takeWhy}>
          Withdraw
        </Button>
      </form>
      <p className="mt-1 min-h-4 text-xs text-muted-foreground">{takeWhy && (take !== "" || view.openReports > 0 || view.fund <= 0) ? takeWhy : ""}</p>
      <OutcomeLine stage={takeAct.stage} outcome={takeAct.outcome} />
    </div>
  )
}

/** The text editor for a paid fix (with a report) or an own edit (without one). */
function EditDialog({
  view,
  report,
  open,
  onOpenChange,
}: {
  view: PostView
  report?: ReportView
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const config = useStore((s) => s.config)
  const afterWrite = useStore((s) => s.afterWrite)
  const [title, setTitle] = useState(view.current?.title ?? "")
  const [body, setBody] = useState(view.current?.body ?? "")
  const [note, setNote] = useState("")
  const act = useAction(report ? `pay:${report.reportId}` : `edit:${view.slug}`)
  useEffect(() => {
    if (open && !act.stage) {
      setTitle(view.current?.title ?? "")
      setBody(view.current?.body ?? "")
    }
    // re-seed only when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const unchanged = title === (view.current?.title ?? "") && body === (view.current?.body ?? "")
  const stillThere = !!report?.quote && body.includes(report.quote)
  const removes = !report
    ? view.reports.filter((r) => r.status !== "paid" && r.quote && (view.current?.body ?? "").includes(r.quote) && !body.includes(r.quote))
    : []
  const why =
    unchanged
      ? "Change the text first."
      : title.trim().length < 3
        ? "The title needs at least 3 characters."
        : body.trim().length < 20
          ? "The post needs at least 20 characters."
          : null

  const storeRevision = (sent: { hash: Hex; fee: bigint }) =>
    postJson<{ revisionId?: number; suiTx?: string; already?: boolean }>(`/api/posts/${encodeURIComponent(view.slug)}/revisions`, {
      title,
      body,
      arcTx: sent.hash,
    })

  const submit = () => {
    if (why || !config?.hexus || view.postId === null) return
    const hash = contentHash(postBytes({ title, body }))
    void act.run(async (stage, partial) => {
      partial.sent = report
        ? await send(config.hexus as Hex, "payCheck", [BigInt(report.reportId), hash], undefined, stage)
        : await send(config.hexus as Hex, "recordEdit", [BigInt(view.postId!), hash, note.trim()], undefined, stage)
      stage("storing")
      const r = await storeRevision(partial.sent)
      stage("reading")
      await afterWrite(view.slug, view.author)
      return {
        sent: partial.sent,
        suiTx: r.suiTx,
        note: report
          ? `Check paid and revision ${r.revisionId ?? ""} stored. It shows as paid, in green.`
          : `Revision ${r.revisionId ?? ""} stored.`,
      }
    })
  }

  const retry = () => {
    const sent = act.outcome?.sent
    if (!sent) return
    void act.run(async (stage) => {
      stage("storing")
      const r = await storeRevision(sent)
      stage("reading")
      await afterWrite(view.slug, view.author)
      return { sent, suiTx: r.suiTx, note: `Revision ${r.revisionId ?? ""} stored.` }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{report ? `Fix report ${report.reportId} and pay the check` : "Record your own edit"}</DialogTitle>
          <DialogDescription>
            {report
              ? `payCheck sends ${usdc(config?.check ?? 2.56)} USDC from the fund and the reader's deposit back, and commits the hash of this exact text.`
              : "recordEdit commits the hash of this exact text. Then the server stores it on Walrus."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {report?.quote && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-mark px-3 py-2 text-sm">
              <span>
                Reported: <span className="font-medium">“{report.quote}”</span>
                {report.fix && <> → “{report.fix}”</>}
              </span>
              {report.fix && stillThere && (
                <Button size="sm" variant="outline" onClick={() => setBody(body.split(report.quote!).join(report.fix!))}>
                  <Wand2 aria-hidden />
                  Apply the suggested fix
                </Button>
              )}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="e-title">Title</Label>
            <Input id="e-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="e-body">Text</Label>
            <Textarea id="e-body" value={body} onChange={(e) => setBody(e.target.value)} rows={9} className="text-[15px] leading-7" />
          </div>
          {!report && (
            <div className="grid gap-1.5">
              <Label htmlFor="e-note">Note, optional, public on Arc</Label>
              <Input id="e-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} />
            </div>
          )}
          {stillThere && <Hint>The reported words are still in the text. The check is paid either way, so make sure this is the fix you mean.</Hint>}
          {removes.length > 0 && (
            <Hint tone="unpaid">
              This removes words from report {removes.map((r) => r.reportId).join(", ")} without paying for it, so the revision will be labelled dodged, in red.
            </Hint>
          )}
          <p className="code text-xs break-all text-muted-foreground">hash {unchanged ? "—" : contentHash(postBytes({ title, body }))}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={submit} disabled={!!act.stage || !!why}>
              {report ? `Pay ${usdc(config?.check ?? 2.56)} USDC and publish` : "Record and publish"}
            </Button>
            {why && !act.stage && <span className="text-xs text-muted-foreground">{why}</span>}
          </div>
          <OutcomeLine stage={act.stage} outcome={act.outcome} />
          {act.outcome?.sent && act.outcome.error && (
            <Button variant="outline" onClick={retry} disabled={!!act.stage}>
              Store the revision again with the same transaction
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Hint({ children, tone }: { children: ReactNode; tone?: "unpaid" }) {
  return <p className={tone === "unpaid" ? "rounded-lg bg-unpaid-soft px-3 py-2 text-sm text-unpaid" : "rounded-lg bg-muted px-3 py-2 text-sm"}>{children}</p>
}
