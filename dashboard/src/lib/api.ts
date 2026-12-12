// Typed client for the Hexus API and the one store every page reads from.
import { create } from "zustand"

export type Label = "original" | "paid" | "own-fix" | "dodged" | "silent" | "unreadable"
export type Hash = `0x${string}`

export interface Config {
  hexus: Hash | null
  chainId: number
  arcExplorer: string
  suiExplorer: string
  walrusAggregator: string
  publicationId: string | null
  morseSlug: string | null
  publisher: string
  check: number
  deposit: number
}

export interface Health {
  arc: { contract: string | null; head: string | null; events: number | null; checks: number | null }
  morse: { publicationId: string | null; publisher: string; sui: number | null; wal: number | null }
  ready: boolean
}

export interface PostSummary {
  slug: string
  entryId: number
  title: string
  excerpt: string
  revisions: number
  backed: boolean
  checks: number
  reports: number
}

export interface Rev {
  index: number
  hash: string | null
  blobObjectId: string
  suiAuthor: string
  title: string | null
  body: string | null
  label: Label
  text: string
  arc: { tx: string; checkNumber?: number; reporter?: string; reportId?: number } | null
  reportIds: number[]
  diff: { op: "add" | "del"; text: string }[]
}

export interface ReportView {
  reportId: number
  reporter: string
  tx: string
  status: "open" | "paid" | "rejected"
  quote: string | null
  what: string | null
  fix: string | null
  stored: boolean
  morseEntryId: number | null
  check: { number: number; tx: string; amount: number } | null
  rejected: { reason: string; tx: string } | null
}

export type ActivityKind = "backed" | "fund" | "withdrawn" | "report" | "check" | "rejected" | "edit"
export interface Activity {
  kind: ActivityKind
  tx: string
  amount?: number
}

export interface PostView {
  slug: string
  publicationId: string
  collection: string
  entryId: number
  morseRef: Hash
  backed: boolean
  postId: number | null
  author: string | null
  fund: number
  checksPaid: number
  openReports: number
  current: { title: string | null; body: string | null; index: number } | null
  revisions: Rev[]
  pending: { tx: string; kind: string; contentHash: string }[]
  reports: ReportView[]
  activity: Activity[]
}

export interface AuthorView {
  address: string
  posts: {
    slug: string
    title: string
    fund: number
    checks: number
    ownFixes: number
    dodged: number
    silent: number
    openReports: number
    rejected: number
  }[]
  total: { checks: number; ownFixes: number; dodged: number; silent: number; openReports: number; rejected: number }
  paidToWallets: number
  usdcPaid: number
}

export interface TrackView {
  publicationId: string
  collection: string
  entryId: number
  name: string
  publicHead: number | null
  revisions: {
    index: number
    hash: string | null
    suiAuthor: string
    blobObjectId: string
    title: string | null
    body: string | null
    readable: boolean
    diff: { op: "add" | "del"; text: string }[]
  }[]
}

/** The server could not be reached at all (as opposed to answering with an error). */
export class ApiDown extends Error {}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } })
  } catch {
    throw new ApiDown("The Hexus API is not answering")
  }
  const text = await r.text().catch(() => "")
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    // The Hexus API always answers JSON; anything else is a proxy or static host without it.
    throw new ApiDown("The Hexus API is not answering")
  }
  if (!r.ok) throw new Error(j?.error ?? `Server answered ${r.status}`)
  return j as T
}

/**
 * Writes carry an Arc transaction that already happened. Until the server confirms the text is on
 * Walrus, the request is kept in this browser so it can be sent again (see PendingWritesBar).
 * A refusal (4xx) drops it: retrying would only be refused again.
 */
