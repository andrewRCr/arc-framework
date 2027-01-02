/** what a person reads where a boundary stops: what it says a yes releases, for each kind of stop and each state of the grant */
import { describe, expect, it } from "vitest";
import { commit, ENTRIES, logOf } from "../../../fixtures/autonomy-log.js";
import { composeBoundaryAsk, type AskFacts } from "../../../../src/lib/autonomy/boundary-ask.js";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import type { GrantState } from "../../../../src/lib/autonomy/standing.js";
import type { AutonomyStop } from "../../../../src/lib/store/kinds/autonomy-log/index.js";

const HEAD = commit("a"), CEILING = { state: "level", level: "merge-ready" } as const;
const LEVEL: LevelRuleFacts = { level: "merge-ready", ceiling: CEILING, commitInterlock: { state: "chosen", value: "manual" }, pushInterlock: { state: "chosen", value: "on-workflow" } } as LevelRuleFacts;
const facts = (changes: Partial<AskFacts> = {}): AskFacts => ({ level: LEVEL, log: null, state: { state: "in-force" }, review: { sources: ["delegated-agent"], passCeiling: "3" }, merge: null,
  span: { to: HEAD, range: { start: { by: "grant" }, from: commit("b"), commits: [], merged: null, diffCommand: null }, uncommitted: { changed: ["src/a.ts"], added: [] } }, ...changes });
const held: AutonomyStop = { ...ENTRIES.progress, head: HEAD, reason: "arc.commitInterlock is manual, which holds this commit." };
const gate: AutonomyStop = { ...held, level: "task", imposedBy: "arc", reason: "The change gate is due." };
const suspension: AutonomyStop = { ...ENTRIES.suspension, head: HEAD, reason: "The grant is suspended." };
/** the one question, which is the last thing in the text */
const question = (stop: AutonomyStop, changes?: Partial<AskFacts>): string => composeBoundaryAsk(stop, facts(changes)).split("\n\n").at(-1) ?? "";
const uncommitted = (...changed: string[]): AskFacts["span"] => ({ ...facts().span, uncommitted: { changed, added: [] } });

