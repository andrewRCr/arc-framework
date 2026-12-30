/** the findings-report command writes one report from a session's own judgments */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { handleReviewReport } from "../../../src/handlers/review-report.js";
import { ReviewReportRequestSchema } from "../../../src/scripts/review-gate/core/review-report-command-schema.js";

type Fields = Record<string, unknown>;

const text = (id: string): Fields => ({ findingId: id, locus: `draft.md:${id}`, verificationRefs: [`src/${id}.ts:1`],
  title: `Title ${id}`, issue: `Claim ${id}.`, recommendation: `Action ${id}.`, rationale: `Check ${id}.`, openQuestions: [],
  fails: "Grounding", reportedSeverity: "major" });
const verified = (id: string, over: Fields = {}): Fields => ({ ...text(id), sourceVerification: "verified",
  verifiedSeverity: "major", disposition: "fix", trigger: "normal-use", tag: "local-correction", ...over });
const unsupported = (id: string, over: Fields = {}): Fields => ({ ...text(id), sourceVerification: "not-supported",
  disposition: "reject", ...over });
const pass = (over: Fields = {}): Fields => ({ kind: "spec", pass: 1, passLimit: 2, ...over });
const request = (over: Fields = {}): Fields => ({ schemaVersion: 1, review: pass(), findings: [verified("p1-F1")],
  recommendation: "the fix check.", ...over });
const trend = (...counts: (number | null)[][]): Fields => ({ reading: "converging", rationale: "little is left.",
  earlierLooks: counts.map((look, index) => ({ pass: index + 1, counts: look })) });

async function run(input: unknown) {
  let output = "", exitCode = 0;
  await handleReviewReport("-", { resolveRoot: () => "/test", readText: () => Promise.resolve(JSON.stringify(input)),
    write: written => { output += written; }, setExitCode: code => { exitCode = code; } });
  return { envelope: JSON.parse(output), exitCode };
}

async function report(input: unknown): Promise<string> {
  const { envelope, exitCode } = await run(input);
  expect(exitCode, JSON.stringify(envelope)).toBe(0);
  return envelope.payload.dispositionReportText;
}