export interface PendingWrite { path: string; body: any; label: string; at: number }
const PENDING_KEY = "hexus.pendingWrites"
export function pendingWrites(): PendingWrite[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]")
  } catch {
    return []
  }
}
function setPending(list: PendingWrite[]) {
  localStorage.setItem(PENDING_KEY, JSON.stringify(list))
  window.dispatchEvent(new Event("hexus:pending"))
}
const pendingId = (path: string, body: any) => `${path}|${body?.arcTx ?? ""}`
function writeLabel(path: string, body: any): string {
  if (path === "/api/reports") return `Report on ${body.slug}`
  if (path === "/api/posts") return `New post ${body.slug}`
  const m = path.match(/^\/api\/posts\/([^/]+)\/revisions$/)
  return m ? `Revision of ${decodeURIComponent(m[1])}` : path
}

export async function post<T>(path: string, body: any): Promise<T> {
  const id = pendingId(path, body)
  const keep = typeof body?.arcTx === "string"
  if (keep && !pendingWrites().some((p) => pendingId(p.path, p.body) === id))
    setPending([...pendingWrites(), { path, body, label: writeLabel(path, body), at: Date.now() }])
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null)
  const j = r ? await r.json().catch(() => null) : null
  const drop = () => setPending(pendingWrites().filter((p) => pendingId(p.path, p.body) !== id))
  if (r && r.ok && j) {
    drop()
    return j as T
  }
  if (r && r.status >= 400 && r.status < 500) drop()
  if (!r) throw new ApiDown("The Hexus API is not answering")
  throw new Error(j?.error ?? `Server answered ${r.status}`)
}

type Slot<T> = { data: T | null; error: string; loading: boolean }
const empty = <T,>(): Slot<T> => ({ data: null, error: "", loading: false })

