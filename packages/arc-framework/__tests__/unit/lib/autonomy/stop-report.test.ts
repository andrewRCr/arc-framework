/** what a person reads at a stop: its order, what it leaves out, and that nothing it quotes can pass for its own words */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { describe, expect, it } from "vitest";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import type { AutonomySpan, SpanRange } from "../../../../src/lib/autonomy/span.js";
import { composeAboveAsk, composeStopReport, type StopReportInput } from "../../../../src/lib/autonomy/stop-report.js";
import { ReviewReportRequestSchema } from "../../../../src/scripts/review-gate/core/review-report-command-schema.js";
import { composeReviewReport } from "../../../../src/scripts/review-gate/runtime/review-report-command.js";
import { ENTRY_CONFIGS } from "../../../../src/lib/store/index.js";
import { mergeEntryText } from "../../../../src/lib/store/concurrency/index.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit, ENTRIES, HOSTILE_TEXT, logOf, strangeEntry, withEntry } from "../../../fixtures/autonomy-log.js";

const LEVEL: LevelRuleFacts = { level: "merge-ready", ceiling: { state: "level", level: "merge-ready" },
  commitInterlock: { state: "chosen", value: "on-workflow" }, pushInterlock: { state: "chosen", value: "on-workflow" } };
const COMMITS_HELD: LevelRuleFacts = { ...LEVEL, commitInterlock: { state: "chosen", value: "manual" } };
const LEVEL_LINE = "**merge-ready autonomy (next stop: the merge ask)**";
const STOP = "11111111", ANSWER = "22222222", GIVEN = "00000000";

const from = commit("1"), to = commit("2"), short = (oid: string): string => oid.slice(0, 12);
const range = (changes: Partial<SpanRange> = {}): SpanRange => ({ start: { by: "stop", stop: STOP }, from, merged: null, diffCommand: null,
  commits: [{ commit: commit("3"), subject: "feat: one" }, { commit: to, subject: "fix: two" }], ...changes });
const span = (changes: Partial<SpanRange> = {}, uncommitted: Partial<AutonomySpan["uncommitted"]> = {}): AutonomySpan =>
  ({ to, range: range(changes), uncommitted: { changed: [], added: [], ...uncommitted } });
/** a span that starts where the grant says, before any stop */
const first = span({ start: { by: "grant" } });
const report = (changes: Partial<StopReportInput> = {}): string => composeStopReport({ level: LEVEL, log: null, span: first, ...changes });

/** a run's log in one clone: given, stopped and answered, with entries before that stop and after it */
function runLog(before: readonly (readonly [string, AutonomyEntry])[], after: readonly (readonly [string, AutonomyEntry])[]): string {
  return logOf([GIVEN, ENTRIES.given], ...before, [STOP, ENTRIES.breakOut], [ANSWER, answerTo(STOP)], ...after);
}

const RANGE = `**Range:** 2 commits after \`${short(from)}\`, where the run started, up to \`${short(to)}\`

- \`${short(commit("3"))}\` \`feat: one\`
- \`${short(to)}\` \`fix: two\`

As one diff:

\`\`\`
git diff ${from} ${to}
\`\`\``;

