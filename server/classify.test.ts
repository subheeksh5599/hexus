import { describe as group, expect, test } from "bun:test";
import { classify, contentHash, diffLines, hexCheck, morseRef, postBytes, quoteHash, reportEntryName, type ArcEvent, type RevisionInput } from "../shared/hexus";

const tx = "0x01" as const;
const author = "0x00000000000000000000000000000000000000aa" as const;
const reader = "0x00000000000000000000000000000000000000bb" as const;

function rev(index: number, title: string, body: string): RevisionInput {
  const bytes = postBytes({ title, body });
  return { index, hash: contentHash(bytes), text: `${title}\n\n${body}`, suiAuthor: "0xsui", blobObjectId: `0xblob${index}` };
}

const v0 = rev(0, "Rent", "The deposit is 3 months of rent.\nPay by the 5th.");
const v1 = rev(1, "Rent", "The deposit is 2 months of rent.\nPay by the 5th.");
const v2 = rev(2, "Rent", "The deposit is 2 months of rent.\nPay by the 1st.");

const backed: ArcEvent = { kind: "backed", order: 1, tx, postId: 0, author, contentHash: v0.hash!, amount: 10n };
const report0: ArcEvent = { kind: "report", order: 2, tx, postId: 0, reportId: 0, reporter: reader, quoteHash: quoteHash("3 months") };
const reports = [{ reportId: 0, quote: "3 months" }];

group("bytes and hashes", () => {
  test("canonical bytes ignore CRLF and trailing spaces", () => {
    const a = postBytes({ title: " T ", body: "a  \r\nb\r\n" });
    const b = postBytes({ title: "T", body: "a\nb" });
    expect(contentHash(a)).toBe(contentHash(b));
  });
  test("different text, different hash", () => {
    expect(contentHash(postBytes({ title: "T", body: "a" }))).not.toBe(contentHash(postBytes({ title: "T", body: "b" })));
  });
  test("morseRef is case-insensitive on publication id and sensitive on name", () => {
    expect(morseRef("0xABC", "posts", "x")).toBe(morseRef("0xabc", "posts", "x"));
    expect(morseRef("0xabc", "posts", "x")).not.toBe(morseRef("0xabc", "posts", "y"));
  });
  test("report entry names are scoped to the contract", () => {
    expect(reportEntryName("0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd", 1)).toBe("report-b7deb83f-1");
    expect(reportEntryName("0x0E04c238Ffd1dbE933FFf92E39DC3F3053142e8B", 1)).not.toBe(reportEntryName("0xB7dEB83fEF4E09D27B346D3EfC3058A1815b51bd", 1));
  });
  test("check numbers print as hex", () => {
    expect(hexCheck(1)).toBe("0x01");
    expect(hexCheck(255)).toBe("0xFF");
    expect(hexCheck(256)).toBe("0x100");
  });
});

