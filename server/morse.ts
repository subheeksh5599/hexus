// Everything Hexus reads from and writes to Morse (Sui + Walrus).
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import {
  KeypairAdapter,
  morseConfig,
  RpcPublicationReader,
  createPublication,
  createCollection,
  addEntryFromBytes,
  publishDirect,
  DefaultWalrusWriteAdapter,
  HttpAggregatorReadAdapter,
  type Entry,
} from "@arcadiasystems/morse-sdk";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { POSTS_COLLECTION, REPORTS_COLLECTION } from "../shared/hexus";
import { env } from "./env";

const DATA = join(import.meta.dir, "..", "data");
mkdirSync(DATA, { recursive: true });
const STATE = join(DATA, "morse.json");
const BLOBS = join(DATA, "blobs");
mkdirSync(BLOBS, { recursive: true });

export const config = morseConfig({ network: "testnet" });
export const sui = new SuiGrpcClient({ network: "testnet", baseUrl: config.rpcUrl });
const keypair = Ed25519Keypair.fromSecretKey(env("SUI_PUBLISHER_KEY"));
export const publisherAddress = keypair.toSuiAddress();
const adapter = KeypairAdapter.fromSecretKey(env("SUI_PUBLISHER_KEY"), sui);
const reader = RpcPublicationReader.fromMorseConfig(config, sui);
const walrusRead = HttpAggregatorReadAdapter.fromMorseConfig(config, sui);
const walrusWrite = DefaultWalrusWriteAdapter.fromConfig(
  { network: "testnet", suiClient: sui, uploadRelay: { host: "https://upload-relay.testnet.walrus.space", sendTip: { max: 10_000_000 } } } as any,
  keypair,
);
export const EPOCHS = Number(process.env.WALRUS_EPOCHS ?? 53);

interface MorseState {
  publicationId: string;
  publisherCapId: string;
  slug: string;
}

export function state(): MorseState | null {
  if (process.env.MORSE_PUBLICATION_ID && process.env.MORSE_PUBLISHER_CAP_ID)
    return { publicationId: process.env.MORSE_PUBLICATION_ID, publisherCapId: process.env.MORSE_PUBLISHER_CAP_ID, slug: process.env.MORSE_SLUG ?? "" };
  return existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : null;
}

function need(): MorseState {
  const s = state();
  if (!s) throw new Error("Morse publication not set up: run `bun scripts/setup-morse.ts`");
  return s;
}

/** One-time: create the Hexus publication with its two collections. */
export async function setupPublication(slug: string): Promise<MorseState> {
  const existing = state();
  if (existing) return existing;
  const pub = await createPublication(adapter, config, { name: "Hexus", slug });
  const s = { publicationId: pub.publicationId, publisherCapId: pub.publisherCapId, slug };
  writeFileSync(STATE, JSON.stringify(s, null, 2));
  for (const name of [POSTS_COLLECTION, REPORTS_COLLECTION]) {
    await createCollection(adapter, config, { publicationId: pub.publicationId as any, publisherCapId: pub.publisherCapId as any, name, storageMode: "blob" });
  }
  return s;
}

// ------------------------------------------------------------------ entries

const nameCache = new Map<string, Map<string, number>>(); // collection -> name -> id

export async function findEntryId(collection: string, name: string): Promise<number | null> {
  const cached = nameCache.get(collection)?.get(name);
  if (cached !== undefined) return cached;
  const s = need();
  const map = new Map<string, number>();
  for await (const e of reader.scanEntries(s.publicationId as any, collection, { pageSize: 50 })) map.set(e.name, e.id);
  nameCache.set(collection, map);
  return map.get(name) ?? null;
}

export async function listEntries(collection: string): Promise<Entry[]> {
  const s = need();
  const out: Entry[] = [];
  for await (const e of reader.scanEntries(s.publicationId as any, collection, { pageSize: 50 })) out.push(e);
  return out.sort((a, b) => a.id - b.id);
}

export async function getEntry(collection: string, id: number, publicationId?: string): Promise<Entry> {
  return reader.getEntry((publicationId ?? need().publicationId) as any, collection, id);
}

/** Add a new entry (revision 0) with the given bytes. */
export async function addEntry(collection: string, name: string, bytes: Uint8Array, contentType = "application/json") {
  const s = need();
  const res = await addEntryFromBytes(adapter, config, {
    walrus: walrusWrite,
    publicationId: s.publicationId as any,
    publisherCapId: s.publisherCapId as any,
    collectionName: collection,
    name,
    bytes,
    contentType,
    upload: { epochs: EPOCHS, deletable: true },
  } as any);
  nameCache.get(collection)?.set(name, res.entryId);
  return { entryId: res.entryId, digest: res.digest };
}

/** Append a public revision with the given bytes. */
export async function addRevision(collection: string, entryId: number, bytes: Uint8Array, contentType = "application/json") {
  const s = need();
  const up = await walrusWrite.uploadBlob(bytes, { epochs: EPOCHS, deletable: true });
  const res = await publishDirect(adapter, config, {
    publicationId: s.publicationId as any,
    publisherCapId: s.publisherCapId as any,
    collectionName: collection,
    entryId,
    blobObjectId: up.blobObjectId,
    contentType,
  });
  return { revisionId: res.revisionId, digest: res.digest, blobId: up.blobId, blobObjectId: up.blobObjectId };
}

/** Bytes of a revision, read from Walrus and cached on disk by blob object id. */
export async function readRevision(rev: Entry["revisions"][number]): Promise<Uint8Array | null> {
  const key = rev.blobRef.kind === "blob" ? rev.blobRef.blobObjectId : rev.blobRef.patchId;
  const file = join(BLOBS, String(key).replace(/[^a-zA-Z0-9]/g, ""));
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  try {
    const bytes = await walrusRead.readBlobRef(rev.blobRef);
    writeFileSync(file, bytes);
    return bytes;
  } catch {
    return null;
  }
}

/** The publisher's SUI (gas) and WAL (storage) balances, in whole tokens. */
export async function suiBalances(): Promise<{ SUI: number; WAL: number }> {
  const r = await sui.listBalances({ owner: publisherAddress });
  const pick = (suffix: string) => Number(r.balances.find((b) => b.coinType.endsWith(suffix))?.balance ?? 0) / 1e9;
  return { SUI: pick("::sui::SUI"), WAL: pick("::wal::WAL") };
}
