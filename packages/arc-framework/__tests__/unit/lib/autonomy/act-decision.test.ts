/** whether an act can go ahead: what refuses it, in which order, and what lets a held commit or publication go on */
import { describe, expect, it } from "vitest";
import { refuseByGrant, settleAct, type ActRefusal, type ActRequest, type AutonomyAct, type CommitApproval } from "../../../../src/lib/autonomy/act-decision.js";
import type { LiveErrand } from "../../../../src/lib/autonomy/coordinates.js";
import type { LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import { readAutonomyLog } from "../../../../src/lib/autonomy/log-reading.js";
import { BRING_THE_RUN_HERE } from "../../../../src/lib/autonomy/run-refusal.js";
import { rankStanding } from "../../../../src/lib/autonomy/standing.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../../src/lib/store/index.js";
import { readAutonomyGrant, type StoredAutonomyGrant } from "../../../../src/lib/store/kinds/autonomy/index.js";
import type { AutonomyEntry } from "../../../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit, ENTRIES, logOf, strangeEntry, withEntry } from "../../../fixtures/autonomy-log.js";
import { wholeGrant } from "../../../fixtures/autonomy-grant.js";

const [FIRST, SECOND, THIRD] = ["11111111", "22222222", "33333333"] as const;
const given = wholeGrant({ source: null }), { clone, generation } = given;
const version = RecordVersionSchema.parse("v1");
const stored = (changes: Record<string, unknown> = {}): StoredAutonomyGrant => ({ status: "whole", grant: wholeGrant({ source: null, ...changes }), version, conflicts: [] });
const NONE: StoredAutonomyGrant = { status: "none" };
const NEWER: StoredAutonomyGrant = { ...readAutonomyGrant(JSON.stringify({ ...given, formatVersion: 2 })), version, conflicts: [] };
const CLASHING: StoredAutonomyGrant = { status: "whole", grant: given, version, conflicts: [RecordReferenceSchema.parse({ kind: "work-item/conflict-record",
  owner: { type: "work-item", name: "tidy-imports", uid: given.subject.uid }, key: "clash" })] };
const live: LiveErrand = { claimId: given.subject.claimId, owner: "andrew", intent: "Imports are unsorted.", description: [{ entry: "5e6f7a8b", version: "v1:fedcba9876543210" }],
  repository: "example/project", changeRequest: null, settings: { baseBranch: "main", reviewSources: ["delegated-agent"] },
  ceiling: { state: "level", level: "merge-ready" }, protection: "full" };

type Settings = Omit<LevelRuleFacts, "level">;
/** settings with which nothing holds a commit or a push */
const OPEN: Settings = { ceiling: { state: "level", level: "merge-ready" }, commitInterlock: { state: "chosen", value: "on-task-approval" }, pushInterlock: { state: "chosen", value: "on-workflow" } };
const HELD: Settings = { ...OPEN, commitInterlock: { state: "chosen", value: "manual" }, pushInterlock: { state: "chosen", value: "manual" } };
const TODAY = { commit: false, push: false }, ALWAYS = { commit: true, push: false };

const COMMIT: AutonomyAct = { kind: "commit", target: ENTRIES.commit.target }, PUBLISH: AutonomyAct = { kind: "publish", target: ENTRIES.publish.target };
const REVIEW: AutonomyAct = { kind: "review", head: commit("a") }, MERGE: AutonomyAct = { kind: "merge", target: ENTRIES.mergeAnswered.target };
const BASE_MERGE: AutonomyAct = { kind: "base-merge", target: ENTRIES.baseMerge.target, movement: "disjoint" };
const ACTS = [COMMIT, PUBLISH, REVIEW, BASE_MERGE, MERGE], BELOW_MERGE = [COMMIT, PUBLISH, REVIEW, BASE_MERGE];
const named = ({ kind }: AutonomyAct): string => kind;

interface Case { grant?: StoredAutonomyGrant; log?: string | null; live?: LiveErrand | null; cloneId?: string; settings?: Settings; alwaysOn?: typeof TODAY;
  generation?: string | null; approval?: CommitApproval | null }
/** a log whose person approved the merge that `MERGE` is, with what else it holds */
const approvedMerge = (...entries: readonly (readonly [id: string, entry: AutonomyEntry])[]): string => logOf(["aaaaaaaa", ENTRIES.mergeAsk], ["bbbbbbbb", answerTo("aaaaaaaa", "approve")], ...entries);
/** ask for one act under a grant that is in force here and that nothing holds, apart from what is given */
function ask(act: AutonomyAct, asked: Case = {}): ActRefusal | { outcome: "by-person" | "released"; approval: CommitApproval | null } {
  const { grant = stored(), log = null, settings = OPEN, alwaysOn = TODAY } = asked;
  const request: ActRequest = { act, namedBy: "publish", generation: asked.generation === undefined ? generation : asked.generation, approval: asked.approval ?? null };
  const standing = rankStanding({ grant, owed: readAutonomyLog(log), live: asked.live === undefined ? live : asked.live, cloneId: asked.cloneId ?? clone });
  const settled = settleAct(request, { standing, grant, log }, alwaysOn);
  if (settled.outcome !== "under-grant") return settled;
  return refuseByGrant(request, settled, log, settings, alwaysOn) ?? { outcome: "released", approval: settled.approval };
}
const RELEASED = { outcome: "released", approval: null }, BY_PERSON = { outcome: "by-person", approval: null };
const refused = (reason: string, condition: unknown = expect.any(String)) => ({ outcome: "refused", reason, condition });
const holding = (text: string) => expect.stringContaining(text) as unknown;

const heldCommit: AutonomyEntry = { ...ENTRIES.progress, boundary: "commit", head: commit("a") };
const approvalOf = (to: string): CommitApproval => ({ to, text: "Commit it.", changedDirection: false, surprise: null });

describe("an act under a grant that is in force here", () => {
  it.each(BELOW_MERGE.map(act => [named(act), act] as const))("goes ahead for a %s that nothing holds", (_kind, act) => {
    expect(ask(act)).toEqual(RELEASED);
  });
  it("names the boundary to ask as a command, and for an act with no boundary of its own the one that leads to it", () => {
    const asked = ACTS.map(act => [act.kind, ask(act, { generation: null })] as const);
    expect(asked.map(([kind, answer]) => [kind, "boundary" in answer ? answer.boundary.join(" ") : null])).toEqual([["commit", "arc autonomy boundary commit"],
      ["publish", "arc autonomy boundary publish"], ["review", "arc autonomy boundary publish"], ["base-merge", "arc autonomy boundary merge"], ["merge", "arc autonomy boundary merge"]]);
  });
  it("is refused without the generation, and with any but the one in force", () => {
    for (const act of ACTS) {
      const log = act === MERGE ? approvedMerge() : null;
      expect(ask(act, { log, generation: null })).toMatchObject(refused("generation-missing"));
      expect(ask(act, { log, generation: "ffffffff" })).toMatchObject(refused("generation-not-in-force", holding("ffffffff")));
    }
  });
  it("is refused where the grant does not list it, whatever its level releases, and only an act that a grant lists is", () => {
    expect(ask(REVIEW, { grant: stored({ acts: ["publish"] }) })).toMatchObject(refused("act-not-listed", holding("publish")));
    expect(ask(PUBLISH, { grant: stored({ acts: ["review"] }) })).toMatchObject(refused("act-not-listed", holding("review")));
    for (const act of [COMMIT, BASE_MERGE, PUBLISH]) expect(ask(act, { grant: stored({ acts: ["publish"] }) })).toEqual(RELEASED);
  });
  it("is refused where a setting holds it, naming the setting", () => {
    const unset: Settings = { ...OPEN, commitInterlock: { state: "absent" } };
    expect(ask(COMMIT, { settings: HELD })).toMatchObject(refused("held", holding("arc.commitInterlock is manual")));
    expect(ask(PUBLISH, { settings: HELD })).toMatchObject(refused("held", holding("arc.pushInterlock is manual")));
    expect(ask(COMMIT, { settings: unset })).toMatchObject(refused("held", holding("arc.commitInterlock is not set")));
    expect(ask(COMMIT, { settings: unset, alwaysOn: ALWAYS })).toEqual(RELEASED);
    expect(ask(COMMIT, { settings: { ...OPEN, commitInterlock: { state: "withheld", cause: "empty", reason: "arc.commitInterlock is set but empty" } } }))
      .toMatchObject(refused("held", holding("arc.commitInterlock is set but empty")));
    for (const act of [REVIEW, BASE_MERGE]) expect(ask(act, { settings: HELD })).toEqual(RELEASED);
  });
  it("is refused for a merge, which no level releases, until the person has approved that very one", () => {
    for (const each of [generation, null]) expect(ask(MERGE, { generation: each })).toMatchObject(refused("merge-not-approved", holding("change request #42")));
    expect(ask({ ...MERGE, target: { ...ENTRIES.mergeAsk.request, head: commit("f") } }, { log: approvedMerge() })).toMatchObject(refused("merge-not-approved"));
    expect(ask(MERGE, { log: approvedMerge() })).toEqual(RELEASED);
    // the approval is of the act alone, and the run's generation still has to come with it
    expect(ask(MERGE, { log: approvedMerge(), generation: null })).toMatchObject(refused("generation-missing"));
  });
});

describe("an act where no grant in force releases it", () => {
  it("is left to the person's own approval where no grant stands and no generation came with it", () => {
    const ended = [[FIRST, ENTRIES.given], [SECOND, ENTRIES.ended]] as const;
    for (const act of BELOW_MERGE) for (const asked of [{ grant: NONE }, { log: logOf(...ended) }, { live: null }]) expect(ask(act, { ...asked, generation: null })).toEqual(BY_PERSON);
    expect(ask(MERGE, { grant: NONE, generation: null })).toEqual(BY_PERSON);
    for (const asked of [{ grant: NONE, log: approvedMerge(...ended) }, { log: approvedMerge(...ended) }, { log: approvedMerge(), live: null }]) expect(ask(MERGE, { ...asked, generation: null })).toEqual(BY_PERSON);
  });
  it("is still refused for a merge that had a grant once, until the person has approved that very one", () => {
    const ended = logOf([FIRST, ENTRIES.given], [SECOND, ENTRIES.ended]);
    for (const asked of [{ grant: NONE, log: ended }, { log: ended }, { live: null }]) expect(ask(MERGE, { ...asked, generation: null })).toMatchObject(refused("merge-not-approved"));
  });
  it("is refused with a generation where no grant stands, saying why none does", () => {
    for (const act of ACTS) {
      const logged = act === MERGE ? approvedMerge : logOf;
      expect(ask(act, { grant: NONE })).toMatchObject(refused("no-grant", holding("has no grant")));
      expect(ask(act, { log: logged([FIRST, ENTRIES.ended]) })).toMatchObject(refused("no-grant", holding("has ended")));
      expect(ask(act, { log: logged(), live: null })).toMatchObject(refused("no-grant", holding("claim")));
    }
  });
  it.each<[string, Omit<Case, "log"> & { entries?: [string, AutonomyEntry][] }, string, string]>([
    ["suspended by what changed", { live: { ...live, protection: "partial", owner: "sam" } }, "grant-suspended", "owner, protection"],
    ["suspended in the log alone", { entries: [[FIRST, ENTRIES.suspended]] }, "grant-suspended", FIRST],
    ["in conflict", { grant: CLASHING }, "grant-in-conflict", "Two versions"],
    ["unreadable", { grant: NEWER }, "grant-unreadable", ""],
    ["run by another clone", { cloneId: "00000000-0000-4000-8000-00000000000b" }, "other-clone", clone],
  ])("is refused under a grant that is %s, with its generation or none", (_what, { entries = [], ...asked }, reason, words) => {
    for (const act of ACTS) for (const each of [generation, null]) expect(ask(act, { ...asked, log: act === MERGE ? approvedMerge(...entries) : logOf(...entries), generation: each })).toMatchObject(refused(reason, holding(words)));
  });
  it("names the commands that put each right, as those commands themselves print them", () => {
    const remedyOf = (asked: Case): string => { const answer = ask(COMMIT, asked); return answer.outcome === "refused" ? answer.remedy.text : ""; };
    expect(remedyOf({ cloneId: "00000000-0000-4000-8000-00000000000b" })).toBe(`Go on with the run in that clone. ${BRING_THE_RUN_HERE}`);
    expect(BRING_THE_RUN_HERE).toMatch(/arc autonomy set merge-ready in this checkout.*arc autonomy set merge-ready --move/u);
    expect(remedyOf({ live: { ...live, owner: "sam" } })).toMatch(/put back, approve the run as things are now with arc autonomy set merge-ready, or end it with arc autonomy set task\./u);
    expect(remedyOf({ log: logOf([FIRST, ENTRIES.suspended]) })).toMatch(/let the same run go on with arc autonomy set merge-ready, or end it with arc autonomy set task\./u);
  });
  it("names the other clone first where the grant is suspended too, since only that one can go on", () => {
    expect(ask(COMMIT, { cloneId: "00000000-0000-4000-8000-00000000000b", live: { ...live, owner: "sam" } })).toMatchObject({ ...refused("other-clone"), remedy: { text: holding("--move") } });
  });
});

describe("what the log owes", () => {
  it("refuses every act while an entry is unknown, with a grant or without, and says to update", () => {
    const log = `${logOf([FIRST, ENTRIES.progress])}\n${strangeEntry(SECOND, "{\"type\":\"pause\"}")}`;
    for (const act of ACTS) for (const grant of [stored(), NONE]) for (const each of [generation, null])
      expect(ask(act, { grant, log, generation: each })).toMatchObject({ ...refused("log-unreadable", holding(SECOND)), remedy: { text: holding("update this checkout's ARC CLI") } });
  });
  it("refuses every act while a stop is unanswered, with a grant or without, until each has its answer", () => {
    const log = logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.design]), once = withEntry(log, THIRD, answerTo(FIRST));
    for (const act of BELOW_MERGE) for (const [grant, each] of [[stored(), generation], [NONE, null]] as const) {
      expect(ask(act, { grant, log, generation: each })).toMatchObject(refused("stop-unanswered", expect.stringMatching(/11111111.*22222222/u)));
      expect(ask(act, { grant, log: once, generation: each })).toMatchObject(refused("stop-unanswered", expect.not.stringContaining(FIRST)));
      expect(ask(act, { grant, log: withEntry(once, "44444444", answerTo(SECOND)), generation: each })).toMatchObject({ outcome: grant === NONE ? "by-person" : "released" });
    }
  });
  it("refuses a merge while a provisional decision has no answer, and no other act", () => {
    const log = approvedMerge([FIRST, ENTRIES.provisional]), none = { grant: NONE, generation: null };
    expect(ask(MERGE, { ...none, log })).toMatchObject(refused("decision-owed", holding(FIRST)));
    expect(ask(MERGE, { log })).toMatchObject(refused("decision-owed"));
    expect(ask(MERGE, { log: withEntry(log, SECOND, answerTo(FIRST, "confirm")) })).toEqual(RELEASED);
    for (const act of BELOW_MERGE) expect(ask(act, { log })).toEqual(RELEASED);
  });
  it("refuses a merge over a reversed decision, for its correction first and then for the approval its answer took away, and no other act", () => {
    const reversed = approvedMerge([FIRST, ENTRIES.given], [SECOND, ENTRIES.provisional], [THIRD, answerTo(SECOND, "reverse")]), corrected = withEntry(reversed, "44444444", { ...ENTRIES.reversalMade, reverses: SECOND });
    expect(ask(MERGE, { log: reversed })).toMatchObject(refused("correction-owed", holding(SECOND)));
    expect(ask(MERGE, { log: corrected })).toMatchObject(refused("merge-not-approved"));
    for (const act of BELOW_MERGE) for (const log of [reversed, corrected]) expect(ask(act, { log })).toEqual(RELEASED);
  });
});