interface Store {
  down: boolean
  config: Config | null
  health: Health | null
  healthError: string
  posts: PostSummary[] | null
  postsError: string
  postBySlug: Record<string, Slot<PostView>>
  authorByAddress: Record<string, Slot<AuthorView>>
  refresh: () => Promise<void>
  loadPosts: () => Promise<void>
  loadPost: (slug: string, force?: boolean) => Promise<PostView | null>
  loadAuthor: (address: string, force?: boolean) => Promise<void>
  /** Re-read everything a write may have changed. */
  afterWrite: (slug?: string, author?: string | null) => Promise<void>
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const useStore = create<Store>((set, get) => ({
  down: false,
  config: null,
  health: null,
  healthError: "",
  posts: null,
  postsError: "",
  postBySlug: {},
  authorByAddress: {},

  refresh: async () => {
    const [config, health] = await Promise.allSettled([api<Config>("/api/config"), api<Health>("/api/health")])
    const down = [config, health].some((r) => r.status === "rejected" && r.reason instanceof ApiDown)
    set({
      down,
      config: config.status === "fulfilled" ? config.value : get().config,
      health: health.status === "fulfilled" ? health.value : get().health,
      healthError: health.status === "rejected" ? msg(health.reason) : "",
    })
  },

  loadPosts: async () => {
    try {
      const posts = await api<PostSummary[]>("/api/posts")
      set({ posts, postsError: "", down: false })
      // Overview and Desk need each backed post's detail; read them in the background.
      for (const p of posts.filter((p) => p.backed)) void get().loadPost(p.slug)
    } catch (e) {
      set({ postsError: msg(e), down: e instanceof ApiDown || get().down })
    }
  },

  loadPost: async (slug, force = false) => {
    const cur = get().postBySlug[slug]
    if (cur?.loading || (cur?.data && !force)) return cur?.data ?? null
    set((s) => ({ postBySlug: { ...s.postBySlug, [slug]: { ...(cur ?? empty<PostView>()), loading: true } } }))
    try {
      const data = await api<PostView>(`/api/posts/${encodeURIComponent(slug)}`)
      set((s) => ({ postBySlug: { ...s.postBySlug, [slug]: { data, error: "", loading: false } } }))
      return data
    } catch (e) {
      set((s) => ({
        down: e instanceof ApiDown || s.down,
        postBySlug: { ...s.postBySlug, [slug]: { data: cur?.data ?? null, error: msg(e), loading: false } },
      }))
      return null
    }
  },

  loadAuthor: async (address, force = false) => {
    const key = address.toLowerCase()
    const cur = get().authorByAddress[key]
    if (cur?.loading || (cur?.data && !force)) return
    set((s) => ({ authorByAddress: { ...s.authorByAddress, [key]: { ...(cur ?? empty<AuthorView>()), loading: true } } }))
    try {
      const data = await api<AuthorView>(`/api/authors/${key}`)
      set((s) => ({ authorByAddress: { ...s.authorByAddress, [key]: { data, error: "", loading: false } } }))
    } catch (e) {
      set((s) => ({
        down: e instanceof ApiDown || s.down,
        authorByAddress: { ...s.authorByAddress, [key]: { data: cur?.data ?? null, error: msg(e), loading: false } },
      }))
    }
  },

  afterWrite: async (slug, author) => {
    await Promise.all([
      get().refresh(),
      get().loadPosts(),
      slug ? get().loadPost(slug, true) : Promise.resolve(null),
      author ? get().loadAuthor(author, true) : Promise.resolve(),
    ])
  },
}))

let polling = false
export function startPolling() {
  if (polling) return
  polling = true
  const s = useStore.getState()
  void s.refresh()
  void s.loadPosts()
  const tick = async () => {
    const wasDown = useStore.getState().down
    await useStore.getState().refresh()
    const st = useStore.getState()
    if (wasDown && !st.down) {
      // Back up: re-read whatever failed while it was away.
      void st.loadPosts()
      for (const [slug, slot] of Object.entries(st.postBySlug)) if (!slot.data) void st.loadPost(slug, true)
      for (const [a, slot] of Object.entries(st.authorByAddress)) if (!slot.data) void st.loadAuthor(a, true)
    }
    setTimeout(tick, st.down ? 5_000 : 30_000)
  }
  setTimeout(tick, 30_000)
}

/** Backed posts only: entries from older test deployments are hidden. */
export function useBackedPosts(): PostSummary[] | null {
  const posts = useStore((s) => s.posts)
  return posts ? posts.filter((p) => p.backed) : null
}

// ------------------------------------------------------------------ formatting and links

export const usdc = (x: number | null | undefined) =>
  x === null || x === undefined || Number.isNaN(x) ? "—" : x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const count = (x: number | null | undefined) => (x === null || x === undefined ? "—" : x.toLocaleString("en-US"))

export const short = (h: string | null | undefined, head = 6, tail = 4) =>
  !h ? "—" : h.length <= head + tail + 2 ? h : `${h.slice(0, head + 2)}…${h.slice(-tail)}`

const ARC = "https://explorer.testnet.arc.io"
const SUI = "https://suiscan.xyz/testnet"
const WALRUS = "https://aggregator.walrus-testnet.walrus.space"

export const links = {
  tx: (h: string) => `${useStore.getState().config?.arcExplorer ?? ARC}/tx/${h}`,
  address: (a: string) => `${useStore.getState().config?.arcExplorer ?? ARC}/address/${a}`,
  suiObject: (id: string) => `${useStore.getState().config?.suiExplorer ?? SUI}/object/${id}`,
  suiTx: (d: string) => `${useStore.getState().config?.suiExplorer ?? SUI}/tx/${d}`,
  walrusByObject: (id: string) => `${useStore.getState().config?.walrusAggregator ?? WALRUS}/v1/blobs/by-object-id/${id}`,
  walrusBlob: (blobId: string) => `${useStore.getState().config?.walrusAggregator ?? WALRUS}/v1/blobs/${blobId}`,
  /** `v` changes whenever the post changes, so a cached badge is never stale. */
  badge: (slug: string, v?: string) => `/api/badge/${encodeURIComponent(slug)}.svg${v ? `?v=${encodeURIComponent(v)}` : ""}`,
}

export const START_COMMAND = "cd hexus && bun run dev:server"
