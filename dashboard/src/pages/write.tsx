// Back a new post: sign backPost on Arc, then the server stores revision 0 on Walrus.
import { useMemo, useState, type ReactNode } from "react"
import { Check, ExternalLink } from "lucide-react"
import { parseEther, type Hex } from "viem"
import { POSTS_COLLECTION, contentHash, morseRef, postBytes, validSlug } from "@shared/hexus"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Ext, PageHeader, Section, TxLink } from "@/components/bits"
import { NeedWallet, OutcomeLine } from "@/components/wallet-ui"
import { links, post as postJson, short, useBackedPosts, useStore } from "@/lib/api"
import { useAction } from "@/lib/actions"
import { send, walletState, type Sent } from "@/lib/wallet"
import { cn } from "@/lib/utils"

const slugify = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)

interface Done {
  sent: Sent
  slug: string
  suiTx?: string
  stored: boolean
}

export function WritePage() {
  const config = useStore((s) => s.config)
  const posts = useStore((s) => s.posts)
  const backed = useBackedPosts()
  const afterWrite = useStore((s) => s.afterWrite)
  const [title, setTitle] = useState("")
  const [slug, setSlug] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [body, setBody] = useState("")
  const [fund, setFund] = useState("2.56")
  const [done, setDone] = useState<Done | null>(null)
  const act = useAction("write")

  const effSlug = slugTouched ? slug : slugify(title)
  const check = config?.check ?? 2.56
  const fundN = Number(fund)
  const hash = useMemo(() => (title.trim() || body.trim() ? contentHash(postBytes({ title, body })) : null), [title, body])
  const ref = useMemo(
    () => (config?.publicationId && validSlug(effSlug) ? morseRef(config.publicationId, POSTS_COLLECTION, effSlug) : null),
    [config?.publicationId, effSlug],
  )
  const taken = !!posts?.some((p) => p.slug === effSlug)

  const why = !config?.hexus
    ? "Reading the contract address…"
    : !validSlug(effSlug)
      ? "The address needs 3 to 63 lowercase letters, digits or dashes."
      : taken
        ? "A post already uses this address. Pick another."
        : title.trim().length < 3
          ? "The title needs at least 3 characters."
          : body.trim().length < 20
            ? "The post needs at least 20 characters."
            : !Number.isFinite(fundN) || fundN < check
              ? `The fund must hold at least one check, ${check.toFixed(2)} USDC.`
              : null

  const store = (sent: Sent, s: string) =>
    act.run(async (stage) => {
      stage("storing")
      const r = await postJson<{ slug: string; entryId: number; suiTx?: string }>("/api/posts", { slug: s, title, body, arcTx: sent.hash })
      setDone({ sent, slug: s, suiTx: r.suiTx, stored: true })
      stage("reading")
      await afterWrite(s, walletState().address)
      return { sent, suiTx: r.suiTx, note: "Revision 0 is on Walrus, labelled original." }
    })

  const submit = () => {
    if (why || !config?.hexus || !ref || !hash) return
    const s = effSlug
    void act.run(async (stage, partial) => {
      partial.sent = await send(config.hexus as Hex, "backPost", [ref, hash], parseEther(fund), stage)
      setDone({ sent: partial.sent, slug: s, stored: false })
      stage("storing")
      const r = await postJson<{ slug: string; entryId: number; suiTx?: string }>("/api/posts", { slug: s, title, body, arcTx: partial.sent.hash })
      setDone({ sent: partial.sent, slug: s, suiTx: r.suiTx, stored: true })
      stage("reading")
      await afterWrite(s, walletState().address)
      return { sent: partial.sent, suiTx: r.suiTx, note: "Revision 0 is on Walrus, labelled original." }
    })
  }

  const phase = done?.stored ? 3 : done ? 2 : 1

  return (
    <>
      <PageHeader title="Write" sentence="Back a post with USDC on Arc, then it is stored on Walrus as revision 0." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section title="Post">
          <form
            className="grid gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="w-title">Title</Label>
              <Input id="w-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} disabled={!!done} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="w-slug">Address</Label>
              <Input
                id="w-slug"
                className="code"
                value={effSlug}
                onChange={(e) => {
                  setSlugTouched(true)
                  setSlug(e.target.value.toLowerCase())
                }}
                disabled={!!done}
              />
              <p className="min-h-4 text-xs text-muted-foreground">
                {effSlug && !validSlug(effSlug) ? (
                  <span className="text-unpaid">Lowercase letters, digits and dashes, 3 to 63 characters.</span>
                ) : taken ? (
                  <span className="text-unpaid">Taken by an existing post.</span>
                ) : effSlug ? (
                  <>Readers open it at /p/{effSlug}</>
                ) : (
                  "Filled from the title. One address per post, for good."
                )}
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="w-body">Text</Label>
              <Textarea id="w-body" value={body} onChange={(e) => setBody(e.target.value)} rows={10} className="min-h-56 text-[15px] leading-7" disabled={!!done} />
              <p className="num text-xs text-muted-foreground">{body.length.toLocaleString("en-US")} characters. Line breaks are kept; trailing spaces are not.</p>
            </div>
            <div className="grid max-w-56 gap-1.5">
              <Label htmlFor="w-fund">Fund, USDC</Label>
              <Input id="w-fund" className="num" inputMode="decimal" value={fund} onChange={(e) => setFund(e.target.value)} disabled={!!done} />
              <p className="text-xs text-muted-foreground">At least one check, {check.toFixed(2)}. Each paid report takes one.</p>
            </div>
            <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-muted-foreground">Content hash, committed on Arc</span>
                <code className="code break-all">{hash ?? "—"}</code>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-muted-foreground">Morse reference</span>
                <code className="code break-all">{ref ?? "—"}</code>
              </div>
            </div>
          </form>
        </Section>

        <div className="space-y-6">
          <Section title="Publish">
            <ol className="space-y-4">
              <Step n={1} title="Back it on Arc" state={phase > 1 ? "done" : "current"}>
                {phase > 1 && done ? (
                  <p className="text-sm text-muted-foreground">
                    backPost mined <TxLink hash={done.sent.hash} />
                  </p>
                ) : (
                  <NeedWallet why="back a post" bare>
                    <div className="grid gap-2">
                      <Button onClick={submit} disabled={!!act.stage || !!why}>
                        Sign backPost with {Number.isFinite(fundN) ? fundN.toFixed(2) : "—"} USDC
                      </Button>
                      {why && !act.stage && <p className="text-xs text-muted-foreground">{why}</p>}
                    </div>
                  </NeedWallet>
                )}
              </Step>
              <Step n={2} title="Store on Walrus" state={phase > 2 ? "done" : phase === 2 ? "current" : "later"}>
                {phase === 2 && done && !act.stage && act.outcome?.error && (
                  <Button variant="outline" onClick={() => void store(done.sent, done.slug)}>
                    Store again with the same transaction
                  </Button>
                )}
                {phase > 2 && done && (
                  <div className="space-y-1 text-sm">
                    {done.suiTx && (
                      <p className="text-muted-foreground">
                        Morse entry written <Ext href={links.suiTx(done.suiTx)} className="code text-xs">{short(done.suiTx)}</Ext>
                      </p>
                    )}
                    <a href={`#/posts/${done.slug}`} className="inline-flex items-center gap-1 text-link hover:underline">
                      Open the post
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  </div>
                )}
              </Step>
            </ol>
            <OutcomeLine stage={act.stage} outcome={act.outcome} className="mt-4" />
            {done?.stored && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setDone(null)
                  setTitle("")
                  setBody("")
                  setSlug("")
                  setSlugTouched(false)
                  act.clear()
                }}
              >
                Write another
              </Button>
            )}
          </Section>

          <Section title="Recently backed">
            {!backed ? (
              <p className="text-sm text-muted-foreground">Reading…</p>
            ) : backed.length === 0 ? (
              <p className="text-sm text-muted-foreground">None yet.</p>
            ) : (
              <ul className="space-y-2">
                {backed.slice(0, 5).map((p) => (
                  <li key={p.slug} className="flex items-center justify-between gap-3">
                    <a href={`#/posts/${p.slug}`} className="code min-w-0 truncate text-xs hover:underline">
                      {p.slug}
                    </a>
                    <img src={links.badge(p.slug, `${p.revisions}-${p.checks}-${p.reports}`)} alt={`Badge for ${p.slug}`} className="h-5 max-w-none" />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  )
}

function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "current" | "later"; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          "num grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium",
          state === "done" && "bg-paid-soft text-paid",
          state === "current" && "bg-primary text-primary-foreground",
          state === "later" && "bg-muted text-muted-foreground",
        )}
        aria-hidden
      >
        {state === "done" ? <Check className="size-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", state === "later" && "text-muted-foreground")}>{title}</p>
        {state !== "later" && children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  )
}