it("refuses for one thing at a time, in one order, and goes ahead once the last is put right", () => {
  const broken: Required<Pick<Case, "log" | "live" | "generation" | "grant" | "settings">> = { live: { ...live, owner: "sam" }, generation: "ffffffff", grant: stored({ acts: ["review"] }), settings: HELD,
    log: `${logOf([FIRST, ENTRIES.breakOut])}\n${strangeEntry(SECOND, "{}")}` };
  const repairs: readonly (readonly [reason: string, repair: Partial<typeof broken>])[] = [
    ["log-unreadable", { log: logOf([FIRST, ENTRIES.breakOut]) }], ["stop-unanswered", { log: logOf([FIRST, ENTRIES.breakOut], [SECOND, answerTo(FIRST)]) }], ["grant-suspended", { live }],
    ["generation-not-in-force", { generation }], ["act-not-listed", { grant: stored() }], ["held", { settings: OPEN }]];
  let asked = broken;
  for (const [reason, repair] of repairs) {
    expect(ask(PUBLISH, asked)).toMatchObject(refused(reason));
    asked = { ...asked, ...repair };
  }
  expect(ask(PUBLISH, asked)).toEqual(RELEASED);
  expect(ask(MERGE, { log: logOf([FIRST, ENTRIES.breakOut], [SECOND, ENTRIES.provisional]) })).toMatchObject(refused("stop-unanswered"));
  expect(ask(MERGE, { log: logOf([SECOND, ENTRIES.provisional]), live: broken.live })).toMatchObject(refused("decision-owed"));
});