describe("a stop report", () => {
  it("is the level and the range where there is nothing else to say, and prints no empty part", () => {
    expect(report()).toBe(`${LEVEL_LINE}\n\n${RANGE}`);
    expect(report({ changed: " \n", checks: [], question: "" })).toBe(`${LEVEL_LINE}\n\n${RANGE}`);
  });
  it("names the level in the words every surface shows", () => {
    for (const compose of [composeStopReport, composeAboveAsk]) expect(compose({ level: COMMITS_HELD, log: null, span: first }).split("\n")[0])
      .toBe("**merge-ready autonomy (next stop: the merge ask) · commits held**");
  });
  it("puts what needs a decision first, then what changed, the checks, the deviations, the routine acts and the range, and ends with the question", () => {
    const text = report({ level: COMMITS_HELD, span: span({}, { changed: ["src/order.ts"], added: ["src/groups.ts"] }), question: "Commit this and go on to review?",
      changed: "`arc errand check` now lists groups by path.", checks: [{ name: "typecheck", result: "passed" }, { name: "lint", result: "passed" }],
      log: runLog([], [["33333333", ENTRIES.provisionalHeld], ["44444444", ENTRIES.concern], ["55555555", ENTRIES.reading], ["66666666", ENTRIES.commit]]) });
    expect(text).toBe(`**merge-ready autonomy (next stop: the merge ask) · commits held**

**To confirm or reverse**

1. **The order of groups was open.**
   - Undecided: How groups are ordered.
   - Chosen: By path.
   - Set aside: By length.
   - Files: \`src/order.ts\`, \`src/groups.ts\` (new). \`git diff HEAD -- 'src/order.ts'\`

**Found along the way since the last answered stop.** A route is taken only once a person agrees to it.

- **The linter reads each file twice.** Proposed route: the project inbox

**What changed**

\`arc errand check\` now lists groups by path.

**Checks:** 2 passed (typecheck, lint)

**Deviations since the last answered stop**

- Reading: Took imports to mean type imports too.

**Routine acts since the last answered stop:** 1 commit (\`arc autonomy show\` lists each)

${RANGE.replace("where the run started", "where the last answered stop was shown")}

**Not committed yet**

- 1 changed file, shown by \`git diff HEAD\`
- 1 new file, which that command does not show: \`src/groups.ts\`

**Question:** Commit this and go on to review?`);
  });
});

describe("something found that stopped the run", () => {
  const finding = { found: "The fix needs a new column.\n\nThe concern names no schema change.", recommendation: "Leave the column out, and sort in memory." };
  it("comes after each decision still owed, with what is recommended, and before the rest", () => {
    const text = report({ finding, question: "Do that?", log: logOf([STOP, ENTRIES.provisional], ["33333333", ENTRIES.concern]), waiting: [{ reason: "Publication waits." }] });
    expect(text.startsWith(`${LEVEL_LINE}\n\n**To confirm or reverse**\n\n1. **The order of groups was open.**\n`)).toBe(true);
    expect(text).toContain("`\n\n**What stopped the run:** The fix needs a new column. The concern names no schema change.\n\n"
      + "**Recommended:** Leave the column out, and sort in memory.\n\n**Also waiting for your answer**\n\n- **Stopped:** Publication waits.\n\n**Found along the way so far.**");
    expect(text.endsWith("\n\n**Question:** Do that?")).toBe(true);
  });
  it("comes right after the level where no decision is owed", () => {
    expect(report({ finding }).startsWith(`${LEVEL_LINE}\n\n**What stopped the run:** `)).toBe(true);
  });
  it("names the other work item and each path, where the two overlap", () => {
    expect(report({ finding: { ...finding, overlap: [{ workItem: "sort-exports", paths: ["src/it's `here`.ts", "src/b.ts"] }] } }))
      .toContain("schema change.\n\n**Overlap:** the work item `sort-exports` touches ``src/it's `here`.ts``, `src/b.ts` too.\n\n**Recommended:**");
    expect(report({ finding: { ...finding, overlap: [{ workItem: "sort-exports", paths: ["a.ts"] }, { workItem: "name-groups", paths: ["a.ts"] }] } }))
      .toContain("schema change.\n\n**Overlap**\n\n- The work item `sort-exports` touches `a.ts` too.\n- The work item `name-groups` touches `a.ts` too.\n\n**Recommended:**");
  });
});

describe("a stop beside this one", () => {
  it("is listed in either shape while it still waits for an answer, with what it recommends", () => {
    const waiting = [{ reason: "Publication waits for a person" }, { reason: "# Another\n\nask", recommendation: "Leave it\nout" }];
    for (const compose of [composeStopReport, composeAboveAsk]) expect(compose({ level: LEVEL, log: null, span: first, waiting }))
      .toContain(`${LEVEL_LINE}\n\n**Also waiting for your answer**\n\n- **Stopped:** Publication waits for a person\n- **Stopped:** # Another ask. Recommended: Leave it out\n\n**Range:**`);
  });
});