group("classify", () => {
  test("revision 0 matching the backing is the original", () => {
    const { rows } = classify([v0], [backed], []);
    expect(rows[0].result.label).toBe("original");
  });

  test("revision 0 not matching the backing is silent", () => {
    const { rows } = classify([v1], [{ ...backed, contentHash: v0.hash! }], []);
    expect(rows[0].result.label).toBe("silent");
  });

  test("a paid check commitment labels the fix as paid", () => {
    const check: ArcEvent = { kind: "check", order: 3, tx, postId: 0, reportId: 0, reporter: reader, checkNumber: 1, contentHash: v1.hash!, amount: 2n };
    const { rows, pending } = classify([v0, v1], [backed, report0, check], reports);
    expect(rows.map((r) => r.result.label)).toEqual(["original", "paid"]);
    expect(pending).toHaveLength(0);
  });

  test("an edit with no Arc record is silent and names the report it removed", () => {
    const { rows } = classify([v0, v1], [backed, report0], reports);
    expect(rows[1].result).toEqual({ label: "silent", reportIds: [0] });
  });

  test("a recorded own edit that removes a reported, unpaid quote is dodged", () => {
    const edit: ArcEvent = { kind: "edit", order: 3, tx, postId: 0, contentHash: v1.hash!, note: "tidy" };
    const { rows } = classify([v0, v1], [backed, report0, edit], reports);
    expect(rows[1].result.label).toBe("dodged");
  });

  test("rejecting a report and then removing the quoted text is still dodged", () => {
    const rejected: ArcEvent = { kind: "rejected", order: 3, tx, postId: 0, reportId: 0, reason: "not an error" };
    const edit: ArcEvent = { kind: "edit", order: 4, tx, postId: 0, contentHash: v1.hash!, note: "tidy" };
    const { rows } = classify([v0, v1], [backed, report0, rejected, edit], reports);
    expect(rows[1].result).toEqual({ label: "dodged", arc: edit as any, reportIds: [0] });
  });

  test("rejecting a report and keeping the text is not flagged", () => {
    const rejected: ArcEvent = { kind: "rejected", order: 3, tx, postId: 0, reportId: 0, reason: "not an error" };
    const edit: ArcEvent = { kind: "edit", order: 4, tx, postId: 0, contentHash: v2.hash!, note: "date" };
    const v2keep = rev(1, "Rent", "The deposit is 3 months of rent.\nPay by the 1st.");
    const e2: ArcEvent = { ...edit, contentHash: v2keep.hash! } as ArcEvent;
    const { rows } = classify([v0, v2keep], [backed, report0, rejected, e2], reports);
    expect(rows[1].result.label).toBe("own-fix");
  });

  test("an own edit recorded BEFORE the report is an honest own fix", () => {
    const edit: ArcEvent = { kind: "edit", order: 2, tx, postId: 0, contentHash: v1.hash!, note: "fix" };
    const late: ArcEvent = { ...(report0 as any), order: 3 };
    const { rows } = classify([v0, v1], [backed, edit, late], reports);
    expect(rows[1].result.label).toBe("own-fix");
  });

  test("an own edit not touching reported text is an own fix", () => {
    const check: ArcEvent = { kind: "check", order: 3, tx, postId: 0, reportId: 0, reporter: reader, checkNumber: 1, contentHash: v1.hash!, amount: 2n };
    const edit: ArcEvent = { kind: "edit", order: 4, tx, postId: 0, contentHash: v2.hash!, note: "date" };
    const { rows } = classify([v0, v1, v2], [backed, report0, check, edit], reports);
    expect(rows.map((r) => r.result.label)).toEqual(["original", "paid", "own-fix"]);
  });

  test("one commitment cannot cover two identical revisions", () => {
    const check: ArcEvent = { kind: "check", order: 3, tx, postId: 0, reportId: 0, reporter: reader, checkNumber: 1, contentHash: v1.hash!, amount: 2n };
    const again = { ...v1, index: 2 };
    const { rows } = classify([v0, v1, again], [backed, report0, check], reports);
    expect(rows.map((r) => r.result.label)).toEqual(["original", "paid", "silent"]);
  });

  test("a paid check whose revision never reached Walrus is pending", () => {
    const check: ArcEvent = { kind: "check", order: 3, tx, postId: 0, reportId: 0, reporter: reader, checkNumber: 1, contentHash: v1.hash!, amount: 2n };
    const { rows, pending } = classify([v0], [backed, report0, check], reports);
    expect(rows).toHaveLength(1);
    expect(pending).toHaveLength(1);
  });

  test("unreadable bytes are labelled, not guessed", () => {
    const { rows } = classify([{ ...v0, hash: null, text: null }], [backed], []);
    expect(rows[0].result.label).toBe("unreadable");
  });

  test("revisions are ordered by index regardless of input order", () => {
    const check: ArcEvent = { kind: "check", order: 3, tx, postId: 0, reportId: 0, reporter: reader, checkNumber: 1, contentHash: v1.hash!, amount: 2n };
    const { rows } = classify([v1, v0], [backed, report0, check], reports);
    expect(rows.map((r) => r.rev.index)).toEqual([0, 1]);
  });
});

group("diffLines", () => {
  test("marks the changed line", () => {
    const d = diffLines("a\nb\nc", "a\nB\nc");
    expect(d).toEqual([
      { op: "same", text: "a" },
      { op: "del", text: "b" },
      { op: "add", text: "B" },
      { op: "same", text: "c" },
    ]);
  });
});
