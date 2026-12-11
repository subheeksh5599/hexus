import { useSyncExternalStore } from "react"

export type Page = "overview" | "posts" | "write" | "desk" | "authors" | "verify"

export type Route =
  | { page: "overview" }
  | { page: "posts"; slug?: string }
  | { page: "write" }
  | { page: "desk" }
  | { page: "authors"; address?: string }
  | { page: "verify"; publication?: string; collection?: string; entry?: string }

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, "")
  const [path, query = ""] = raw.split("?")
  const [page, a] = path.split("/").map((p) => decodeURIComponent(p))
  const q = new URLSearchParams(query)
  if (page === "posts") return { page, slug: a || undefined }
  if (page === "authors") return { page, address: a || undefined }
  if (page === "verify")
    return {
      page,
      publication: q.get("publication") ?? undefined,
      collection: q.get("collection") ?? undefined,
      entry: q.get("entry") ?? undefined,
    }
  if (page === "write" || page === "desk") return { page }
  return { page: "overview" }
}

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb)
  return () => window.removeEventListener("hashchange", cb)
}

let cached = parse()
let key = location.hash
function snapshot() {
  if (location.hash !== key) {
    key = location.hash
    cached = parse()
  }
  return cached
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, snapshot)
}

export function href(r: Route): string {
  switch (r.page) {
    case "overview":
      return "#/"
    case "posts":
      return r.slug ? `#/posts/${encodeURIComponent(r.slug)}` : "#/posts"
    case "authors":
      return r.address ? `#/authors/${encodeURIComponent(r.address)}` : "#/authors"
    case "verify": {
      const q = new URLSearchParams()
      if (r.publication) q.set("publication", r.publication)
      if (r.collection) q.set("collection", r.collection)
      if (r.entry !== undefined && r.entry !== "") q.set("entry", r.entry)
      const s = q.toString()
      return s ? `#/verify?${s}` : "#/verify"
    }
    default:
      return `#/${r.page}`
  }
}

export function go(r: Route) {
  location.hash = href(r)
}
