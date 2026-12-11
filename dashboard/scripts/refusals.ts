// Run with: cd dashboard && npm run check:refusals
// Simulates real refusals against the live contract (no keys, eth_call only) and prints
// the plain-words sentence the dashboard shows for each.
import { parseEther, type Hex } from "viem"
import { hexusAbi } from "@shared/abi"
import { quoteHash } from "@shared/hexus"
import { explainError, publicClient, revertOf } from "../src/lib/wallet"

const HEXUS = "0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd" as Hex
const AUTHOR = "0x2Dc1Cc688CB2d875e63Dbf0ac3a97f5959e98105" as Hex
const READER = "0x0486524A49a7c411b89Ec4b50706C76FcBFec203" as Hex

const cases: { name: string; fn: any; args: unknown[]; value?: bigint; account: Hex; expect: string }[] = [
  { name: "second finder", fn: "fileReport", args: [1n, quoteHash("3 months of rent")], value: parseEther("0.32"), account: READER, expect: "AlreadyReported" },
  { name: "wrong deposit", fn: "fileReport", args: [1n, quoteHash("worn carpet")], value: parseEther("0.1"), account: READER, expect: "WrongDeposit" },
  { name: "author reports own post", fn: "fileReport", args: [1n, quoteHash("worn carpet")], value: parseEther("0.32"), account: AUTHOR, expect: "OwnReport" },
  { name: "reader withdraws", fn: "withdraw", args: [1n, parseEther("1")], account: READER, expect: "NotAuthor" },
  { name: "pay an answered report", fn: "payCheck", args: [1n, quoteHash("x")], account: AUTHOR, expect: "ReportNotOpen" },
]

let failed = 0
for (const c of cases) {
  try {
    await publicClient.simulateContract({ address: HEXUS, abi: hexusAbi, functionName: c.fn, args: c.args as any, account: c.account, value: c.value } as any)
    console.log(`FAIL ${c.name}: simulation passed`)
    failed++
  } catch (e) {
    const rev = revertOf(e)
    const ok = rev?.name === c.expect
    if (!ok) failed++
    console.log(`${ok ? "ok  " : "FAIL"} ${c.name}: ${rev?.name}(${(rev?.args ?? []).join(",")}) -> ${explainError(e)}`)
  }
}
process.exit(failed ? 1 : 0)