describe("an act that a setting holds and a person approved", () => {
  const publication: AutonomyEntry = { ...ENTRIES.progress, boundary: "publish", head: commit("a") };
  it("goes ahead on the logged approval of its own stop, shown at the same head", () => {
    const answered = (stop: AutonomyEntry, answer = answerTo(FIRST, "approve")): string => logOf([FIRST, stop], [SECOND, answer]);
    expect(ask(COMMIT, { settings: HELD, log: answered(heldCommit) })).toEqual(RELEASED);
    expect(ask(PUBLISH, { settings: HELD, log: answered(publication) })).toEqual(RELEASED);
    for (const [act, log] of [
      // the head moved on since
      [COMMIT, answered({ ...heldCommit, head: commit("b") } as AutonomyEntry)], [PUBLISH, answered({ ...publication, head: commit("b") } as AutonomyEntry)],
      // the answer was to another ask
      [PUBLISH, answered(heldCommit)], [COMMIT, answered(publication)], [COMMIT, answered({ ...ENTRIES.breakOut, boundary: "commit", head: commit("a") } as AutonomyEntry)],
      // the person did not approve it
      [COMMIT, answered(heldCommit, answerTo(FIRST, "go-on"))],
    ] as const) expect(ask(act, { settings: HELD, log })).toMatchObject(refused("held"));
  });
  it("is still held by a ceiling that was lowered since the standing was read", () => {
    const settings: Settings = { ...OPEN, ceiling: { state: "level", level: "task" } };
    expect(ask(COMMIT, { settings, log: logOf([FIRST, heldCommit], [SECOND, answerTo(FIRST, "approve")]) })).toMatchObject(refused("held", holding("autonomy.ceiling")));
  });
});

