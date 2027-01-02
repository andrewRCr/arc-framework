/** what a person reads where a run asks for its merge: the order of its parts, what each says, and that nothing it quotes can pass for its own words */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { describe, expect, it } from "vitest";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import { composeMergeAsk, type MergeAskFacts, type MergeStop, type ReviewAccount, type ReviewAnswer, type ReviewLook } from "../../../../src/lib/autonomy/merge-ask.js";
import type { AutonomySpan } from "../../../../src/lib/autonomy/span.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit, ENTRIES, HOSTILE_TEXT, logOf, strangeEntry } from "../../../fixtures/autonomy-log.js";

const HEAD = commit("a"), short = (oid: string): string => `\`${oid.slice(0, 12)}\``;
const LEVEL = { level: "merge-ready", ceiling: { state: "level", level: "merge-ready" }, commitInterlock: { state: "chosen", value: "on-workflow" }, pushInterlock: { state: "chosen", value: "on-workflow" } } as LevelRuleFacts;
const STOP: MergeStop = { ...ENTRIES.mergeAsk, head: HEAD };
const SPAN: AutonomySpan = { to: HEAD, uncommitted: { changed: [], added: [] },
  range: { start: { by: "grant" }, from: commit("1"), commits: [{ commit: HEAD, subject: "fix: sort the imports" }], merged: null, diffCommand: null } };
const LOOK: ReviewLook = { source: "delegated-agent", head: HEAD, pass: 1, coverage: "complete", outcome: "clean", found: 0, findings: null, fixedAt: null };
const settled: ReviewAccount = { answer: { by: "settled", head: HEAD }, looks: [LOOK] };
const answered = (answer: ReviewAnswer, looks: readonly ReviewLook[] = []): MergeAskFacts["review"] => ({ answer, looks });
const ask = (changes: Partial<MergeAskFacts> = {}, stop = STOP): string => composeMergeAsk(stop, { state: "in-force", level: LEVEL, log: null, span: SPAN, older: 0, merges: [], review: settled, unsettled: [],
  baseTip: commit("b"), host: { verdict: "allowed", note: null }, ...changes });
/** the title or the lead of each part, in order */
const titles = (text: string): string[] => text.match(/^\*\*[^*]+\*\*/gmu) ?? [];
const run = (...entries: readonly (readonly [string, AutonomyEntry])[]): string => logOf(["00000001", ENTRIES.given], ...entries);

describe("a merge ask", () => {
  it("is the run, what review says and the exact merge where nothing waits, with no empty part", () => {
    expect(ask()).toBe(`**merge-ready autonomy (next stop: the merge ask)**

**Range:** 1 commit after ${short(commit("1"))}, where the run started, up to ${short(HEAD)}

- ${short(HEAD)} \`fix: sort the imports\`

As one diff:

\`\`\`
git diff ${commit("1")} ${HEAD}
\`\`\`

**Review**

- Pass 1 by \`delegated-agent\` at ${short(HEAD)}, complete: clean.
- **It is settled** at this head, by the look at ${short(HEAD)}.

**The merge**

- Change request: #42 in \`example/project\`
- Head: \`${HEAD}\`
- Into: \`main\`, with a merge commit. Its head was last seen at ${short(commit("b"))}, and it can still move before the merge
- The host's answer: it allows the merge

**Question:** Do you approve merging change request #42 at ${short(HEAD)} into \`main\`? A yes covers this exact merge and the wait for its checks. It lifts the draft lock, carries out the answers to findings that you have approved already, and closes the Errand once it has landed. Any new commit is asked about again. You can also choose another complete pass of review, or only have the draft lock lifted.`);
  });
  it("leads with whatever still needs the person, before the account of the run, and ends in the exact merge and its question", () => {
    const log = run(["00000002", ENTRIES.provisional], ["00000003", { ...ENTRIES.provisional, text: "The names were open." }], ["00000004", answerTo("00000003", "reverse", "Use the short names.")],
      ["00000009", ENTRIES.breakOut], ["0000000a", answerTo("00000009")], ["00000005", ENTRIES.concern], ["00000006", ENTRIES.baseMerge], ["00000007", ENTRIES.correction], ["00000008", ENTRIES.stall]);
    const text = ask({ log, older: 2, merges: [{ head: commit("a"), brought: commit("d") }], review: answered({ by: "off", head: null, accepted: false }), unsettled: ["The branch of `names` can't be read."], changed: "- Imports are sorted.",
      waiting: [{ reason: "A change gate waits." }], span: { ...SPAN, uncommitted: { changed: ["src/a.ts"], added: [] } } });
    expect(titles(text)).toEqual(["**merge-ready autonomy (next stop: the merge ask)**", "**Review is switched off in this project.**", "**To confirm or reverse**", "**Reversed**", "**Also waiting for your answer**",
      "**Other work in flight could not all be read,**", "**Found along the way since the last answered stop.**", "**What changed, in the session's words**", "**Range:**", "**Merged into the branch**", "**Corrections and deviations**",
      "**Stops and their answers**", "**Stalls**", "**Not committed yet**", "**The merge**", "**Question:**"]);
    expect(text).toContain("The merge also takes 2 commits of this change from before the run started.");
  });
  it("says that it can leave something out where the log holds an entry this build can't read", () => {
    expect(ask({ log: `${run()}\n${strangeEntry("00000002", "{}")}` })).toContain("**This report can leave something out.** The log holds 1 entry this version of ARC can't read.");
  });
});

