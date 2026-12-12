<div align="center">

# HEXUS

### Paid corrections for posts on Walrus. Readers who catch a mistake get a USDC check on Arc, and an edit with no check behind it shows up in red.

[![Watch the demo](https://img.shields.io/badge/watch%20the%20demo-2%3A06-e11d48)](https://x.com/subheeksh/status/2131659526147604854)
[![Local copy](https://img.shields.io/badge/local%20copy-mp4-6b7280)](docs/media/demo.mp4)
[![Live site](https://img.shields.io/badge/live-hexus--theta.vercel.app-111827)](https://hexus-theta.vercel.app)
[![Tests](https://img.shields.io/badge/tests-50%20passing-2ecc71)](#tests)
[![Arc testnet](https://img.shields.io/badge/Arc-testnet%20live-3b82f6)](https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd)
[![Walrus testnet](https://img.shields.io/badge/Walrus-testnet%20live-14b8a6)](https://aggregator.walrus-testnet.walrus.space/v1/blobs/8y2kn4GWeAQKk4VN5whNJgnIBs2WPUBK8XR91encHhs)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Stack](https://img.shields.io/badge/Solidity%20%C2%B7%20Bun%20%C2%B7%20TypeScript%20%C2%B7%20Morse-14151a)

**[ Live site ↗ ](https://hexus-theta.vercel.app)** · **[ ▶ Demo video ↗ ](https://x.com/subheeksh/status/2131659526147604854)** · **[ Verify a post yourself ↓ ](#-see-it-in-one-command)** · **[ How it works ↓ ](#how-hexus-works)** · **[ Honesty table ↓ ](#whats-real-vs-pending--the-honesty-table)** · **[ Run it ↓ ](#run-it-locally)**

<a href="https://x.com/subheeksh/status/2131659526147604854"><img src="docs/media/demo-poster.jpg" width="820" alt="Hexus dashboard overview: checks paid, events on Arc, open reports, and every post's revisions by label"></a>

</div>

A post on the open web can be changed after you read it, and nobody has to say so. Hexus makes that change cost something and makes it visible. An author backs a post with USDC on Arc. The post itself is stored on Walrus through Morse, one immutable revision per edit. When a reader finds a mistake, they quote the exact wrong words; if the author fixes it, the author pays the reader a **$2.56 check** in the same Arc transaction that commits the fixed text. Every revision on Walrus is checked against the commitments on Arc, so an edit that skipped the check has nowhere to hide: it is labelled **dodged** or **silent**, in red, under the post.

```
every revision on Walrus  −  every revision committed on Arc  =  silent edits
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Hexus contract | Live on Arc testnet, source verified | [`0xB7dEB83f…15b51bd`](https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd), deployed in block 76744471 |
| Morse publication | Live on Sui testnet, posts and reports on Walrus testnet | publication [`0x05628e6c…16d6aaf`](https://suiscan.xyz/testnet/object/0x05628e6c005196c0c53b74596f5d6d66332942a92f88f7ea83a24b8b216d6aaf) |
| Demo post `deposit-rules-mxirkhub` | Four revisions, one of each red and green label | [re-read it with no keys](#-see-it-in-one-command) |
| Demo video | 2:06, recorded on the live site | [on X](https://x.com/subheeksh/status/2131659526147604854) · [local copy](docs/media/demo.mp4) |
| Website | Live: landing, dashboard and API | **https://hexus-theta.vercel.app** · [dashboard](https://hexus-theta.vercel.app/dashboard/) · [demo post](https://hexus-theta.vercel.app/dashboard/#/posts/deposit-rules-mxirkhub) |
| Backend API | Live at `/api/*`, or locally with `bun run dev:server` | [`docs/API.md`](docs/API.md) |
| End-to-end testnet run | Passing | [`scripts/e2e.ts`](scripts/e2e.ts), receipts [below](#the-demo-post-transaction-by-transaction) |
| Landing page | Runs locally at `/` | [`site/landing`](site/landing), built by [`scripts/site/reskin.py`](scripts/site/reskin.py) |
| Dashboard | Runs locally at `/dashboard/` (`bun run build:dashboard`, then `bun run dev:server`) | [`dashboard/`](dashboard) |
| Browser run with real wallet signatures | Passing: write → report → fix and pay, all through the dashboard | [`scripts/ui_e2e.py`](scripts/ui_e2e.py), post [`tenancy-notice-6ad8d5`](https://hexus-theta.vercel.app/dashboard/#/posts/tenancy-notice-6ad8d5) (run against the local server; the hosted run is waiting on Walrus testnet writes) |

## ▶ Demo

<a href="https://x.com/subheeksh/status/2131659526147604854"><img src="docs/media/demo-poster.jpg" width="640" alt="Frame from the Hexus demo video"></a>

**[▶ Watch the demo (2:06)](https://x.com/subheeksh/status/2131659526147604854)** · **[ Local copy ↗ ](docs/media/demo.mp4)** · **[ What's real vs pending ↗ ](#whats-real-vs-pending--the-honesty-table)**

The recording runs on the live site, in this order:

1. **Landing.** The headline, the four revision cards (original, paid, dodged, silent) and how Hexus decides, with live counts read from Arc and Walrus.
2. **Overview.** A wallet connected on Arc testnet; checks paid, events on Arc, open reports and edits without a check, plus each post's revisions by label.
3. **The demo post** [`deposit-rules-mxirkhub`](https://hexus-theta.vercel.app/dashboard/#/posts/deposit-rules-mxirkhub). The label strip, the green and red margin lines, and the revision timeline with each diff. The paid revision links to [its Arc transaction](https://explorer.testnet.arc.io/tx/0x51a9c5c5f1d1d976e3d1b2b3f8c9db9b48d56f05f9398dbf14d6c82273f6ced0) and [its bytes on Walrus](https://aggregator.walrus-testnet.walrus.space/v1/blobs/8y2kn4GWeAQKk4VN5whNJgnIBs2WPUBK8XR91encHhs).
4. **Report these words.** Typing “3 months of rent”: Hexus reads `claimByQuote` on Arc and refuses before the wallet opens, because report 1 already holds it and was paid with check #0x01.
5. **Write, Authors, Verify.** Backing a new post, an author's public record with the embeddable badge, and any Morse entry's revision history read straight from Sui and Walrus.

## The 20-second pitch

Corrections online run on trust. A blog post, a guide, a docs page or a news story can be quietly rewritten, and the reader who pointed out the error gets nothing, not even proof they were first. Donald Knuth solved the reward half in 1968 with a $2.56 check (one hexadecimal dollar) to the first finder of each error. His paper checks ended in 2008 because of check fraud, and on November 25, 2026 he paused the bounty because LLM-assisted readers were sending duplicate reports faster than he could read them.

**Hexus is that check, rebuilt so it survives both failures.** The check is a USDC transfer on Arc, so no bank details leave anyone's hands. A report costs a 0.32 USDC deposit and only the first finder of a quote can file it, so a flood of duplicates costs the flooder. And because every revision of the post lives on Walrus, the check is not just a reward: it is the only way an edit to a reported line stays green.

```
Author ── backPost(ref, hash(v0)) + 5.12 USDC ──▶ Arc        v0 ──▶ Walrus (Morse revision 0)
Reader ── fileReport(post, hash("3 months")) + 0.32 deposit ──▶ Arc     report ──▶ Walrus
Author ── payCheck(report, hash(v1)) ──▶ Arc: reader +2.56 check +0.32 deposit back
                                                               v1 ──▶ Walrus (revision 1)  ✓ paid
Anyone ── reads Walrus revisions, re-hashes them, matches each to an Arc commitment
          no match ─────────────────────────────────────────────────────────────▶ ✗ silent
          own edit that removed a reported line, no check ─────────────────────▶ ✗ dodged
```

## Table of contents

- [Live status](#live-status)
- [Demo](#-demo)
- [The 20-second pitch](#the-20-second-pitch)
- [See it in one command](#-see-it-in-one-command)
- [The demo post, transaction by transaction](#the-demo-post-transaction-by-transaction)
- [What Hexus is NOT](#what-hexus-is-not)
- [The problem](#the-problem)
- [How Hexus works](#how-hexus-works)
- [The six labels](#the-six-labels)
- [Why it needs both chains](#why-it-needs-both-chains)
- [Architecture](#architecture)
- [The contract](#the-contract)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Attack → test](#attack--test)
- [Engineering decisions & the traps that taught me something](#engineering-decisions--the-traps-that-taught-me-something)
- [What's real vs pending — the honesty table](#whats-real-vs-pending--the-honesty-table)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Tech stack](#tech-stack)
- [Limitations](#limitations)
- [Next](#next)
- [Where the idea comes from](#where-the-idea-comes-from)
- [License](#license)

## ▶ See it in one command

Anyone can re-read the demo post from the chains with no server and no keys. The verifier pulls every Morse revision from Sui, downloads its bytes from the public Walrus aggregator, re-hashes them, reads the Hexus logs on Arc and labels each revision:

```console
$ bun install
$ bun --env-file=.env.example scripts/verify.ts deposit-rules-mxirkhub
post       deposit-rules-mxirkhub
morse      publication 0x05628e6c005196c0c53b74596f5d6d66332942a92f88f7ea83a24b8b216d6aaf · posts entry 3
arc        post 1 · author 0x2Dc1Cc688CB2d875e63Dbf0ac3a97f5959e98105 · fund 2.56 USDC

rev 0  original   bytes 0xd1bd229d…  blob 0xbbe97557…  arc 0xb3f50fb5…
        Original, as backed on Arc
rev 1  paid       bytes 0xed242719…  blob 0x270d33f2…  arc 0x51a9c5c5…
        Correction paid: check #0x01 to the reader who found it
        - In most cities the deposit is capped at 3 months of rent.
        + In most cities the deposit is capped at 2 months of rent.
rev 2  dodged     bytes 0xa95385a6…  blob 0xf724f631…  arc 0x43814096…
        Changed text a reader had reported, without paying the check
        - The landlord must return it within 60 days of the keys coming back.
        + The landlord must return it within 30 days of the keys coming back.
rev 3  silent     bytes 0x54b1853e…  blob 0x5069a624…  arc —
        Silent edit: changed on Walrus with no record on Arc
        - Keep dated photos of every room on the day you move in.
        + Keep photos of the rooms on the day you move in.

report 1  paid     “3 months of rent”  check #1
report 2  rejected “within 60 days”  reason: not an error

checks 1 · own fixes 0 · dodged 1 · silent 1 · open reports 0
```

Verified on a fresh copy of the tracked files with an empty environment: it took 2.5 s and needed nothing but `.env.example`.

## The demo post, transaction by transaction

Every row is a real testnet transaction made by [`scripts/e2e.ts`](scripts/e2e.ts). The author, the reader and the late reader are three separate wallets.

| Step | Arc transaction | What changed |
|---|---|---|
| Author backs the post with 5.12 USDC | [`0xb3f50fb5…`](https://explorer.testnet.arc.io/tx/0xb3f50fb5c5266085090ef3b6fc10c470efbd3167fc8dc642afd4503bf0e787cd) | Revision 0 stored on Walrus, blob [`oV5O74b3…`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/oV5O74b3uJ_P_j22pmzRXY0FOCLb-ZJ_eMeZPmirK7s) |
| Reader reports “3 months of rent” with a 0.32 deposit | [`0x432e2945…`](https://explorer.testnet.arc.io/tx/0x432e294594fbcfc97a1f4d12d5ceacbf5dc8f400ab3c4b9264ff42f132ed32b2) | Report stored on Walrus as Morse entry 3 of `reports` |
| A second reader reports the same words | none: refused in simulation | `AlreadyReported(1)`, nothing sent |
| Author fixes it and pays | [`0x51a9c5c5…`](https://explorer.testnet.arc.io/tx/0x51a9c5c5f1d1d976e3d1b2b3f8c9db9b48d56f05f9398dbf14d6c82273f6ced0) | Reader +2.88 USDC (2.56 check + 0.32 deposit). Revision 1, blob [`8y2kn4GW…`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/8y2kn4GWeAQKk4VN5whNJgnIBs2WPUBK8XR91encHhs) |
| Reader reports “within 60 days” | [`0x2a8fe735…`](https://explorer.testnet.arc.io/tx/0x2a8fe7350c8f0e7821afbea7af1281fca7759562e7cd854e60738dd05862c733) | Report stored as Morse entry 4 |
| Author rejects it: “not an error” | [`0xe18c1de8…`](https://explorer.testnet.arc.io/tx/0xe18c1de8ff0c30991e4af7e3762cee9d8ff81c7438ad6a2a876e8c10bcc7c586) | Reader's 0.32 deposit burned to `0x…dEaD`; the author's balance and fund unchanged |
| …then changes that line anyway as an “own edit” | [`0x43814096…`](https://explorer.testnet.arc.io/tx/0x43814096002ed9896798d55e48f36af307fe963f0b7e7b63674c1545769b09fd) | Revision 2, blob [`_0vpgQ-v…`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/_0vpgQ-vslgik0ThiJ4CivRVDWkhh3_XjFIR32P9IPc): labelled **dodged** |
| A revision written straight to Morse, bypassing Hexus | none (Sui `GaUmqUaG…`) | Revision 3, blob [`lpe3ZXej…`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/lpe3ZXejhrtpvbALzxG9COgoHgEXgw-jUpJcE_H5Hq4): labelled **silent** |

The blob links open the raw revision bytes from the public aggregator, so the old wording stays readable next to the new.

## What Hexus is NOT

- **Not a fact-checker.** Hexus never decides who is right. The author decides whether to pay; Hexus makes sure the decision is public and that a fix without a check is visible.
- **Not a moderation system.** Nothing is taken down. A silent edit is shown, not reverted.
- **Not a token.** Checks, deposits and funds are plain USDC on Arc. There is nothing to buy into.
- **Not a diff scraper.** Scrapers catch the edits made while they happened to be watching. Hexus reads every revision Morse holds, so there is no gap between snapshots to slip an edit through.

## The problem

Online corrections fail in three ways, and each one is a missing record.

1. **Edits are invisible.** A page served from a server is whatever the server returns today. The previous wording, and the fact that it changed, is gone unless someone archived it first.
2. **Finding an error earns nothing.** The reader who emails a correction has no proof they were first, and no way to see whether it was ever applied.
3. **Rewards attract floods.** A bounty with no cost per report rewards whoever sends the most reports. Knuth's paused bounty is the clearest recent case: most of the reports were duplicates.

## How Hexus works

**1. Back a post.** The author picks an address (`deposit-rules`), and the browser computes two hashes with [`shared/hexus.ts`](shared/hexus.ts): `morseRef`, which names the Morse entry, and `contentHash`, which is keccak256 of the exact bytes the post will be stored as. The author's wallet calls `backPost(morseRef, contentHash)` with at least one check's worth of USDC. Only after the server has read that transaction on Arc and confirmed both hashes does it write revision 0 to Walrus through Morse.

**2. Report a mistake.** A reader selects the wrong words. Their wallet calls `fileReport(postId, hash(quote))` with a 0.32 USDC deposit. The full report (quote, what is wrong, suggested fix) is then stored on Walrus as its own Morse entry, so the record of who found it first does not depend on Hexus.

**3. Answer it.** The author has three moves, each one transaction:

| Move | What the contract does | What readers see |
|---|---|---|
| `payCheck(report, hash(fixed text))` | pays the reader 2.56 + their 0.32 deposit back, commits the new text's hash | the new revision is **paid**, in green |
| `rejectReport(report, reason)` | burns the deposit, records the reason, frees the quote for another reader | the reason, in public |
| `recordEdit(post, hash(text), note)` | commits an edit the author makes on their own | **own fix**, unless it removes a reported, unpaid quote: then **dodged** |

**4. Anyone checks.** For each Morse revision, Hexus downloads the bytes from Walrus, hashes them and looks for an unused Arc commitment with that hash. The rules live in one pure function, `classify` in [`shared/hexus.ts`](shared/hexus.ts), which the server, the verifier script and the browser all share.

## The six labels

| Label | When | Colour |
|---|---|---|
| `original` | Revision 0, matching the hash committed when the post was backed | neutral |
| `paid` | Matches a `payCheck` commitment | green |
| `own-fix` | Matches a `recordEdit` commitment and removes no reported, unpaid quote | neutral |
| `dodged` | Matches a `recordEdit`, but removes text a reader had reported before it, and that report was never paid. A report the author **rejected** and then fixed anyway counts. | red |
| `silent` | No Arc commitment at all | red |
| `unreadable` | Walrus could not return the bytes (expired or unavailable). Never guessed. | grey |

Two details keep the labels honest. Each commitment can account for **one** revision, so re-publishing the same text twice under one check leaves the second copy silent. And a report only counts against a revision when its stored quote hashes to the `quoteHash` filed on Arc, so a report entry cannot be swapped for a different quote after the fact.

## Why it needs both chains

| Hexus needs | Where it comes from | Without it |
|---|---|---|
| Every revision of a post, kept and readable | Morse revisions on Sui, bytes on Walrus | the old wording is gone and a silent edit cannot be shown |
| An ordered, public record of who reported what, and what the author committed to | Hexus events on Arc | no proof the reader was first, no way to tell paid from silent |
| A payment small enough for a typo | native USDC on Arc, where gas is paid in the same USDC (deploying the whole contract cost 0.034 USDC) | a $2.56 check eaten by its own fee |

Take away Walrus and there is nothing to compare against. Take away Arc and there is nothing to compare with. The silent-edit check is the set difference between the two.

## Architecture

```mermaid
flowchart TB
  subgraph People["People"]
    direction LR
    A["Author wallet"]
    R["Reader wallet"]
    V["Anyone verifying"]
  end
  subgraph Web["Browser"]
    direction LR
    H["shared/hexus.ts<br/>bytes, hashes, labels"]
    W["dashboard/src/lib/wallet.ts<br/>simulate, sign, explain errors"]
  end
  subgraph Server["Hexus server (Bun + Hono)"]
    direction LR
    I["server/index.ts<br/>sign-then-post writes"]
    P["server/post.ts<br/>post view and tallies"]
    AR["server/arc.ts<br/>logs and receipts"]
    M["server/morse.ts<br/>Morse reads and writes"]
  end
  subgraph Chains["Chains"]
    direction LR
    ARC["Arc testnet<br/>Hexus.sol, USDC"]
    SUI["Sui testnet<br/>Morse publication"]
    WAL["Walrus testnet<br/>revision bytes"]
  end
  A --> W
  R --> W
  W -->|backPost, fileReport, payCheck| ARC
  W -->|tx hash + text| I
  I --> AR
  I --> M
  AR -->|getLogs, receipts| ARC
  M -->|entries, revisions| SUI
  M -->|blobs| WAL
  V -->|scripts/verify.ts| P
  P --> AR
  P --> M
```

The browser signs every Arc transaction with the user's own wallet and sends only the transaction hash and the text to the server. The server holds one key, the Sui publisher, and uses it only after it has read a matching Arc commitment, so it can never publish a revision that no author paid for or committed to.

```mermaid
sequenceDiagram
  participant Au as Author wallet
  participant Arc as Hexus on Arc
  participant S as Hexus server
  participant Mo as Morse / Walrus
  Au->>Arc: payCheck(report 1, hash(v1))
  Arc-->>Au: CheckPaid, reader +2.88 USDC
  Au->>S: POST /api/posts/:slug/revisions {v1, arcTx}
  S->>Arc: receipt: success, to Hexus, from author, hash(v1) committed?
  S->>Mo: upload v1, publishDirect → revision 1
  S-->>Au: {revisionId: 1, suiTx}
```

### HTTP surface

| Route | Does |
|---|---|
| `GET /api/config` · `GET /api/health` | contract, publication and live state of both chains |
| `GET /api/posts` · `GET /api/posts/:slug` | posts, and one post with every revision labelled, its diff, reports and checks |
| `GET /api/authors/:address` | an author's record across posts: checks paid, own fixes, dodged, silent, wallets paid |
| `GET /api/badge/:slug.svg` | live badge for any site, green when clean, red with unpaid edits |
| `GET /api/track` | revision history and diffs of any Morse entry in any publication |
| `POST /api/posts` · `/api/posts/:slug/revisions` · `/api/reports` | write to Morse, only after the matching Arc transaction checks out |

Full shapes, error codes and the sign-then-post sequence for each action are in [`docs/API.md`](docs/API.md).

## The contract

[`contracts/src/Hexus.sol`](contracts/src/Hexus.sol) holds no admin key, no owner and no upgrade path. Its money rules:

| Rule | Value |
|---|---|
| Check | 2.56 USDC (`CHECK`), from the post's fund to the reporter |
| Report deposit | exactly 0.32 USDC (`DEPOSIT`), refunded with the check, burned to `0x…dEaD` on rejection |
| Minimum fund to back a post | one check |
| Who can add to a fund | anyone |
| Withdrawing a fund | author only, and only when no report is open |
| Duplicates | one open-or-paid report per quote per post; a rejected quote can be reported again |

Report deposits are held apart from every fund (`heldDeposits`), so the contract's balance always equals the sum of funds plus the deposits of open reports. The fuzz test checks that equality after random runs of reports and checks.

## Where the guarantee is enforced

| Guarantee | Where | The test that covers it |
|---|---|---|
| The reader is paid exactly 2.56 plus their deposit | `Hexus.payCheck` | `test_payCheck_paysReaderExactly256` |
| A failed payment leaves the report open and the fund whole | `Hexus.payCheck` | `test_payCheck_revertsIfReporterRefusesPayment` |
| Rejecting gains the author nothing | `Hexus.rejectReport` | `test_reject_authorGainsNothing` |
| First finder only | `Hexus.fileReport` | `test_fileReport_firstFinderOnly`, `test_fileReport_duplicateStaysRefusedAfterPayment` |
| A report needs the exact deposit | `Hexus.fileReport` | `test_fileReport_requiresExactDeposit` |
| An author cannot drain the fund to dodge an open report | `Hexus.withdraw` | `test_withdraw_lockedWhileReportsOpen` |
| Deposits never leave through a withdrawal | `Hexus.withdraw` | `test_withdraw_cannotTouchHeldDeposits` |
| Contract balance = funds + held deposits | whole contract | `testFuzz_fundConservation` |
| An edit with no commitment is silent | `classify` | `an edit with no Arc record is silent and names the report it removed` |
| Reject-then-fix is still dodged | `classify` | `rejecting a report and then removing the quoted text is still dodged` |
| One commitment covers one revision | `classify` | `one commitment cannot cover two identical revisions` |
| Unreadable bytes are labelled, not guessed | `classify` | `unreadable bytes are labelled, not guessed` |
| The server publishes only committed text | `POST /api/posts`, `/revisions` | [`scripts/e2e.ts`](scripts/e2e.ts) on testnet |

## Attack → test

| The abuse | What stops it |
|---|---|
| Author quietly rewrites the post through Morse | labelled `silent`: `an edit with no Arc record is silent and names the report it removed`, and revision 3 of the demo post |
| Author rejects a valid report, then fixes it for free | labelled `dodged`: `rejecting a report and then removing the quoted text is still dodged`, and revision 2 of the demo post |
| Author rejects reports to pocket the deposits | deposit is burned, not paid to the author: `test_reject_authorGainsNothing` |
| Author empties the fund when a report arrives | `test_withdraw_lockedWhileReportsOpen` |
| Reader floods a post with reports | 0.32 USDC per report, burned if rejected: `test_fileReport_requiresExactDeposit` |
| Second reader copies the first reader's find | `test_fileReport_firstFinderOnly`, refused on testnet with `AlreadyReported(1)` |
| Author reports their own post to farm checks | `test_fileReport_authorCannotReportOwnPost` |
| Someone else pays a check or answers a report | `test_payCheck_onlyAuthor`, `test_reject_onlyAuthor_andOnlyOpen` |
| One check used to bless two revisions | `one commitment cannot cover two identical revisions` |
| Server or relay asked to publish text nobody committed | the server re-reads the Arc receipt and refuses with 409 (`The text differs from what was committed on Arc`) |

## Engineering decisions & the traps that taught me something

- **The hash is over canonical bytes, not over “the text”.** `postBytes` normalises line endings, Unicode form and trailing spaces before hashing, and the browser and the server share the same file. Two hashes of “the same” post that differ by a CRLF would mark an honest revision silent.
- **Arc's native USDC has 18 decimals; its ERC-20 face has 6.** The contract works in native value (`2.56 ether`), so the check is one transfer with no token approval.
- **Morse revisions carry no timestamp.** Ordering comes from Arc instead: every event gets `block × 100000 + logIndex`, and “reported before this edit” compares those numbers.
- **Report entry names collided across redeploys.** The first naming was `report-<id>`; after the contract was redeployed, report 1 on the new contract read report 1 of the old one. The labels stayed correct because quotes are checked against their Arc hash, but the page showed the wrong words. Names are now scoped to the contract (`report-b7deb83f-1`) and a test pins it. The keyless verifier is what caught it.
- **Public Sui full nodes no longer answer JSON-RPC.** Reads go through gRPC (`SuiGrpcClient`) and balances through GraphQL.
- **Reads need no key.** The Morse writer is built on first write, so `scripts/verify.ts` imports the same code the server runs, with an empty environment.

## What's real vs pending — the honesty table

| Item | Status | Proof |
|---|---|---|
| Contract on Arc testnet, source verified | Real | [explorer](https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd) |
| Posts and reports stored on Walrus through Morse | Real | blob links in [the demo table](#the-demo-post-transaction-by-transaction) |
| Paid, dodged and silent revisions on a live post | Real | [`scripts/verify.ts`](scripts/verify.ts) output above |
| Deposit refund, burn on rejection, duplicate refusal | Real, on testnet | [`scripts/e2e.ts`](scripts/e2e.ts) |
| Author record and live badge | Real, served by the local API | `GET /api/authors/:address`, `GET /api/badge/:slug.svg` |
| Dashboard | Real, served by the local API at `/dashboard/` | overview, posts with labelled revisions and the report flow, write, author desk, author records with badges, verify; every write signed in the user's wallet ([`dashboard/`](dashboard)) |
| Hosted deployment | Real | https://hexus-theta.vercel.app (Vercel; API as one Node function, built by [`scripts/vercel-build.sh`](scripts/vercel-build.sh)) |
| Mainnet | Not deployed | testnet only |
| Audit | None | — |

## Run it locally

Needs [Bun](https://bun.sh) 1.4+ and, for the contract, [Foundry](https://getfoundry.sh).

```bash
git clone --recurse-submodules https://github.com/subheeksh5599/hexus && cd hexus
bun install

# read and verify a live post (no keys)
bun --env-file=.env.example scripts/verify.ts deposit-rules-mxirkhub

# tests
bun test server
cd contracts && forge test && cd ..

# your own instance
cp .env.example .env
bun scripts/gen-keys.ts                 # writes ARC_DEPLOYER_KEY and SUI_PUBLISHER_KEY into .env, prints addresses only
# fund the two printed addresses: Arc testnet USDC (faucet.circle.com), Sui testnet SUI (faucet.sui.io)
bun --env-file=.env scripts/setup-morse.ts --wal-sui 0.5   # swaps SUI for WAL, creates the publication
bun run dev:server                      # API on :8787
bun --env-file=.env scripts/e2e.ts      # full testnet run, prints every receipt
```

| Command | Does |
|---|---|
| `bun run dev:server` | API on `PORT` (8787) |
| `bun run verify <slug>` | keyless re-read of a post |
| `bun run e2e` | the full testnet story against the running API |
| `bun test server` | label, hash and diff tests |
| `forge test` (in `contracts/`) | contract tests |
| `bun scripts/gen-abi.ts` | regenerate [`shared/abi.ts`](shared/abi.ts) after `forge build` |

## Configuration

| Variable | Needed for | Notes |
|---|---|---|
| `HEXUS_ADDRESS`, `HEXUS_DEPLOY_BLOCK` | everything | the live values are in [`.env.example`](.env.example) |
| `MORSE_PUBLICATION_ID` | everything | live value in [`.env.example`](.env.example) |
| `SUI_PUBLISHER_KEY`, `MORSE_PUBLISHER_CAP_ID` | writing posts | the publisher pays Sui gas and WAL storage |
| `ARC_DEPLOYER_KEY` | deploying, funding test wallets | never used by the server |
| `WALRUS_EPOCHS` | writing | storage length; testnet epochs are about a day |
| `HEXUS_UNLISTED` | optional | comma-separated post addresses hidden from lists (test runs); their pages stay readable, `GET /api/posts?all=1` shows them |
| `HEXUS_DATA_DIR` | hosted | cache dir for Walrus bytes; `/tmp/hexus` on Vercel, `./data` by default |
| `ARC_RPC_URL`, `PORT` | optional | defaults: `https://rpc.testnet.arc.io`, `8787` |

Keys live in `.env` (gitignored). Scripts print addresses, never keys.

## Deployment

The site runs on Vercel: `bash scripts/vercel-build.sh && vercel deploy --prebuilt --prod`. The script bundles the API into one Node function (with the Walrus encoder's `.wasm` beside it) and serves the landing at `/` and the dashboard at `/dashboard/` as static files. Secrets live in the Vercel project's environment variables; set `HEXUS_DATA_DIR=/tmp/hexus` there.


```bash
cd contracts
forge create src/Hexus.sol:Hexus --rpc-url https://rpc.testnet.arc.io --private-key "$ARC_DEPLOYER_KEY" --broadcast
forge verify-contract <address> src/Hexus.sol:Hexus --verifier blockscout \
  --verifier-url https://explorer.testnet.arc.io/api/ --chain-id 5042002
```

| What | Network | Address |
|---|---|---|
| Hexus | Arc testnet (5042002) | [`0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd`](https://explorer.testnet.arc.io/address/0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd) |
| Morse publication | Sui testnet | `0x05628e6c005196c0c53b74596f5d6d66332942a92f88f7ea83a24b8b216d6aaf` |
| Sui publisher | Sui testnet | `0x37bb7ec9e5f539a4d3fcd668740342011b9aec9e3b0bd5bc60d2c17422a8e9f8` |

An earlier deployment without the deposit rule, `0x0E04c238Ffd1dbE933FFf92E39DC3F3053142e8B`, is retired; its funds were withdrawn and its posts show as not backed.

## Tests

| Suite | Runner | Tests |
|---|---|---|
| Contract: backing, checks, rejections, deposits, first finder, withdraw lock, fuzzed conservation | `forge test` | 31 |
| Labels, canonical bytes, hashes, report names, diff | `bun test server` | 19 |
| **Total** | | **50** |

The fuzz test runs 256 random sequences by default. The end-to-end testnet run in [`scripts/e2e.ts`](scripts/e2e.ts) is not counted: it spends testnet USDC and passes only if the labels come out `original → paid → dodged → silent`, the reader receives exactly 2.88 USDC, the rejected deposit lands at the burn address and the author record matches.

[`scripts/ui_e2e.py`](scripts/ui_e2e.py) runs the same story through the dashboard in a real Chromium: the author backs a post on the Write page, a reader reports a quote on the post page, the author fixes and pays from the Desk, and the post page must then show revision 1 as `paid`. Every transaction is signed by the dashboard's own wallet code, through a small EIP-1193 provider that relays to [`scripts/ui-signer.ts`](scripts/ui-signer.ts), a test signer bound to 127.0.0.1 that holds the test keys.

## Project layout

```
contracts/
  src/Hexus.sol            the contract: funds, reports, deposits, checks, commitments
  test/Hexus.t.sol         31 tests incl. fuzzed conservation
shared/
  hexus.ts                 canonical bytes, hashes, classify(), diff: used by server, scripts and browser
  abi.ts                   generated from the forge build
server/
  app.ts                   HTTP API: reads, sign-then-post writes, authors, badge
  index.ts                 local server: the API plus the landing at / and the dashboard at /dashboard/
  vercel.ts                the same API as one Vercel Node function
  post.ts                  the labelled post view, built from both chains
  arc.ts                   Arc logs, receipts, contract reads
  morse.ts                 Morse entries and revisions, Walrus reads and uploads
  classify.test.ts         19 tests
scripts/
  verify.ts                keyless re-read of any post
  e2e.ts                   full testnet run with receipts
  setup-morse.ts           SUI → WAL swap, publication + collections
  extend-storage.ts        renew Walrus storage for listed posts and reports
  ui_e2e.py · ui-signer.ts browser run with real wallet signatures
  vercel-build.sh          Vercel build output (static site + API function)
  site/                    landing: reskin.py, make_art.py, capture.py
  gen-keys.ts · gen-abi.ts
dashboard/
  src/pages/               overview, posts, write, desk, authors, verify
  src/lib/wallet.ts        EIP-6963 wallets, simulate-then-send, refusals in plain words
  src/lib/api.ts           typed API client and store
site/
  landing/                 built landing page, served at /
  art/                     generated pictures (mark, revision cards, dashboard captures)
docs/
  API.md                   every route, label and write sequence
  media/                   demo video and its poster frame
```

## Tech stack

| Layer | Tools |
|---|---|
| Contract | Solidity 0.8.28, Foundry |
| Payments | native USDC on Arc testnet |
| Storage | Morse (`@arcadiasystems/morse-sdk` 0.12.0) on Sui testnet, Walrus testnet |
| Server | Bun, Hono, viem, `@mysten/sui` gRPC |
| Dashboard | React, Vite, shadcn (base-ui), Recharts, viem with the user's browser wallet |

## Limitations

- **The author is the judge.** Hexus does not decide whether a report is right. It makes a refusal public and makes a refused-then-fixed line show as dodged; it cannot make a stubborn author pay.
- **One reader can be many wallets.** “Paid to N wallets” counts addresses, not people.
- **A quote has to be exact.** A reworded sentence that keeps the reported words is not dodged. Matching is by exact quote, on purpose, so a label is never a guess.
- **Storage expires.** Walrus blobs are paid per epoch. The listed posts and every report were renewed to Walrus epoch 638 (about 30 days on testnet) with [`scripts/extend-storage.ts`](scripts/extend-storage.ts); run it again to keep them longer. An expired revision shows as `unreadable`, never as a guess.
- **The publisher key can write to Morse directly.** That is exactly what a silent edit is, and the demo uses it to make one. Hexus cannot stop the write; it guarantees the write shows.
- **Walrus testnet can stop accepting writes.** When it does, the Arc step still goes through and the server answers in under a minute with a plain 503. The browser keeps the text and shows a “Store on Walrus now” bar until it is stored; nothing paid on Arc is lost.
- **Testnet only, not audited.**

## Next

- **Keep any post on X.** Tag the Hexus account under a post and it saves the text to Walrus through Morse, then replies with the blob link, so a later edit or deletion can be shown next to the original. Not built: it needs X API access to read mentions.

## Where the idea comes from

The $2.56 check is Donald Knuth's: one hexadecimal dollar to the first finder of each error in his books, paid since 1968, moved to the fictional Bank of San Serriffe in 2008 after check fraud, and paused on November 25, 2026 under a flood of LLM-assisted duplicate reports. Hexus keeps his amount, his first-finder rule and his 32-cent “valuable suggestion” price, which became the report deposit.

## License

[MIT](LICENSE)