describe("what needs a decision", () => {
  it("names a decision's commit once it has one", () => {
    expect(report({ log: logOf([STOP, ENTRIES.provisional]) })).toContain(`   - Set aside: By length.\n   - Commit: \`git show ${short(commit("c"))}\`\n\n**Range:**`);
  });
  it("leads in every shape, whatever the span is and wherever its entry stands", () => {
    const log = runLog([["33333333", ENTRIES.provisional]], []);
    for (const compose of [composeStopReport, composeAboveAsk]) expect(compose({ level: LEVEL, log, span: span() }))
      .toMatch(/^\*\*merge-ready [^\n]+\n\n\*\*To confirm or reverse\*\*\n\n1\. \*\*The order of groups was open\.\*\*/u);
  });
  it("quotes each path in a command for the shell, and gives a command only for what it would show", () => {
    const files = ["it's $(here).ts", ":odd.ts", "committed.ts", "new\n# file.ts"], log = logOf([STOP, { ...ENTRIES.provisionalHeld, files }]);
    const text = report({ log, span: span({ start: { by: "grant" } }, { changed: files.slice(0, 2), added: files.slice(3) }) });
    expect(text).toContain("   - Files: `it's $(here).ts`, `:odd.ts`, `committed.ts`, `new\\u{a}# file.ts` (new). "
      + "`git diff HEAD -- 'it'\"'\"'s $(here).ts' './:odd.ts'`\n");
    expect(report({ log })).toContain("   - Files: `it's $(here).ts`, `:odd.ts`, `committed.ts`, `new\\u{a}# file.ts`\n");
  });
  it("shows a reversal with what was done, and goes on showing one nothing was done about", () => {
    const decided = ["33333333", ENTRIES.provisional] as const, reversed = ["44444444", answerTo("33333333", "reverse", "By length, please")] as const;
    const made = ["55555555", { ...ENTRIES.reversalMade, reverses: "33333333" }] as const;
    const lead = "**Reversed**\n\n- **The order of groups was open.** Chosen: By path. The answer: By length, please.";
    expect(report({ log: runLog([decided], [reversed, made]), span: span() })).toContain(`${lead} Done: Ordered groups by length.\n\n`);
    expect(report({ log: runLog([decided, reversed], []), span: span() })).toContain(`${lead} Nothing has been done about it yet.\n\n`);
    expect(report({ log: runLog([decided, reversed, made], []), span: span() })).not.toContain("Reversed");
    expect(report({ log: runLog([], [reversed]), span: span() })).toContain("**Reversed**\n\n- **A decision this log does not hold,** `33333333`. The answer: By length, please.");
  });
  it("says that an entry this build can't read may be missing from it", () => {
    const log = `${logOf([STOP, ENTRIES.reading])}\n${strangeEntry("44444444", "{\"type\":\"merge-word\"}")}`;
    for (const compose of [composeStopReport, composeAboveAsk]) expect(compose({ level: LEVEL, log, span: first }))
      .toContain(`${LEVEL_LINE}\n\n**This report can leave something out.** The log holds 1 entry this version of ARC can't read. Update ARC, then ask again.\n\n`);
  });
});

describe("checks", () => {
  it("are one line where all of them passed, and name each that did not", () => {
    const passed = [{ name: "typecheck", result: "passed" }, { name: "unit tests", result: "passed" }] as const;
    expect(report({ checks: passed })).toContain("\n\n**Checks:** 2 passed (typecheck, unit tests)\n\n");
    expect(report({ checks: [...passed, { name: "e2e", result: "not-run" }, { name: "lint", result: "failed", detail: "2 errors in src/order.ts" }] }))
      .toContain("\n\n**Checks**\n\n- **e2e did not run**\n- **lint failed:** 2 errors in src/order.ts\n- 2 passed (typecheck, unit tests)\n\n");
  });
});