describe("what review says", () => {
  const RIDES = run(["00000002", ENTRIES.provisional]);
  it.each([["nothing riding", null], ["a decision riding", RIDES]] as const)("is told for each answer review can give, with %s", (_what, log) => {
    const texts = {
      settled: ask({ log }), accepted: ask({ log, review: answered({ by: "accepted-risk" }, [{ ...LOOK, outcome: "timed-out" }]) }),
      off: ask({ log, review: answered({ by: "off", head: null, accepted: false }) }), credited: ask({ log, review: answered({ by: "off", head: commit("c"), accepted: false }, [{ ...LOOK, head: commit("c") }]) }),
    };
    expect(texts.settled).toContain(`- **It is settled** at this head, by the look at ${short(HEAD)}.`);
    expect(texts.accepted).toContain(`**Review**\n\n- Pass 1 by \`delegated-agent\` at ${short(HEAD)}, complete: timed out.\n- **You accepted its risk,** which is no clean result.`);
    expect(texts.off).toContain(`**Review is switched off in this project.** So no review counts for this head, ${short(HEAD)}.`);
    expect(texts.credited).toContain(`**Review is switched off in this project.** One look from before still counts for this head: the one at ${short(commit("c"))} by \`delegated-agent\`.`);
    for (const text of [texts.off, texts.credited]) {
      expect(text).not.toMatch(/It is settled|nobody reviewed/iu);
      // it comes before everything but the level, so that no reader takes the silence for a clean review
      expect(titles(text)[1]).toBe("**Review is switched off in this project.**");
    }
    expect(texts.credited).not.toContain("no review counts");
    // a risk that was accepted while review was on is still theirs once it is off
    expect(ask({ log, review: answered({ by: "off", head: null, accepted: true }) })).toMatch(/switched off in this project[\s\S]*\*\*You accepted its risk,\*\*/u);
    for (const text of Object.values(texts)) {
      expect(text.includes("**To confirm or reverse**")).toBe(log !== null);
      // no answer of review adds a question of its own
      expect(text.match(/\*\*Question:\*\*/gu)).toHaveLength(1);
    }
  });
  it("lists each look with what was approved for its findings, and where the fixes are", () => {
    const text = ask({ review: { answer: { by: "settled", head: HEAD }, looks: [
      { ...LOOK, head: commit("c"), outcome: "findings", found: 2, findings: [{ name: "The sort drops a line", disposition: "fix" }, { name: "src/order.ts:9", disposition: "reject" }], fixedAt: commit("e") },
      { ...LOOK, source: "codex-pr", pass: 2, coverage: "incremental", outcome: "findings", found: 1 }] } });
    expect(text).toContain(`- Pass 1 by \`delegated-agent\` at ${short(commit("c"))}, complete: 2 findings. The fixes are in ${short(commit("e"))}.\n  - To fix: \`The sort drops a line\`\n  - Rejected: \`src/order.ts:9\`\n`
      + `- Pass 2 by \`codex-pr\` at ${short(HEAD)}, incremental: 1 finding. Nothing has been decided about them yet.\n`);
  });
  it("is not taken as settled in an ask put again once it has opened again, or can't be read", () => {
    expect(ask({ review: answered({ by: "open", needs: "Run the owed read." }) })).toContain("- **It is open again at this head.** `Run the owed read.`");
    expect(ask({ review: answered({ by: "unread", detail: "The records are gone." }) })).toContain("- **Its answer can't be read here.** `The records are gone.`");
  });
});

