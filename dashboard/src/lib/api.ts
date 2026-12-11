export interface Config {
  hexus: `0x${string}` | null;
  chainId: number;
  arcExplorer: string;
  suiExplorer: string;
  walrusAggregator: string;
  publicationId: string | null;
  publisher: string;
  check: number;
}

export interface PostSummary {
  slug: string;
  entryId: number;
  title: string;
  excerpt: string;
  revisions: number;
  backed: boolean;
  checks: number;
  reports: number;
}

export interface Rev {
  index: number;
  hash: string | null;
  blobObjectId: string;
  suiAuthor: string;
  title: string | null;
  body: string | null;
  label: "original" | "paid" | "own-fix" | "dodged" | "silent" | "unreadable";
  text: string;
  arc: { tx: string; checkNumber?: number; reporter?: string; reportId?: number } | null;
  reportIds: number[];
  diff: { op: "add" | "del"; text: string }[];
}

export interface ReportView {
  reportId: number;
  reporter: string;
  tx: string;
  status: "open" | "paid" | "rejected";
  quote: string | null;
  what: string | null;
  fix: string | null;
  stored: boolean;
  morseEntryId: number | null;
  check: { number: number; tx: string; amount: number } | null;
  rejected: { reason: string; tx: string } | null;
}

export interface PostView {
  slug: string;
  publicationId: string;
  collection: string;
  entryId: number;
  morseRef: `0x${string}`;
  backed: boolean;
  postId: number | null;
  author: string | null;
  fund: number;
  checksPaid: number;
  openReports: number;
  current: { title: string | null; body: string | null; index: number } | null;
  revisions: Rev[];
  pending: { tx: string; kind: string; contentHash: string }[];
  reports: ReportView[];
}

export interface TrackView {
  publicationId: string;
  collection: string;
  entryId: number;
  name: string;
  publicHead: number | null;
  revisions: { index: number; hash: string | null; suiAuthor: string; blobObjectId: string; title: string | null; body: string | null; readable: boolean; diff: { op: "add" | "del"; text: string }[] }[];
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({ error: `Server answered ${r.status}` }));
  if (!r.ok) throw new Error(j.error ?? `Server answered ${r.status}`);
  return j as T;
}

export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