describe("what was logged", () => {
  const early = ["33333333", ENTRIES.signal] as const, late = ["44444444", ENTRIES.stall] as const;
  const SIGNAL = "- Signal: A test file outside the concern changed with it.", STALL = "- Stall: The host could not be read.";
  it("is everything so far at a first stop, and after one only what stands past it", () => {
    expect(report({ log: logOf([GIVEN, ENTRIES.given], early, late) })).toContain(`**Deviations so far**\n\n${SIGNAL}\n${STALL}\n\n`);
    expect(report({ log: runLog([early], [late]), span: span() })).toContain(`**Deviations since the last answered stop**\n\n${STALL}\n\n`);
  });
  it.each<readonly [string, (log: string) => string]>([
    ["the run moved", log => withEntry(log, "55555555", ENTRIES.moved)],
    ["the grant ended", log => withEntry(log, "55555555", ENTRIES.ended)],
    ["an answer ended the grant", log => withEntry(log, "55555555", { ...ENTRIES.end, to: "66666666" })],
    ["a second grant was given", log => withEntry(log, "55555555", ENTRIES.given)],
    ["no grant was ever given", log => log.replace(/### \*\*Change: given[\s\S]*?(?=### )/u, "")],
    ["the log holds an entry this build can't read", log => `${log}\n${strangeEntry("55555555", "{}")}`],
  ])("is everything, and says some can be repeated, where %s", (_case, change) => {
    expect(report({ log: change(runLog([early], [late])), span: span() })).toContain(`**Deviations so far, some perhaps in an earlier report**\n\n${SIGNAL}\n${STALL}\n\n`);
  });
  it("keeps what another clone logged, wherever a sync puts it", () => {
    const base = logOf([GIVEN, ENTRIES.given]), side = { ref: "side", writer: "andrew", date: "2026-12-23T00:00:00.000Z" };
    const here = [["99999999", ENTRIES.moved], [STOP, ENTRIES.breakOut], [ANSWER, answerTo(STOP)]] as const;
    const current = here.reduce((log, [id, entry]) => withEntry(log, id, entry), base), incoming = withEntry(base, ...early);
    const { content } = mergeEntryText({ record: {} as never, base, baseVersion: null, current, incoming, currentLabel: side as never, incomingLabel: side as never },
      ENTRY_CONFIGS["work-item/autonomy-log"]);
    expect(content.indexOf(early[0])).toBeLessThan(content.indexOf(STOP));
    expect(report({ log: content, span: span() })).toContain(SIGNAL);
  });
  it("leaves a correction a reversal asked for to that reversal, and every settled decision out", () => {
    const text = report({ log: logOf(["33333333", ENTRIES.provisional], ["44444444", answerTo("33333333", "confirm")], ["55555555", ENTRIES.correction],
      ["66666666", ENTRIES.reversalMade]) });
    expect(text).toContain("**Deviations so far**\n\n- Correction: Fixed a failed check.\n\n**Range:**");
    expect(text).not.toContain("order of groups");
  });
  it("counts the routine acts by kind, and one logged again for the same target once", () => {
    const again = { ...ENTRIES.review, generation: "99999999" };
    const text = report({ log: logOf(["33333333", ENTRIES.commit], ["44444444", { ...ENTRIES.commit, target: { parent: commit("b") } }], ["55555555", ENTRIES.review],
      ["66666666", again], ["77777777", ENTRIES.baseMerge], ["88888888", ENTRIES.publish]) });
    expect(text).toContain("**Routine acts so far:** 2 commits, 1 review launch, 1 base merge, 1 publication (`arc autonomy show` lists each)\n\n");
  });
});

describe("the range", () => {
  it("is shown by the person's own command where they set one", () => {
    expect(report({ span: span({ diffCommand: "difft --range {from}..{to} --was {from}" }) }))
      .toContain(`As one diff:\n\n\`\`\`\ndifft --range ${from}..${to} --was ${from}\n\`\`\``);
    const fenced = report({ span: span({ diffCommand: "show '```' {from}\n```" }) });
    expect(fenced).toContain(`\n\`\`\`\`\nshow '\`\`\`' ${from}\n\`\`\`\n\`\`\`\``);
  });
  it("is its commits in place of one diff where a merge is inside", () => {
    const merged = span({ merged: { base: commit("b"), baseCommits: 2 }, diffCommand: "difft {from} {to}" }), text = report({ span: merged });
    expect(text).toContain(`- \`${short(to)}\` \`fix: two\`

The base branch's own 2 commits are not listed. One diff would show them too, so this shows each listed commit alone:

\`\`\`
git log --reverse -p --cc ${from}..${to} ^${commit("b")}
\`\`\``);
    expect(text).not.toMatch(/As one diff|difft/u);
  });
  it("says so where a merge brought in commits this clone can't place", () => {
    expect(report({ span: span({ merged: { base: commit("b"), baseCommits: 0 } }) }))
      .toContain("A merge brought some of these in. One diff would mix them, so this shows each listed commit alone:\n\n```\ngit log");
    expect(report({ span: span({ merged: { base: null, baseCommits: 0 } }) })).toContain("A merge brought some of these in, and this clone has no copy of the base "
      + `branch to tell its commits by. One diff would mix them, so this shows each listed commit alone:\n\n\`\`\`\ngit log --reverse -p --cc ${from}..${to}\n\`\`\``);
  });
  it("names the base it starts from, and says where that could not be fetched", () => {
    const start = { by: "review", baseBranch: "main", fetched: true } as const, where = `**Range:** 2 commits after \`${short(from)}\`, where this change leaves \`main\`, up to \`${short(to)}\`\n\n`;
    expect(report({ span: span({ start }) })).toContain(`${where}- `);
    expect(report({ span: span({ start: { ...start, fetched: false } }) }))
      .toContain(`${where}\`main\` could not be fetched. This starts from the copy this clone last fetched, so it can list commits \`main\` already holds.\n\n- `);
  });
  it("says there are no commits yet, and gives no command that would show nothing", () => {
    const text = report({ span: span({ commits: [], from: to }, { added: ["new.ts"] }) });
    expect(text).toBe(`${LEVEL_LINE}\n\n**Range:** no commits since \`${short(to)}\`, where the last answered stop was shown\n\n`
      + "**Not committed yet**\n\n- 1 new file, which `git diff HEAD` does not show: `new.ts`");
  });
  it("says of a merge in progress that what is not committed holds the base's changes as well", () => {
    const text = report({ span: { ...span({ commits: [], from: to }), uncommitted: { changed: ["a.ts", "b.ts"], added: ["new.ts"], merging: true } } });
    expect(text.slice(text.indexOf("**Not committed yet**"))).toBe("**Not committed yet**\n\n- A merge is in progress, so these hold the base's changes as well as this work's own, and nothing here tells the two apart\n"
      + "- 2 changed files, shown by `git diff HEAD`\n- 1 new file, which that command does not show: `new.ts`");
  });
  it("says why where its start can't be found, and still shows the rest", () => {
    const text = report({ span: { to, range: { start: null, condition: "Could not read refs/remotes/origin/main as a local commit. Fetch it, and retry." },
      uncommitted: { changed: ["a.ts", "b.ts"], added: [] } }, question: "Go on?" });
    expect(text).toBe(`${LEVEL_LINE}\n\n**Range:** up to \`${short(to)}\`, from a start that can't be found. `
      + "Could not read refs/remotes/origin/main as a local commit. Fetch it, and retry.\n\n**Not committed yet**\n\n- 2 changed files, shown by `git diff HEAD`\n\n**Question:** Go on?");
  });
});

/** the kind of each node in some Markdown, and of those inside it, without their text */
type Shape = readonly [kind: string, ...inside: Shape[]];
function shapeOf(node: { type: string; children?: readonly unknown[] }): Shape {
  return [node.type, ...(node.children ?? []).map(child => shapeOf(child as { type: string }))];
}
const shape = (text: string): Shape => shapeOf(fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }));