describe("each part of the run", () => {
  it("names each base merge once, with the overlap its act recorded", () => {
    const again = { ...ENTRIES.baseMerge, generation: "99999999" }, met = (movement: "overlapping" | "unknown", digit: string): AutonomyEntry => ({ ...ENTRIES.baseMerge, target: { baseCommit: commit(digit), head: commit("a") }, movement });
    const log = run(["00000002", ENTRIES.baseMerge], ["00000003", again], ["00000004", met("overlapping", "e")], ["00000005", met("unknown", "f")]);
    const merges = [{ head: commit("a"), brought: commit("d") }, { head: commit("a"), brought: commit("e") }, { head: commit("9"), brought: commit("8") }];
    const made = (digit: string): string => `- ${short(commit(digit))} into ${short(commit("a"))}.`;
    expect(ask({ log, merges })).toContain(`**Merged into the branch**\n\n${made("d")} It changed no path that this change touches.\n${made("e")} It changed paths that this change touches too.\n`
      + `${made("f")} ARC could not tell whether it changed a path that this change touches. The branch does not hold this merge now.\n- ${short(commit("8"))} into ${short(commit("9"))}. No entry of the run says what it met.\n\n`);
    // with no start to read from, nothing says that a merge is gone
    expect(ask({ log, merges: null })).not.toContain("does not hold this merge");
  });
  it("puts an overlap read that did not settle before the account of the run, and leaves it out where it did", () => {
    const text = ask({ unsettled: ["The branch of names can't be read.", "A checkout is gone."] });
    expect(text).toMatch(/so an overlap with this change may be missing here\.\n\n- `The branch of names can't be read\.`\n- `A checkout is gone\.`\n\n\*\*Range:\*\*/u);
    expect(ask()).not.toContain("in flight");
  });
  it("says what was done about each reversed decision, or that nothing has been yet, whenever it was shown before", () => {
    const reversed = [["00000002", ENTRIES.provisional], ["00000003", answerTo("00000002", "reverse", "By length.")]] as const;
    expect(ask({ log: run(...reversed) })).toContain("**Reversed**\n\n- **The order of groups was open.** Chosen: By path. The answer: By length. Nothing has been done about it yet.");
    const done = run(...reversed, ["00000004", { ...ENTRIES.reversalMade, reverses: "00000002" }], ["00000005", ENTRIES.breakOut], ["00000006", answerTo("00000005")]);
    expect(ask({ log: done })).toContain("The answer: By length. Done: Ordered groups by length.");
  });
  it("gives each concern found since the last ask with its proposed route, and says that none is taken before an agreement", () => {
    const log = run(["00000002", { ...ENTRIES.concern, text: "Shown before." }], ["00000003", ENTRIES.gate], ["00000004", answerTo("00000003")], ["00000005", ENTRIES.concern]);
    expect(ask({ log })).toContain("**Found along the way since the last answered stop.** A route is taken only once a person agrees to it.\n\n- **The linter reads each file twice.** Proposed route: the project inbox\n\n");
    expect(ask({ log })).not.toContain("Shown before.");
  });
  it("tells the corrections, the confirmed decisions, and each stop with its answer, for the whole run", () => {
    const log = run(["00000002", ENTRIES.signal], ["00000003", ENTRIES.correction], ["00000004", ENTRIES.provisional], ["00000005", answerTo("00000004", "confirm")], ["00000006", ENTRIES.overlap],
      ["00000007", answerTo("00000006", "go-on", "It lands later.")], ["00000008", ENTRIES.reading]);
    expect(ask({ log })).toContain("**Corrections and deviations**\n\n- Correction: `Fixed a failed check.`\n- Signal: `A test file outside the concern changed with it.`\n- Reading: `Took imports to mean type imports too.`\n"
      + "- Decision you confirmed: `The order of groups was open.` Chosen: `By path.`\n\n**Stops and their answers**\n\n"
      + `- Break-out at ${short(commit("a"))}: \`Publication waits for a person.\` The work item \`sort-exports\` touches \`src/order.ts\` too. Recommended: \`Wait for the other change to land.\` Your answer, go-on: \`It lands later.\`\n\n`);
  });
  it("counts no decision as confirmed that was reversed as well, and no stop as answered that still waits", () => {
    const text = ask({ log: run(["00000002", ENTRIES.provisional], ["00000003", answerTo("00000002", "confirm")], ["00000004", answerTo("00000002", "reverse")], ["00000005", ENTRIES.mergeAsk]) });
    expect(text).toContain("**Reversed**");
    expect(text).not.toMatch(/Decision you confirmed|Stops and their answers/u);
  });
});