describe("arc review report", () => {
  it("writes a fix-check round's whole report, and its evidence under the same labels", async () => {
    const { envelope } = await run(request({
      review: pass({ kind: "design", loop: 2, pass: 2, round: 1 }),
      findings: [verified("fc1-F1", { verifiedSeverity: "minor" }),
        verified("fc1-F2", { tag: "new-design", trigger: "seen", cause: "ownership", openQuestions: ["Which owner?"] }),
        unsupported("fc1-F3")],
      trend: trend([4, 1], [2]),
      decisions: ["**Return to shaping:** not recommended."],
    }));
    expect(envelope).toMatchObject({ schemaVersion: 1, mode: "review-report", state: "rendered", nextAction: "show-report",
      payload: { showReportWhole: expect.stringContaining("`dispositionReportText` whole") } });
    expect(envelope.payload.dispositionReportText).toBe(`**Design review — loop 2, fix check, round 1 since pass 2 (limit reached)** · 🟠 1 major · 🟡 1 minor · 1 not supported

| # | Grade | Trigger | Finding | Action |
|---|---|---|---|---|
| F2 | 🟠 major | seen | Title fc1-F2 | FIX (new design) |
| F1 | 🟡 minor | normal use | Title fc1-F1 | FIX (local correction) |
| F3 | — | — | Title fc1-F3 | REJECT |

### F2 — Title fc1-F2

🟠 major · trigger already seen · FIX (new design) · cause \`ownership\` · fails Grounding

**Finding:** Claim fc1-F2.

**Action:** Action fc1-F2.

**Detail:** Check fc1-F2.

---

### F1 — Title fc1-F1

🟡 minor · reviewer graded 🟠 major · triggered in normal use · FIX (local correction) · fails Grounding

**Finding:** Claim fc1-F1.

**Action:** Action fc1-F1.

**Detail:** Check fc1-F1.

---

### F3 — Title fc1-F3

— · Not supported · reviewer graded 🟠 major · REJECT · fails Grounding

**Finding:** Claim fc1-F3.

**Action:** Action fc1-F3.

**Detail:** Check fc1-F3.

---

**Trend:** converging — little is left.

Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:
- Design pass 1: 4 → 1
- Design pass 2: 2 → 1 (this look)

**Decisions**

**Recommended: the fix check.**

- After the fix: fix check, round 2 since pass 2, or complete pass 3, which is over the limit.
- **Return to shaping:** not recommended.
- F2: Which owner?

Approve: 2 fixes, 1 reject?`);
    expect(envelope.payload.dispositionEvidenceText).toBe(`**Evidence**
- F2 · draft.md:fc1-F2 · verified at src/fc1-F2.ts:1
- F1 · draft.md:fc1-F1 · verified at src/fc1-F1.ts:1
- F3 · draft.md:fc1-F3 · verified at src/fc1-F3.ts:1`);
  });

  it.each([
    [pass({ kind: "task-list" }), "Task-list review — pass 1"],
    [pass({ kind: "amendment", passLimit: 1 }), "Amendment review — pass 1 (limit reached)"],
    [pass({ loop: 1 }), "Spec review — pass 1"],
    [{ kind: "code", run: "author-run" }, "Standard code review — an author's run, not recorded"],
    [{ kind: "code", run: "replaced-report" }, "Standard code review — a replaced chunk or seam report"],
  ])("heads the report for %j as %s", async (review, title) => {
    expect((await report(request({ review }))).split("\n")[0]).toBe(`**${title}** · 🟠 1 major`);
  });

  it("gives a first look no trend, and a lone finding no table", async () => {
    const written = await report(request());
    expect(written).not.toMatch(/\*\*Trend|^\|/mu);
    expect(written).toContain("**Decisions**\n\n**Recommended: the fix check.**\n\n- After the fix: fix check, round 1 since pass 1, or complete pass 2.\n");
  });

  it("puts the first sentence of the recommendation in bold and its reasons after it", async () => {
    expect(await report(request({ recommendation: "Run the **fix check** over `src/**/a.ts`. The fixes touch it only.\n\n- It is cheap.", decisions: ["Or stop."] })))
      .toContain("**Decisions**\n\n**Recommended: Run the fix check over `src/**/a.ts`.** The fixes touch it only.\n\n- It is cheap.\n\n- After the fix: ");
  });

  it.each([
    ["Fix the two findings.\n\n- F1 first\n- F2 next", "**Recommended: Fix the two findings.**\n\n- F1 first\n- F2 next\n\n- After"],
    ["Run **only the fix check.** It is `a**b` and **local**.", "**Recommended: Run only the fix check.** It is `a**b` and **local**.\n\n- After"],
  ])("keeps what follows the recommended action as %j has it", async (recommendation, shown) => {
    expect(await report(request({ recommendation }))).toContain(shown);
  });

  it("leaves out a long look's write-ups and prints the ones a request names", async () => {
    const findings = (count: number) => Array.from({ length: count }, (_, index) => verified(`F${index + 1}`));
    expect((await report(request({ findings: findings(25) }))).match(/^### /gmu)).toHaveLength(25);
    const long = await report(request({ findings: findings(26) }));
    expect(long).not.toMatch(/^### /mu);
    expect(long.match(/^\| F\d+ /gmu)).toHaveLength(26);
    expect(long).toContain("This look has 26 findings, so their write-ups are left out. Ask for any of them by number, or all of them.\n\n**Decisions**");
    const { envelope, exitCode } = await run(request({ findings: findings(26), writeUps: ["F26", "F2"] }));
    expect(exitCode).toBe(0);
    expect(envelope).toMatchObject({ state: "write-ups-rendered", nextAction: "none" });
    expect(envelope.payload.writeUpText.match(/^### .*$/gmu)).toEqual(["### F2 — Title F2", "### F26 — Title F26"]);
    const refused = await run(request({ findings: findings(26), writeUps: ["F27"] }));
    expect(refused).toMatchObject({ exitCode: 1, envelope: { error: { message: expect.stringContaining("no finding or group named F27") } } });
  });

  it("counts this look's findings once per cause, and says unknown where no note holds an earlier count", async () => {
    const findings = [verified("F1", { cause: "a" }), verified("F2", { cause: "a", verifiedSeverity: "critical" }), verified("F3"),
      verified("F4", { verifiedSeverity: "minor" })];
    expect(await report(request({ review: pass({ kind: "task-list", pass: 3 }), findings, trend: trend([2, null], [0]) })))
      .toContain("- Task-list pass 1: 2 → unknown\n- Task-list pass 2: 0\n- Task-list pass 3: 2 (this look)\n");
  });

  it("says so in one line when no look found a critical or major finding", async () => {
    expect(await report(request({ review: pass({ round: 1 }), findings: [verified("F1", { verifiedSeverity: "minor" })],
      trend: trend([0]) }))).toContain("**Trend:** converging — little is left.\n\nNo critical or major findings at any look.\n");
  });

  it("presents an author's own review without a reviewer, a next look or a tag, and names what approval releases", async () => {
    const { tag: _tag, reportedSeverity: _graded, ...ungraded } = verified("F1");
    void _tag; void _graded;
    const written = await report({ schemaVersion: 1, review: { kind: "code", run: "author-self-review" },
      findings: [ungraded, verified("F2", { tag: undefined, reportedSeverity: "minor" })],
      recommendation: "Fix both.", releases: ["focused verification", "commit"] });
    expect(written).toContain("\n\n🟠 major · triggered in normal use · FIX · fails Grounding\n");
    expect(written).toContain("\n\n🟠 major · first graded 🟡 minor · triggered in normal use · FIX · fails Grounding\n");
    expect(written.endsWith("\n\n---\n\n**Decisions**\n\n**Recommended: Fix both.**\n\nApprove: 2 fixes → focused verification → commit?")).toBe(true);
  });

  it("shows the session's Markdown as written, inside its own field, row or list item", async () => {
    const issue = "Both claim `a|b`:\n\n- one\n- two\n\n> quoted\n\n| a |\n|---|\n| b |";
    const written = await report(request({ findings: [verified("F1", { issue, title: "Two owners of `a|b`" }), verified("F2")],
      decisions: ["**Split it?**\n- no"] }));
    expect(written).toContain(`**Finding:** ${issue}\n\n**Action:**`);
    expect(written).toContain("| F1 | 🟠 major | normal use | Two owners of `a\\|b` | FIX (local correction) |");
    expect(written).toContain("### F1 — Two owners of `a|b`\n");
    expect(written).toContain("\n- **Split it?**\n  - no\n");
  });

  it.each(["- one\n- two", "1. one\n2. two", "> quoted", "| a |\n|---|\n| b |"])(
    "starts %j below its label, where it still reads as a block", async block => {
      expect(await report(request({ findings: [verified("F1", { issue: block, recommendation: block, rationale: block })] })))
        .toContain(`\n\n**Finding:**\n\n${block}\n\n**Action:**\n\n${block}\n\n**Detail:**\n\n${block}\n\n---\n`);
    });

  it.each<[string, Fields]>([
    ["recommendation", { recommendation: "- the fix check" }],
    ["rationale", { review: pass({ round: 1 }), trend: { ...trend([1]), rationale: "| a |\n|---|\n| b |" } }],
    ["openQuestions", { findings: [verified("F1", { openQuestions: ["1. Which owner?"] })] }],
  ])("refuses a block at the start of %s, which follows other words on its line", async (field, over) => {
    const { envelope, exitCode } = await run(request(over));
    expect(exitCode).toBe(1);
    expect(envelope.error.message).toContain(`"${field}"`);
    expect(envelope.error.message).toContain("start with a sentence");
  });

  it("offers criteria verification its next complete pass and no fix check", async () => {
    const findings = [verified("F1", { tag: undefined })];
    expect(await report(request({ review: pass({ kind: "criteria" }), findings, recommendation: "pass 2." })))
      .toContain("**Recommended: pass 2.**\n\n- After the fix: complete pass 2.\n");
    expect(await report(request({ review: pass({ kind: "criteria", pass: 2 }), findings, trend: trend([1]), recommendation: "stop." })))
      .toContain("**Recommended: stop.**\n\n- After the fix: complete pass 3, which is over the limit.\n");
  });

  it.each(["## Heading", "above\n---\nbelow", "- - -", "Title\n==="])("refuses %j, which would read as the report's structure",
    async issue => {
      const { envelope, exitCode } = await run(request({ findings: [verified("F1", { issue })] }));
      expect(exitCode).toBe(1);
      expect(envelope.error).toMatchObject({ code: "invalid-input", message: expect.stringContaining("leave out headings and divider lines") });
    });

  it.each(["```sh\nx\n```", "See:\n\n~~~\nx", "- Example\n  ```sh\n  x\n````", "> 1. ```\n>    x", "<!-- note", "See:\n\n<PRE>\nx"])(
    "refuses %j, which can hide the findings after it", async issue => {
      const { envelope, exitCode } = await run(request({ findings: [verified("F1", { issue })] }));
      expect(exitCode).toBe(1);
      expect(envelope.error).toMatchObject({ code: "invalid-input", message: expect.stringContaining("leave out fenced code blocks, and lines that start an HTML comment") });
    });

  it.each(["pass", "round", "loop", "passLimit"])("refuses a mistyped %s in one short correction", async field => {
    const { envelope, exitCode } = await run(request({ review: pass({ [field]: Number.MAX_SAFE_INTEGER }) }));
    expect(exitCode).toBe(1);
    expect(envelope.error.code).toBe("invalid-input");
    expect(envelope.error.message.match(/"message":/gu)).toHaveLength(1);
    expect(envelope.error.message).toContain(`"${field}"`);
    expect(envelope.error.message).toContain("from 1 to 99");
  });

  it("shows a code review's nit, and a `none` anchor with its reason", async () => {
    const written = await report(request({ review: { kind: "code", run: "author-run" },
      findings: [verified("F1", { tag: undefined, reportedSeverity: "minor", reportedNit: true, verifiedSeverity: "minor", verifiedNit: true,
        fails: "none: wording only" })] }));
    expect(written).toContain("🟡 minor nit · triggered in normal use · FIX · none: wording only\n");
  });

  it("says what to do instead of a report, and nothing else, when a later look found nothing", async () => {
    const { envelope, exitCode } = await run(request({ review: pass({ kind: "criteria", pass: 2 }), findings: [], recommendation: undefined }));
    expect(exitCode).toBe(1);
    expect(envelope.error.message.match(/"message":/gu)).toHaveLength(1);
    expect(envelope.error.message).toContain("a look that found nothing needs no report: instead, tell the approver");
    expect(envelope.error.message).toContain("If there is a report to make, correct the named fields");
  });

  it.each<[string, Fields, string]>([
    ["a verified finding has no trigger", { findings: [verified("F1", { trigger: undefined })] }, "\"trigger\""],
    ["a planning fix has no tag", { findings: [verified("F1", { tag: undefined })] }, "`local-correction` or `new-design`"],
    ["a tag is on something other than a fix", { findings: [verified("F1", { disposition: "defer" })] }, "only a fix takes a tag"],
    ["two findings share an ID", { findings: [verified("F1"), verified("F1")] }, "'F1' is already used"],
    ["a nit is not minor", { review: { kind: "code", run: "author-run" }, findings: [verified("F1", { verifiedNit: true })] },
      "only a minor finding can be a nit"],
    ["a planning finding is a nit", { findings: [verified("F1", { verifiedSeverity: "minor", verifiedNit: true })] }, "only a code review grades a nit"],
    ["a criteria reviewer's grade is a nit", { review: pass({ kind: "criteria" }), findings: [verified("F1", { tag: undefined,
      reportedSeverity: "minor", reportedNit: true })] }, "only a code review grades a nit"],
    ["a `none` anchor has no reason", { findings: [verified("F1", { fails: "none: " })] }, "`none` requires its reason"],
    ["a `none` anchor has only a dash", { findings: [verified("F1", { fails: "None —" })] }, "`none` requires its reason"],
    ["a later look has no trend", { review: pass({ pass: 2 }) }, "pass 1 with a count for it and each fix check after it"],
    ["the trend misses an earlier round", { review: pass({ round: 2 }), trend: trend([3]) }, "pass 1 with 2 counts"],
    ["a first look has a trend", { trend: trend([3]) }, "a first look and a standalone code report have no trend"],
    ["criteria verification names a fix-check round", { review: pass({ kind: "criteria", round: 1 }), trend: trend([1]) },
      "criteria verification has no fix check"],
    ["an earlier criteria pass has more than one count", { review: pass({ kind: "criteria", pass: 2 }), trend: trend([2, 1]) },
      "pass 1 with 1 count"],
    ["a fix has no recommendation", { recommendation: undefined }, "say which you recommend and why"],
    ["a code report has no recommendation", { review: { kind: "code", run: "author-run" }, recommendation: undefined,
      findings: [verified("F1", { tag: undefined })] }, "say which you recommend and why"],
  ])("refuses when %s, naming the correction and the retry", async (_case, over, message) => {
    const { envelope, exitCode } = await run(request(over));
    expect(exitCode).toBe(1);
    expect(envelope).toMatchObject({ mode: "review-report", error: { code: "invalid-input" } });
    expect(JSON.stringify(envelope.error.message)).toContain(JSON.stringify(message).slice(1, -1));
    expect(envelope.error.message).toContain("run arc review report again");
  });

  it("has the request the shipped method describes", () => {
    const method = readFileSync(new URL("../../../arc/system/methods/disposition-report.md", import.meta.url), "utf8");
    const described = /```yaml\n([\s\S]*?)\n```/u.exec(method)?.[1] ?? "";
    expect([...described.matchAll(/^(\w+):/gmu)].map(match => match[1])).toEqual(Object.keys(ReviewReportRequestSchema.shape));
    const [loop, code] = ReviewReportRequestSchema.shape.review.options;
    const [supported] = ReviewReportRequestSchema.shape.findings.element.options;
    for (const name of [...Object.keys(loop.shape), ...loop.shape.kind.options, ...code.shape.run.options, ...Object.keys(supported.shape)]) {
      expect(described, name).toMatch(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "u"));
    }
  });
});