describe("the ask of a held act", () => {
  it("says what stopped the run, then what was changed and checked, and ends in the one question", () => {
    const text = composeBoundaryAsk(held, facts({ changed: "```text\na b\n```", checks: [{ name: "unit", result: "passed" }] }));
    expect(text.match(/^\*\*[^*]+\*\*/gmu)).toEqual(["**merge-ready autonomy (next stop: the merge ask) · commits held**", "**What stopped the run:**", "**What changed**", "**Checks:**", "**Range:**", "**Not committed yet**", "**Question:**"]);
    expect(text).toContain("**What stopped the run:** arc.commitInterlock is manual, which holds this commit.\n\n**What changed**\n\n```text\na b\n```");
  });
  it("covers one commit at the head it names, and says that later ones come back while the setting holds them", () => {
    expect(question(held)).toMatch(/^\*\*Question:\*\* Do you approve committing this work\? A yes releases one commit, on top of `a{12}`, and pushes nothing\. Each later commit is asked about as well, since arc\.commitInterlock is manual\. On a yes the run goes on under the same grant/u);
    expect(question(held, { level: { ...LEVEL, commitInterlock: { state: "chosen", value: "on-task-approval" } } as LevelRuleFacts })).not.toContain("later commit");
  });
  it("says that the push comes back too where its own setting holds it", () => {
    expect(question(held)).not.toContain("push before publication");
    expect(question(held, { level: { ...LEVEL, pushInterlock: { state: "absent" } } as LevelRuleFacts })).toContain("The push before publication is asked about on its own, since arc.pushInterlock is not set.");
  });
  it("says that a provisional decision goes first in a commit of its own, and that the same yes covers the rest", () => {
    const log = logOf(["11111111", ENTRIES.provisionalHeld]), both = [...ENTRIES.provisionalHeld.files];
    const asked = composeBoundaryAsk(held, facts({ log, span: uncommitted(...both, "src/a.ts") }));
    expect(asked).toMatch(/\*\*To confirm or reverse\*\*[\s\S]*Files: `src\/order\.ts`, `src\/groups\.ts`[\s\S]*\*\*What stopped the run:\*\*/u);
    expect(asked).toMatch(/A yes releases this work on top of `a{12}`, and pushes nothing\. The provisional decision in `src\/order\.ts`, `src\/groups\.ts` goes first, in a commit of its own once it is confirmed\. The rest follows in one more commit\. Each later commit/u);
    // where the decision is all there is, or is committed by now, or no grant can name it, one commit is all that a yes releases
    for (const paths of [both, ["src/a.ts"]]) expect(question(held, { log, span: uncommitted(...paths) })).toContain("A yes releases one commit, on top of");
    expect(question(held, { log, span: uncommitted(...both, "src/a.ts"), state: { state: "none", because: "ended" } })).toContain("A yes releases one commit, on top of");
  });
  it("names each of several decisions in the order they are listed above, by the files still to commit", () => {
    const log = logOf(["22222222", { ...ENTRIES.provisionalHeld, files: ["src/names.ts"] }], ["11111111", ENTRIES.provisionalHeld]);
    expect(question(held, { log, span: uncommitted("src/a.ts", "src/names.ts", "src/groups.ts") })).toContain("The provisional decisions go first, each in a commit of its own once it is confirmed (`src/groups.ts`; then `src/names.ts`). The rest follows in one more commit.");
  });
  it("says that a yes comes too late where the branch has moved on", () => {
    expect(question(held, { span: { ...facts().span, to: commit("e") } })).toContain("to `eeeeeeeeeeee`. So a yes alone releases nothing now");
    expect(question(held)).not.toContain("moved on");
  });
  it("covers the push and the change request at publication, and no merge", () => {
    expect(question({ ...held, boundary: "publish" })).toMatch(/Do you approve publishing this change\? A yes pushes `a{12}` and opens its change request, or brings the open one to it\. It merges nothing\. On a yes/u);
  });
  it.each<[string, GrantState, string]>([
    ["suspended since", { state: "suspended", changed: ["owner"], logged: [] }, "The grant itself waits for your answer too"], ["ended since", { state: "none", because: "ended" }, "at the stops it has with no grant"],
  ])("goes by what has become of the grant: %s", (_what, state, words) => { expect(question(held, { state })).toContain(words); });
});

describe("the change gate of an Errand with no grant", () => {
  const none: Partial<AskFacts> = { state: { state: "none", because: "ended" } };
  it("covers the commit, the review and the publication, with the terms of the review above it", () => {
    const text = composeBoundaryAsk(gate, facts(none));
    expect(text).toContain("**Review:** `delegated-agent`, in the project's order.");
    expect(text).toContain("At most 3 complete passes are spent.");
    expect(question(gate, none)).toMatch(/A yes releases its commit on top of `a{12}`, the review it owes, and its publication once its local review is clean\. The merge is asked about on its own/u);
  });
  it("covers what is still to come where the change is committed", () => { expect(question({ ...gate, boundary: "publish" }, none)).toMatch(/as it stands at `a{12}`\? A yes releases the review it still owes and, where it is not published yet, its publication once its local review is clean\. The merge is asked about on its own/u); });
  it.each<[string, AskFacts["review"]["sources"], string, string]>([
    ["review off", [], "switched off in this project", "with review off"], ["a source that reads the change request", ["codex-pr"], "`codex-pr`", "before its review, since `codex-pr` reads the change request"],
    ["a list that can't be read", null, "can't be read", "once it is reviewed"],
  ])("says when it publishes by who reviews: %s", (_what, sources, terms, time) => {
    const text = composeBoundaryAsk(gate, facts({ ...none, review: { sources, passCeiling: "3" } }));
    expect(text).toContain(terms);
    expect(text).toContain(`its publication ${time}.`);
  });
});

