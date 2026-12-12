# Hexus API

Base URL: https://hexus-theta.vercel.app, or a local server (`bun run dev:server`, port 8787). All bodies are JSON.
Every write needs an Arc transaction first. The browser signs it with the user's own wallet,
then sends the tx hash here. The server checks the transaction on Arc. Only then does it write to
Walrus through Morse. The server never signs on Arc.

Contract: `0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd` on Arc testnet (chain 5042002), verified on
https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd.
ABI: `shared/abi.ts`. Hash helpers: `shared/hexus.ts`. Use them in the browser so the bytes and hashes match the server.

## Reads

| Route | Returns |
|---|---|
| `GET /api/config` | `{ hexus, chainId, arcExplorer, suiExplorer, walrusAggregator, publicationId, publisher, check }` |
| `GET /api/health` | live state of both chains: contract, Arc head, event count, publisher SUI/WAL, `ready` |
| `GET /api/posts` | `[{ slug, entryId, title, excerpt, revisions, backed, checks, reports }]`, newest first |
| `GET /api/posts/:slug` | the full post (below) |
| `GET /api/track?publication=0x…&collection=posts&entry=0` | any Morse entry from any publication: revisions with text and line diffs |
| `GET /api/authors/:address` | `{ address, posts: [{ slug, title, fund, checks, ownFixes, dodged, silent, openReports, rejected }], total, paidToWallets, usdcPaid }` |
| `GET /api/badge/:slug.svg` | embeddable SVG, e.g. "hexus · 1 check paid · no silent edits". Green when clean, red when there are dodged or silent edits, grey when the post is not backed. Use `<img src=…>` on any site. |

`/api/posts` hides addresses listed in `HEXUS_UNLISTED` (test runs; add `?all=1` to include them). It also lists Morse entries that are not backed on the current contract (`backed: false`), such as posts from older test deployments. Hide them in lists.

`GET /api/posts/:slug`:

```jsonc
{
  "slug": "deposit-rules", "publicationId": "0x…", "collection": "posts", "entryId": 3,
  "morseRef": "0x…", "backed": true, "postId": 0, "author": "0x…",
  "fund": 2.56, "checksPaid": 1, "openReports": 0,
  "current": { "title": "…", "body": "…", "index": 3 },
  "revisions": [{
    "index": 1, "hash": "0x…", "blobObjectId": "0x…", "suiAuthor": "0x…",
    "title": "…", "body": "…",
    "label": "original" | "paid" | "own-fix" | "dodged" | "silent" | "unreadable",
    "text": "Correction paid: check #0x01 to the reader who found it",
    "arc": { "tx": "0x…", "checkNumber": 1, "reporter": "0x…", "reportId": 0 } | null,
    "reportIds": [1],            // reports whose quoted text this revision removed (dodged / silent)
    "diff": [{ "op": "del", "text": "…" }, { "op": "add", "text": "…" }]
  }],
  "pending": [{ "tx": "0x…", "kind": "check", "contentHash": "0x…" }], // committed on Arc, not yet on Walrus: retry the revision POST
  "reports": [{
    "reportId": 0, "reporter": "0x…", "tx": "0x…", "status": "open" | "paid" | "rejected",
    "quote": "3 months of rent", "what": "…", "fix": "…", "stored": true, "morseEntryId": 4,
    "check": { "number": 1, "tx": "0x…", "amount": 2.56 } | null,
    "rejected": { "reason": "…", "tx": "0x…" } | null
  }]
}
```

## Labels

| label | meaning | colour |
|---|---|---|
| `original` | revision 0, matches the hash committed when the post was backed | neutral |
| `paid` | matches a `payCheck` commitment: a reader found it and was paid 2.56 USDC | green |
| `own-fix` | matches a `recordEdit` commitment and touches no unpaid reported text | neutral |
| `dodged` | recorded as an own edit, but it removed text a reader had already reported, and no check was paid. This includes reports the author **rejected** and then fixed anyway. | red |
| `silent` | on Walrus with no commitment on Arc at all | red |
| `unreadable` | Walrus could not return the bytes (expired/unavailable) | grey |

## Writes: sign on Arc first, then POST

All amounts are native USDC (18 decimals). Use `parseEther("2.56")`.

**Write a post**
1. `slug`: lowercase letters, digits and dashes, 3 to 63 characters, unique.
2. `ref = morseRef(config.publicationId, "posts", slug)`, `hash = contentHash(postBytes({title, body}))`.
3. Wallet: `backPost(ref, hash)` with `value ≥ 2.56 USDC` (the fund).
4. `POST /api/posts { slug, title, body, arcTx }` → `{ slug, entryId, suiTx }`.

**Report a mistake (reader)**
1. `fileReport(postId, quoteHash(quote))` with `value = 0.32 USDC` exactly (`DEPOSIT`), where `quote` is the exact selected text.
   - The deposit comes back with the check (the reader receives 2.88 USDC in total).
   - If the author rejects, the deposit is burned to `0x…dEaD`, so the author gains nothing.
   - First finder wins. The same quote on the same post reverts with `AlreadyReported(reportId)` while that report is open or paid. Once it is rejected, anyone can report it again.
   - Before the wallet opens, read `claimByQuote(postId, quoteHash)` (reportId + 1, or 0 if free) to tell the reader “already reported by someone else”.
2. `POST /api/reports { slug, quote, what, fix?, arcTx }` → `{ reportId, entryId, suiTx }`.

**Fix and pay (author)**
1. `payCheck(reportId, contentHash(postBytes({title, body})))` pays the reporter 2.56 USDC from the fund.
2. `POST /api/posts/:slug/revisions { title, body, arcTx }` → `{ revisionId, suiTx, blobId }`.

**Own edit (author)**: `recordEdit(postId, hash, note)`, then the same revision POST.

**Reject (author)**: `rejectReport(reportId, reason)`. This happens on Arc only, with no POST.

**Fund**: `addFund(postId)` with value (anyone). `withdraw(postId, amount)` is author only and locked while reports are open. It can never touch report deposits, which are held separately (`heldDeposits`).

Revision POSTs are idempotent. If the Arc step succeeded but the POST failed, send the same POST
again with the same `arcTx`. `pending` on the post lists the commitments that are still waiting.

## Errors

Non-2xx responses are `{ "error": "plain sentence" }`. 400 means bad input, 403 means not the
author, 404 means unknown, 409 means the Arc record disagrees with the text, and 502 means an
upstream failure. In the browser, call `simulateContract` before sending: it decodes contract
errors (`NotAuthor`, `FundEmpty`, `ReportNotOpen`, `WrongDeposit`, `AlreadyReported`, …) before the wallet opens. `dashboard/src/lib/wallet.ts`
already does this and maps them to sentences.