describe("a commit call that brings the person's approval", () => {
  const log = logOf([FIRST, heldCommit]), approval = approvalOf(FIRST);
  it("goes ahead on it where the commit command is always on, held or not, with a grant or without", () => {
    expect(ask(COMMIT, { log, approval, settings: HELD, alwaysOn: ALWAYS })).toEqual({ outcome: "released", approval });
    expect(ask(COMMIT, { log, approval, alwaysOn: ALWAYS })).toEqual({ outcome: "released", approval });
    expect(ask(COMMIT, { log, approval, alwaysOn: ALWAYS, grant: NONE, generation: null })).toEqual({ outcome: "by-person", approval });
  });
  it("goes ahead on the logged answer when it is made again, with nothing more to log", () => {
    expect(ask(COMMIT, { log: withEntry(log, SECOND, answerTo(FIRST, "approve")), approval, settings: HELD, alwaysOn: ALWAYS })).toEqual(RELEASED);
  });
  it("is refused while the commit command is not always on, and for any act but a commit", () => {
    expect(ask(COMMIT, { log, approval, settings: HELD })).toMatchObject({ ...refused("stop-unanswered", holding(FIRST)), remedy: { text: holding("arc autonomy answer") } });
    expect(ask(PUBLISH, { log, approval, alwaysOn: ALWAYS })).toMatchObject(refused("stop-unanswered"));
    for (const act of [COMMIT, PUBLISH]) expect(ask(act, { approval })).toMatchObject(refused("approval-not-taken", holding("takes no approval with its call")));
    expect(ask(COMMIT, { log: withEntry(log, SECOND, answerTo(FIRST, "approve")), approval })).toMatchObject(refused("approval-not-taken", holding(FIRST)));
  });
  it("is refused where it answers another stop than this commit's, or one this log does not hold", () => {
    for (const other of [ENTRIES.breakOut, { ...ENTRIES.breakOut, boundary: "commit" }, { ...heldCommit, head: commit("b") }, { ...heldCommit, boundary: "publish" }] as AutonomyEntry[])
      expect(ask(COMMIT, { log: logOf([FIRST, other]), approval, settings: HELD, alwaysOn: ALWAYS })).toMatchObject(refused("stop-unanswered", holding(FIRST)));
    expect(ask(COMMIT, { log, approval: approvalOf(THIRD), settings: HELD, alwaysOn: ALWAYS })).toMatchObject(refused("stop-unanswered", holding(FIRST)));
    expect(ask(COMMIT, { approval, alwaysOn: ALWAYS })).toMatchObject(refused("approval-not-taken", holding("no stop that asked for this commit")));
  });
  it("is refused while another stop is open too, and goes ahead on the logged answer once both have theirs", () => {
    const both = withEntry(log, SECOND, ENTRIES.breakOut), asked = { approval, settings: HELD, alwaysOn: ALWAYS };
    expect(ask(COMMIT, { ...asked, log: both })).toMatchObject(refused("stop-unanswered", expect.stringMatching(/11111111.*22222222/u)));
    const own = withEntry(both, THIRD, answerTo(FIRST, "approve"));
    expect(ask(COMMIT, { ...asked, log: own })).toMatchObject(refused("stop-unanswered", holding(SECOND)));
    const answered = withEntry(own, "44444444", answerTo(SECOND));
    expect(ask(COMMIT, { ...asked, log: answered })).toEqual(RELEASED);
    expect(ask(COMMIT, { ...asked, log: answered, approval: null })).toEqual(RELEASED);
  });
});