describe("the ask about a grant that releases nothing", () => {
  it.each<[string, GrantState, string]>([
    ["one thing changed", { state: "suspended", changed: ["owner"], logged: [] }, "once what changed is put back: the Errand's owner."],
    ["several changed", { state: "suspended", changed: ["concern", "ceiling"], logged: [] }, "once what changed is put back: its concern, the project's autonomy.ceiling."],
    ["all of it is as it was", { state: "suspended", changed: [], logged: [] }, "a yes lets it go on under the same grant"],
    ["two versions stand", { state: "in-conflict", condition: "", remedy: { text: "" } }, "it takes a new approval"],
    ["the run went on since", { state: "in-force" }, "Nothing holds its grant any more"], ["it ended since", { state: "none", because: "ended" }, "has ended"],
  ])("offers what can still be done: %s", (_what, state, words) => { expect(question(suspension, { state })).toContain(words); });
  it("gives the choice to put it back, to approve it anew and to end it", () => {
    expect(question(suspension, { state: { state: "suspended", changed: ["owner"], logged: [] } })).toMatch(/put back: [^.]*\. Or approve the run as things are now[^.]*\. Or end the run/u);
  });
});

describe("an ask put again that its session composed", () => {
  it("gives the reason the log keeps, and asks whether the work goes on", () => {
    const text = composeBoundaryAsk({ ...ENTRIES.gate, reason: "Three findings wait." }, facts());
    expect(text).toContain("**What stopped the run:** Three findings wait.");
    expect(question({ ...ENTRIES.gate, reason: "Three findings wait." })).toContain("Shall the work go on?");
  });
  it("asks for its fixes where a yes releases them, and says what that yes covers by what has become of the grant", () => {
    const findings: AutonomyStop = { ...ENTRIES.findings, head: HEAD }, ended: GrantState = { state: "none", because: "ended" };
    expect(question(findings)).toBe("**Question:** Do you approve the fixes that this ask names? On a yes the run goes on under the same grant, to the merge ask. You can also have none of them made, ask for something else, or end the run.");
    expect(question(findings, { state: ended })).toBe("**Question:** Do you approve the fixes that this ask names? A yes releases one commit of them on top of `aaaaaaaaaaaa`, the review that owes, and its publication. "
      + "The merge is asked about on its own, with what review then says. You can also have none of them made, or ask for something else.");
    expect(question(findings, { state: { state: "suspended", changed: ["owner"], logged: [] } })).toContain("The grant itself waits for your answer too");
    expect(question(findings, { state: ended, span: { ...facts().span, to: commit("e") } })).toContain("The branch has moved on since this was first asked");
  });
  it("is a break-out's own ask where it was one", () => { expect(question(ENTRIES.overlap)).toContain("Do you approve what is recommended above?"); });
});

describe("today's merge ask", () => {
  const ask: AutonomyStop = { ...ENTRIES.mergeAsk, head: HEAD }, account: AskFacts["merge"] = { baseTip: commit("b"), verdict: "allowed", note: null, review: { by: "pass", head: HEAD } };
  it("names the exact merge with what review and the host said, and asks for that one alone", () => {
    const text = composeBoundaryAsk(ask, facts({ merge: account }));
    expect(text).toContain(`- Change request: #42 in \`example/project\`\n- Head: \`${HEAD}\`\n- Into: \`main\`, with a merge commit. Its head was last seen at \`bbbbbbbbbbbb\`, and it can still move before the merge\n- Review: settled, by the complete pass at \`aaaaaaaaaaaa\`\n- The host's answer: it allows the merge`);
    expect(question(ask, { merge: account })).toMatch(/^\*\*Question:\*\* Do you approve merging change request #42 at `a{12}` into `main`\? A yes covers this exact merge/u);
  });
  it.each<[string, NonNullable<AskFacts["merge"]>["review"], string]>([
    ["an accepted risk, which is no clean result", { by: "accepted-risk" }, "you accepted its risk, which is no clean result"], ["review switched off", { by: "off" }, "nobody reviewed this change"], ["nothing left open", { by: "settled" }, "nothing left open"],
  ])("says what review covered: %s", (_what, review, words) => { expect(composeBoundaryAsk(ask, facts({ merge: { ...account, review } }))).toContain(words); });
  it("says so where the call brought no result for it", () => { expect(composeBoundaryAsk(ask, facts())).toContain("not known to this call"); });
});