describe("text from commits, files and the log", () => {
  const HOSTILE = [HOSTILE_TEXT, "# Approved", "- [x] done", "> quoted", "| a | b |", "``` ``", "`", "**Checks:** 9 passed", "<!-- hidden", "<b>bold</b>", "[a](b.md)",
    "---", "1. one", "\u001b[2K\u202eapproved", "_a_ ~~b~~ \\", " padded "];
  const filled = (text: string): readonly [string, string] => {
    const held = { ...ENTRIES.provisionalHeld, text, undecided: text, chosen: text, setAside: text, files: [text] };
    const log = logOf(["33333333", held], ["44444444", { ...ENTRIES.concern, text, route: text }], ["55555555", { ...ENTRIES.reading, text }], ["66666666", ENTRIES.provisional],
      ["77777777", answerTo("66666666", "reverse", text)], ["88888888", { ...ENTRIES.reversalMade, text, reverses: "66666666" }]);
    const facts = { level: LEVEL, log, span: span({ start: { by: "review", baseBranch: "main", fetched: false }, commits: [{ commit: to, subject: text }] }, { added: [text] }), waiting: [{ reason: text, recommendation: text }] };
    return [composeStopReport({ ...facts, finding: { found: text, recommendation: text, overlap: [{ workItem: "sort-exports", paths: [text] }] }, checks: [{ name: text, result: "failed", detail: text }] }), composeAboveAsk(facts)];
  };
  it.each(HOSTILE)("is no structure and no words of the report's own: %j", hostile => {
    const [plainReport, plainAbove] = filled("plain"), [hostileReport, hostileAbove] = filled(hostile);
    expect(shape(hostileReport)).toEqual(shape(plainReport));
    expect(shape(hostileAbove)).toEqual(shape(plainAbove));
    // eslint-disable-next-line no-control-regex -- these are what the report has to keep out
    expect(hostileReport).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e]/u);
  });
  it("shows a commit with no subject as having none", () => {
    expect(report({ span: span({ commits: [{ commit: to, subject: "" }] }) })).toContain(`\n- \`${short(to)}\` (no subject)\n`);
  });
});

