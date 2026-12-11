import { useMemo } from "react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ArrowRight } from "lucide-react"
import { Loadable, PageHeader, Section, Stat, TxLink } from "@/components/bits"
import { count, links, short, usdc, useBackedPosts, useStore, type Activity, type PostView } from "@/lib/api"

const KIND_TEXT: Record<Activity["kind"], string> = {
  backed: "Post backed",
  fund: "Fund added",
  withdrawn: "Fund withdrawn",
  report: "Report filed",
  check: "Check paid",
  rejected: "Report rejected",
  edit: "Own edit recorded",
}

/** All backed posts' details, or null until every one has been read. */
function useBackedDetails(): PostView[] | null {
  const posts = useBackedPosts()
  const bySlug = useStore((s) => s.postBySlug)
  return useMemo(() => {
    if (!posts) return null
    const out = posts.map((p) => bySlug[p.slug]?.data ?? null)
    return out.every(Boolean) ? (out as PostView[]) : null
  }, [posts, bySlug])
}

export function OverviewPage() {
  const health = useStore((s) => s.health)
  const config = useStore((s) => s.config)
  const healthError = useStore((s) => s.healthError)
  const posts = useBackedPosts()
  const postsError = useStore((s) => s.postsError)
  const details = useBackedDetails()
  const down = useStore((s) => s.down)
  const waiting = down ? "Not read" : "Reading…"

  const totals = details
    ? {
        open: details.reduce((a, p) => a + p.openReports, 0),
        unpaid: details.reduce((a, p) => a + p.revisions.filter((r) => r.label === "dodged" || r.label === "silent").length, 0),
      }
    : null

  const chart = (details ?? []).map((p) => ({
    name: p.slug,
    paid: p.revisions.filter((r) => r.label === "paid").length,
    unpaid: p.revisions.filter((r) => r.label === "dodged" || r.label === "silent").length,
    other: p.revisions.filter((r) => r.label === "original" || r.label === "own-fix" || r.label === "unreadable").length,
  }))

  const activity = (details ?? []).flatMap((p) => [...p.activity].reverse().map((a) => ({ ...a, slug: p.slug })))

  return (
    <>
      <PageHeader title="Overview" sentence="What Arc and Walrus say right now about every backed post." />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Checks paid" value={health?.arc.checks != null ? count(health.arc.checks) : null} hint={health && config ? `${usdc((health.arc.checks ?? 0) * config.check)} USDC to readers` : waiting} />
        <Stat label="Events on Arc" value={health?.arc.events != null ? count(health.arc.events) : null} hint="Backings, reports, checks, edits" />
        <Stat label="Open reports" value={totals ? count(totals.open) : null} hint={totals ? "Waiting for an author" : waiting} />
        <Stat
          label="Edits without a check"
          value={totals ? <span className={totals.unpaid ? "text-unpaid" : undefined}>{count(totals.unpaid)}</span> : null}
          hint={totals ? "Dodged or silent, shown in red" : waiting}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title="Revisions by label, per post">
          <Loadable ready={!!details} error={postsError} skeleton={<div className="grid h-72 place-items-center text-sm text-muted-foreground">Reading revisions…</div>}>
            {chart.length === 0 ? (
              <p className="text-sm text-muted-foreground">No backed posts yet.</p>
            ) : (
              <>
                <div style={{ height: Math.max(180, chart.length * 64 + 48) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }} barSize={20}>
                      <CartesianGrid horizontal={false} stroke="var(--border)" />
                      <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
                      <YAxis type="category" dataKey="name" width={170} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-code)" }} />
                      <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 }} />
                      <Bar dataKey="other" name="Original or own fix" stackId="a" fill="var(--chart-3)" isAnimationActive={false} />
                      <Bar dataKey="paid" name="Paid" stackId="a" fill="var(--paid)" isAnimationActive={false} />
                      <Bar dataKey="unpaid" name="Dodged or silent" stackId="a" fill="var(--unpaid)" isAnimationActive={false} radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                  <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-3" aria-hidden />Original or own fix</li>
                  <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-paid" aria-hidden />Paid</li>
                  <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-unpaid" aria-hidden />Dodged or silent</li>
                </ul>
              </>
            )}
          </Loadable>
        </Section>

        <Section title="Publisher">
          <Loadable ready={!!health} error={healthError}>
            {health && (
              <dl className="space-y-4 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">SUI for gas</dt>
                  <dd className="num font-medium">{health.morse.sui != null ? health.morse.sui.toFixed(3) : "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">WAL for storage</dt>
                  <dd className="num font-medium">{health.morse.wal != null ? health.morse.wal.toFixed(3) : "—"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Writes</dt>
                  <dd className={health.ready ? "text-paid" : "text-unpaid"}>{health.ready ? "Ready" : "Paused: publisher needs WAL"}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Sui address</dt>
                  <dd>
                    <a className="code text-xs text-link hover:underline" target="_blank" rel="noreferrer" href={`https://suiscan.xyz/testnet/account/${health.morse.publisher}`}>
                      {short(health.morse.publisher)}
                    </a>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Contract</dt>
                  <dd>
                    {health.arc.contract ? (
                      <a className="code text-xs text-link hover:underline" target="_blank" rel="noreferrer" href={links.address(health.arc.contract)}>
                        {short(health.arc.contract)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </Loadable>
        </Section>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title="Posts" action={<a href="#/posts" className="flex items-center gap-1 text-sm text-link hover:underline">All posts<ArrowRight className="size-3.5" aria-hidden /></a>}>
          <Loadable ready={!!posts} error={postsError}>
            {posts && posts.length === 0 && <p className="text-sm text-muted-foreground">No backed posts yet.</p>}
            <ul className="divide-y">
              {posts?.slice(0, 6).map((p) => (
                <li key={p.slug} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <a href={`#/posts/${p.slug}`} className="min-w-0 hover:underline">
                    <span className="block truncate text-sm font-medium">{p.title}</span>
                    <span className="code block truncate text-xs text-muted-foreground">{p.slug}</span>
                  </a>
                  <img src={links.badge(p.slug, `${p.revisions}-${p.checks}-${p.reports}`)} alt={`Badge for ${p.slug}`} className="h-5 max-w-none shrink-0" />
                </li>
              ))}
            </ul>
          </Loadable>
        </Section>

        <Section title="Activity on Arc">
          <Loadable ready={!!details} error={postsError}>
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity yet.</p>
            ) : (
              <ul className="max-h-96 divide-y overflow-y-auto overscroll-contain pe-1">
                {activity.map((a) => (
                  <li key={a.tx + a.kind} className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className={a.kind === "check" ? "text-paid" : undefined}>{KIND_TEXT[a.kind]}</span>
                        {a.amount != null && <span className="num text-muted-foreground"> · {usdc(a.amount)} USDC</span>}
                      </p>
                      <a href={`#/posts/${a.slug}`} className="code block truncate text-xs text-muted-foreground hover:underline">
                        {a.slug}
                      </a>
                    </div>
                    <TxLink hash={a.tx} />
                  </li>
                ))}
              </ul>
            )}
          </Loadable>
        </Section>
      </div>
    </>
  )
}
