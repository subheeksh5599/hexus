// Read any Morse entry's full revision history straight from Sui and Walrus.
import { useEffect, useState } from "react"
import { api, links, short, useBackedPosts, useStore, type TrackView } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiDownNote, CopyLine, ErrorNote, Ext, PageHeader, Section } from "@/components/bits"
import { ApiDown } from "@/lib/api"
import { go, type Route } from "@/lib/router"
import { cn } from "@/lib/utils"

type VerifyRoute = Extract<Route, { page: "verify" }>

export function VerifyPage({ route }: { route: VerifyRoute }) {
  const config = useStore((s) => s.config)
  const posts = useBackedPosts()
  const [publication, setPublication] = useState(route.publication ?? "")
  const [collection, setCollection] = useState(route.collection ?? "posts")
  const [entry, setEntry] = useState(route.entry ?? "")
  const [result, setResult] = useState<{ data?: TrackView; error?: string; down?: boolean; loading?: boolean }>({})

  // Fill the publication with this deployment's once it is known.
  useEffect(() => {
    if (!publication && config?.publicationId) setPublication(config.publicationId)
  }, [config?.publicationId, publication])

  // The URL holds the query; read whenever it changes.
  useEffect(() => {
    if (!route.publication || route.entry === undefined) {
      setResult({})
      return
    }
    setPublication(route.publication)
    setCollection(route.collection ?? "posts")
    setEntry(route.entry)
    let live = true
    setResult({ loading: true })
    const q = new URLSearchParams({ publication: route.publication, collection: route.collection ?? "posts", entry: route.entry })
    api<TrackView>(`/api/track?${q}`)
      .then((data) => live && setResult({ data }))
      .catch((e) => live && setResult({ error: e instanceof Error ? e.message : String(e), down: e instanceof ApiDown }))
    return () => {
      live = false
    }
  }, [route.publication, route.collection, route.entry])

  const read = (p = publication, c = collection, e = entry) => go({ page: "verify", publication: p.trim(), collection: c.trim(), entry: e.trim() })
  const name = result.data?.name
  const ours = !!config?.publicationId && result.data?.publicationId.toLowerCase() === config.publicationId.toLowerCase() && result.data.collection === "posts"

  return (
    <>
      <PageHeader title="Verify" sentence="Read any Morse entry's revisions from Sui and Walrus, with the change each one made." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-6">
          <Section title="Entry">
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                read()
              }}
            >
              <div className="grid gap-1.5">
                <Label htmlFor="v-pub">Publication id</Label>
                <Input id="v-pub" className="code text-xs" value={publication} onChange={(e) => setPublication(e.target.value)} placeholder="0x…" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="v-col">Collection</Label>
                  <Input id="v-col" className="code" value={collection} onChange={(e) => setCollection(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="v-entry">Entry</Label>
                  <Input id="v-entry" className="num" inputMode="numeric" value={entry} onChange={(e) => setEntry(e.target.value)} />
                </div>
              </div>
              <Button type="submit" disabled={!publication.trim() || !collection.trim() || entry.trim() === "" || result.loading}>
                {result.loading ? "Reading from Walrus…" : "Read revisions"}
              </Button>
            </form>
            {posts && posts.length > 0 && config?.publicationId && (
              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-muted-foreground">Posts on this deployment</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {posts.map((p) => (
                    <Button key={p.slug} size="sm" variant="outline" className="code" onClick={() => read(config.publicationId!, "posts", String(p.entryId))}>
                      {p.slug}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Section>
          <Section title="Check it without this server">
            <p className="text-sm text-muted-foreground">
              The verifier re-reads Sui, Walrus and Arc with no keys and labels every revision, from a fresh clone.
            </p>
            <CopyLine className="mt-3" text={`bun --env-file=.env.example scripts/verify.ts ${ours && name ? name : (posts?.[0]?.slug ?? "<slug>")}`} />
          </Section>
        </div>

        <Section
          title={name ? <span className="code text-xs">{name}</span> : "Revisions"}
          action={ours && name ? <a href={`#/posts/${name}`} className="shrink-0 text-sm whitespace-nowrap text-link hover:underline">See the labels</a> : undefined}
        >
          {result.down ? (
            <ApiDownNote />
          ) : result.error ? (
            <ErrorNote>{result.error}</ErrorNote>
          ) : result.loading ? (
            <p className="text-sm text-muted-foreground">Reading every revision from Walrus…</p>
          ) : !result.data ? (
            <p className="text-sm text-muted-foreground">Pick a post or paste a publication, collection and entry.</p>
          ) : (
            <ol className="space-y-6">
              <li className="text-sm text-muted-foreground">
                {result.data.revisions.length} revision{result.data.revisions.length === 1 ? "" : "s"}
                {result.data.publicHead != null && <>, public head is revision {result.data.publicHead}</>}
              </li>
              {[...result.data.revisions].reverse().map((r) => (
                <li key={r.index}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="num text-sm font-medium">Revision {r.index}</span>
                    {!r.readable && <span className="rounded-md bg-neutral-soft px-2 py-0.5 text-xs text-grey-label">unreadable</span>}
                    {r.title && <span className="truncate text-sm text-muted-foreground">{r.title}</span>}
                  </div>
                  {r.diff.length > 0 ? (
                    <div className="code mt-2 overflow-x-auto rounded-lg border text-xs leading-5">
                      {r.diff.map((d, i) => (
                        <div key={i} className={cn("flex gap-2 px-3 py-1", d.op === "del" ? "bg-unpaid-soft/70" : "bg-paid-soft/70")}>
                          <span aria-hidden className={d.op === "del" ? "text-unpaid" : "text-paid"}>
                            {d.op === "del" ? "-" : "+"}
                          </span>
                          <span className="whitespace-pre-wrap">{d.text}</span>
                        </div>
                      ))}
                    </div>
                  ) : r.index === 0 && r.body ? (
                    <p className="mt-2 line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">{r.body}</p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <span className="code text-muted-foreground" title={r.hash ?? undefined}>
                      bytes {short(r.hash)}
                    </span>
                    <Ext href={links.suiObject(r.blobObjectId)}>Sui object</Ext>
                    <Ext href={links.walrusByObject(r.blobObjectId)}>Walrus blob</Ext>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
    </>
  )
}