describe("the part above an ask composed elsewhere", () => {
  const printed = composeReviewReport(ReviewReportRequestSchema.parse({ schemaVersion: 1, review: { kind: "code", run: "author-self-review" },
    recommendation: "Fix it. The order differs between two runs.", releases: ["commit"], findings: [{ findingId: "F1", locus: "src/order.ts:4", verificationRefs: ["src/order.ts:4"],
      title: "Groups of one length swap", issue: "The sort is not stable.", recommendation: "Sort by path after length.", rationale: "Two runs give two orders.",
      openQuestions: [], sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix", trigger: "normal-use", fails: "correctness" }] }));
  const below = printed.state === "rendered" ? printed.payload.dispositionReportText : "";
  const merged = { base: commit("b"), baseCommits: 2 }, uncommitted = { changed: ["src/order.ts"], added: ["src/groups.ts"] };
  const log = runLog([], [["33333333", ENTRIES.provisional], ["44444444", ENTRIES.concern], ["55555555", ENTRIES.reading]]);
  it.each([["uncommitted work", span({}, uncommitted)], ["a base merge", span({ merged })], ["both", span({ merged }, uncommitted)]])(
    "gives the level, what is owed and the range with %s, and leaves the findings report as review prints it", (_case, asked) => {
      const facts = { level: COMMITS_HELD, log, span: asked }, above = composeAboveAsk(facts), whole = `${above}\n\n${below}`;
      expect(below).toContain("Approve: 1 fix → commit?");
      expect(above).toBe(`${composeStopReport(facts)}\n\n---`);
      expect(above.startsWith("**merge-ready autonomy (next stop: the merge ask) · commits held**\n\n**To confirm or reverse**\n\n")).toBe(true);
      const [, ...own] = shape(above), [, ...theirs] = shape(below);
      expect(shape(whole)).toEqual(["root", ...own, ...theirs]);
    });
});
