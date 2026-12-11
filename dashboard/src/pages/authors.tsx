// An author's record across every post they backed, with the live badge for each post.
import { useEffect, useMemo, useState } from "react"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AddressLink, CopyLine, Loadable, PageHeader, Section, Stat } from "@/components/bits"
import { count, links, short, usdc, useBackedPosts, useStore } from "@/lib/api"
import { useWallet } from "@/lib/wallet"

const isAddress = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a.trim())

export function AuthorsPage({ address }: { address?: string }) {
  if (!address) return <AuthorIndex />
  if (!isAddress(address))
    return (
      <>
        <PageHeader title="Authors" />
        <p className="rounded-lg bg-unpaid-soft px-3 py-2 text-sm text-unpaid">That is not an address. An author address is 0x followed by 40 hex characters.</p>
      </>
    )
  return <AuthorRecord address={address.toLowerCase()} />
}

function AuthorIndex() {
  const w = useWallet()
  const posts = useBackedPosts()
  const bySlug = useStore((s) => s.postBySlug)
  const [input, setInput] = useState("")
  const authors = useMemo(() => {
    if (!posts) return null
    const m = new Map<string, number>()
    for (const p of posts) {
      const a = bySlug[p.slug]?.data?.author
      if (a) m.set(a.toLowerCase(), (m.get(a.toLowerCase()) ?? 0) + 1)
    }
    const ready = posts.every((p) => bySlug[p.slug]?.data || bySlug[p.slug]?.error)
    return ready ? [...m.entries()] : null
  }, [posts, bySlug])
  const valid = isAddress(input)
  return (
    <>
      <PageHeader title="Authors" sentence="An author's record across every post: checks paid, own fixes, and edits made without a check." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Section title="Look up an author">
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) location.hash = `#/authors/${input.trim().toLowerCase()}`
            }}
          >
            <Label htmlFor="a-addr">Arc address</Label>
            <div className="flex gap-2">
              <Input id="a-addr" className="code" value={input} onChange={(e) => setInput(e.target.value)} placeholder="0x…" />
              <Button type="submit" disabled={!valid}>
                Open
              </Button>
            </div>
            <p className="min-h-4 text-xs text-muted-foreground">{input && !valid ? "0x followed by 40 hex characters." : ""}</p>
          </form>
          {w.address && (
            <Button variant="outline" className="mt-2" nativeButton={false} render={<a href={`#/authors/${w.address.toLowerCase()}`} />}>
              Your record
              <ArrowRight aria-hidden />
            </Button>
          )}
        </Section>
        <Section title="Authors with backed posts">
          <Loadable ready={!!authors}>
            {authors && authors.length === 0 ? (
              <p className="text-sm text-muted-foreground">No backed posts yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Author</TableHead>
                    <TableHead className="text-end">Posts</TableHead>
                    <TableHead className="text-end">Checks paid</TableHead>
                    <TableHead className="text-end">Without a check</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {authors?.map(([a, n]) => (
                    <AuthorRow key={a} address={a} posts={n} />
                  ))}
                </TableBody>
              </Table>
            )}
          </Loadable>
        </Section>
      </div>
    </>
  )
}

function AuthorRow({ address, posts }: { address: string; posts: number }) {
  const slot = useStore((s) => s.authorByAddress[address])
  const loadAuthor = useStore((s) => s.loadAuthor)
  useEffect(() => {
    void loadAuthor(address)
  }, [address, loadAuthor])
  const t = slot?.data?.total
  const unpaid = t ? t.dodged + t.silent : null
  return (
    <TableRow className="cursor-pointer" onClick={() => (location.hash = `#/authors/${address}`)}>
      <TableCell className="py-3">
        <a href={`#/authors/${address}`} className="code text-sm hover:underline" onClick={(e) => e.stopPropagation()}>
          {short(address, 8, 6)}
        </a>
      </TableCell>
      <TableCell className="num text-end">{posts}</TableCell>
      <TableCell className="num text-end">{t ? count(t.checks) : "—"}</TableCell>
      <TableCell className={unpaid ? "num text-end text-unpaid" : "num text-end"}>{count(unpaid)}</TableCell>
    </TableRow>
  )
}