describe("the question", () => {
  const question = (changes: Partial<MergeAskFacts>): string => ask(changes).split("\n\n").at(-1) ?? "";
  it("says what the decisions above do to the merge, where any waits", () => {
    expect(question({ log: run(["00000002", ENTRIES.provisional]) })).toContain("The decision above takes its own answer, and nothing merges before that. If you reverse it, your answer to the merge is recorded as `go-on`, which gives no merge. The correction comes first, and then you are asked for the merge again.");
    expect(question({ log: run(["00000002", ENTRIES.provisional], ["00000003", ENTRIES.provisional]) })).toContain("Each decision above takes its own answer, and nothing merges before that. If you reverse one,");
    expect(question({})).not.toContain("decision");
  });
  it("says what a reply that reverses one releases where no grant stands, or none will once the reply ends it, and only where that reply will count", () => {
    const log = run(["00000002", ENTRIES.provisional]), RELEASES = `releases one commit of the correction on top of ${short(HEAD)}, the review that owes, and its publication.`;
    const after = (changes: Partial<MergeAskFacts>): string => question({ log, ...changes }).split("which gives no merge. ")[1] ?? "";
    expect(after({ state: "none" })).toBe(`That reply ${RELEASES} Then you are asked for the merge again.`);
    for (const state of ["in-force", "suspended"] as const) expect(after({ state })).toBe(`The correction comes first, and then you are asked for the merge again. If you end the run with it, that reply ${RELEASES}`);
    for (const state of ["none", "in-force"] as const) {
      expect(after({ state, log: run(["00000004", ENTRIES.moved], ["00000002", ENTRIES.provisional]) })).toBe("The correction comes first, and then you are asked for the merge again.");
      expect(after({ state, span: { ...SPAN, to: commit("e") } })).not.toContain("releases one commit");
    }
    expect(question({ state: "none" })).not.toContain("releases one commit");
  });
  it("says that a yes comes too late where the branch has moved on, and that the host was not asked where no result came along", () => {
    expect(question({ span: { ...SPAN, to: commit("e") } })).toContain(`to ${short(commit("e"))}. So a yes alone releases nothing now`);
    expect(ask({ host: null, baseTip: null })).toMatch(/- Into: `main`, with a merge commit\n- The host's answer: not known to this call/u);
  });
});

it("quotes every word of a record, a commit and a finding, so that none can open a part of its own", () => {
  const text = HOSTILE_TEXT, log = run(["00000002", { ...ENTRIES.provisional, text, undecided: text, chosen: text, setAside: text }], ["00000003", { ...ENTRIES.concern, text, route: text }], ["00000004", { ...ENTRIES.signal, text }],
    ["00000005", { ...ENTRIES.stall, text }], ["00000006", { ...ENTRIES.breakOut, reason: text, recommendation: text }], ["00000007", answerTo("00000006", "go-on", text)], ["00000008", { ...ENTRIES.correction, text }],
    ["00000009", ENTRIES.provisional], ["0000000a", answerTo("00000009", "confirm")]);
  const composed = ask({ log, unsettled: [text], waiting: [{ reason: text, recommendation: text }], host: { verdict: "held", note: text }, span: { ...SPAN, range: { ...SPAN.range, commits: [{ commit: HEAD, subject: text }] } as AutonomySpan["range"] },
    review: answered({ by: "unread", detail: text }, [{ ...LOOK, source: text, coverage: "complete", outcome: "findings", findings: [{ name: text, disposition: "fix" }] }]) });
  const tree = fromMarkdown(composed, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  expect(new Set(tree.children.map(({ type }) => type))).toEqual(new Set(["paragraph", "list", "code"]));
  expect(tree.children.filter(({ type }) => type === "code")).toHaveLength(1);
  expect(composed.split("\n").filter(line => line.startsWith("**Question:**"))).toHaveLength(1);
  expect(composed).not.toMatch(/^#|^<!--|^---$/mu);
});