function AuthorRecord({ address }: { address: string }) {
  const slot = useStore((s) => s.authorByAddress[address])
  const loadAuthor = useStore((s) => s.loadAuthor)
  useEffect(() => {
    void loadAuthor(address, true)
  }, [address, loadAuthor])
  const a = slot?.data
  const unpaid = a ? a.total.dodged + a.total.silent : null
  return (
    <>
      <PageHeader title="Author record" sentence={<span className="code text-xs break-all">{address}</span>} actions={<AddressLink address={address} />} />
      <Loadable ready={!!a} error={slot?.error} skeleton={<p className="text-sm text-muted-foreground">Reading every post this address backed…</p>}>
        {a && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label="Checks paid" value={<span className={a.total.checks ? "text-paid" : undefined}>{count(a.total.checks)}</span>} hint={`${usdc(a.usdcPaid)} USDC to ${a.paidToWallets} wallet${a.paidToWallets === 1 ? "" : "s"}`} />
              <Stat label="Edits without a check" value={<span className={unpaid ? "text-unpaid" : undefined}>{count(unpaid)}</span>} hint={`${a.total.dodged} dodged, ${a.total.silent} silent`} />
              <Stat label="Own fixes" value={count(a.total.ownFixes)} hint="Recorded on Arc" />
              <Stat label="Reports" value={count(a.total.openReports)} hint={`open now, ${a.total.rejected} rejected`} />
            </div>
            <Section title="Posts and badges">
              {a.posts.length === 0 ? (
                <p className="text-sm text-muted-foreground">This address has not backed a post on the current contract.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40%]">Post</TableHead>
                      <TableHead className="text-end">Fund</TableHead>
                      <TableHead className="text-end">Paid</TableHead>
                      <TableHead className="text-end">Dodged</TableHead>
                      <TableHead className="text-end">Silent</TableHead>
                      <TableHead className="text-end">Open</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {a.posts.map((p) => (
                      <TableRow key={p.slug}>
                        <TableCell className="max-w-96 py-3">
                          <a href={`#/posts/${p.slug}`} className="block truncate font-medium hover:underline">
                            {p.title}
                          </a>
                          <span className="code block truncate text-xs text-muted-foreground">{p.slug}</span>
                        </TableCell>
                        <TableCell className="num text-end">{usdc(p.fund)}</TableCell>
                        <TableCell className="num text-end">{p.checks}</TableCell>
                        <TableCell className={p.dodged ? "num text-end text-unpaid" : "num text-end"}>{p.dodged}</TableCell>
                        <TableCell className={p.silent ? "num text-end text-unpaid" : "num text-end"}>{p.silent}</TableCell>
                        <TableCell className="num text-end">{p.openReports}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Section>
            {a.posts.length > 0 && (
              <BadgeEmbed
                slugs={[...a.posts].sort((x, y) => y.checks + y.dodged + y.silent - (x.checks + x.dodged + x.silent)).map((p) => p.slug)}
              />
            )}
          </div>
        )}
      </Loadable>
    </>
  )
}

function BadgeEmbed({ slugs }: { slugs: string[] }) {
  const [slug, setSlug] = useState(slugs[0])
  const url = `${location.origin}${links.badge(slug)}`
  const snippet = `<a href="${location.origin}/p/${slug}"><img src="${url}" alt="Hexus corrections record" height="20"></a>`
  return (
    <Section title="Embed a live badge">
      <div className="grid grid-cols-1 gap-4">
        {slugs.length > 1 && (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Post">
            {slugs.map((s) => (
              <Button key={s} size="sm" variant={s === slug ? "default" : "outline"} className="code" role="radio" aria-checked={s === slug} onClick={() => setSlug(s)}>
                {s}
              </Button>
            ))}
          </div>
        )}
        <div className="rounded-lg border bg-background p-6">
          <img src={links.badge(slug)} alt={`Live badge for ${slug}`} className="h-5" />
        </div>
        <CopyLine text={snippet} />
        <p className="text-xs text-muted-foreground">Green when every change was paid or recorded, red when a revision is dodged or silent. Read live from Arc and Walrus.</p>
      </div>
    </Section>
  )
}
