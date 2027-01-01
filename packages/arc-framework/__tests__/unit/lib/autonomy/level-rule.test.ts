/** what each level releases, what holds it back and the words a person is shown for it */
import { describe, expect, it } from "vitest";
import { decideAutonomyRelease, describeAutonomyLevel, type AutonomyActKind, type AutonomyStopKind, type AutonomyDecision,
  type LevelRuleFacts } from "../../../../src/lib/autonomy/level-rule.js";
import { readCommitInterlockChoice, readPushInterlockChoice } from "../../../../src/lib/config/resolved-settings.js";
import { resolveReleaseRouting } from "../../../../src/lib/release/routing.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";

type Facts<Member extends keyof LevelRuleFacts> = readonly LevelRuleFacts[Member][];

const ABSENT = { state: "absent" } as const, RELEASED = { state: "released" } as const, NEVER = { state: "never" } as const;
const chosen = <Value extends string>(value: Value) => ({ state: "chosen", value }) as const;
const broken = <Cause extends "invalid" | "empty" | "unreadable">(cause: Cause) => ({ state: "withheld", cause, reason: `what is wrong: ${cause}` }) as const;
const heldBy = (setting: string, hold: object) => ({ state: "held", by: "setting", setting, ...hold });
const heldAt = (level: LevelRuleFacts["level"]) => ({ state: "held", by: "level", level });

const COMMIT_CHOICES: Facts<"commitInterlock"> = [ABSENT, chosen("manual"), chosen("on-task-approval"), chosen("on-workflow"),
  broken("invalid"), broken("empty"), broken("unreadable")];
const PUSH_CHOICES: Facts<"pushInterlock"> = [ABSENT, chosen("manual"), chosen("on-sync"), chosen("on-workflow"),
  broken("invalid"), broken("empty"), broken("unreadable")];
const OPEN = { state: "level", level: "merge-ready" } as const;
const LOWERED = [
  { ceiling: { state: "level", level: "task" }, hold: { cause: "chosen", value: "task" }, words: "autonomy.ceiling is task" },
  { ceiling: { state: "no-grant", cause: "invalid", reason: "not a level" }, hold: { cause: "invalid", reason: "not a level" }, words: "autonomy.ceiling is not valid" },
  { ceiling: { state: "no-grant", cause: "unreadable", reason: "no file" }, hold: { cause: "unreadable", reason: "no file" }, words: "autonomy.ceiling can't be read" },
] as const;
const CEILINGS: Facts<"ceiling"> = [OPEN, ...LOWERED.map(({ ceiling }) => ceiling)];
const COMMANDS = [{ commit: false, push: false }, { commit: true, push: false }, { commit: false, push: true }, { commit: true, push: true }];

/** a run at `merge-ready`, with every setting one that releases, apart from what the case is about */
const facts = (changed: Partial<LevelRuleFacts> = {}): LevelRuleFacts =>
  ({ level: "merge-ready", ceiling: OPEN, commitInterlock: chosen("on-workflow"), pushInterlock: chosen("on-workflow"), ...changed });

/** every pair of choices for the two settings */
const SETTINGS = COMMIT_CHOICES.flatMap(commitInterlock => PUSH_CHOICES.map(pushInterlock => ({ commitInterlock, pushInterlock })));

/** the one answer a kind of stop or an act has, whatever the two settings are and whichever command is always on */
function onlyAnswer(of: AutonomyStopKind | AutonomyActKind, changed: Partial<LevelRuleFacts>): AutonomyDecision {
  const answers = SETTINGS.flatMap(settings => COMMANDS.map(alwaysOn => decideAutonomyRelease(of, facts({ ...changed, ...settings }), alwaysOn)));
  const [first, ...others] = new Set(answers.map(answer => JSON.stringify(answer)));
  expect(others).toEqual([]);
  return JSON.parse(first ?? "null") as AutonomyDecision;
}

describe("a kind of stop", () => {
  it.each([
    { kind: "progress", atTask: heldAt("task"), atMergeReady: RELEASED },
    { kind: "design", atTask: heldAt("task"), atMergeReady: heldAt("merge-ready") },
    { kind: "gate", atTask: NEVER, atMergeReady: NEVER },
    { kind: "break-out", atTask: NEVER, atMergeReady: NEVER },
  ] as const)("$kind goes by the level, and by neither setting", ({ kind, atTask, atMergeReady }) => {
    for (const ceiling of CEILINGS) expect(onlyAnswer(kind, { level: "task", ceiling })).toEqual(atTask);
    expect(onlyAnswer(kind, { level: "merge-ready" })).toEqual(atMergeReady);
  });
  it.each(LOWERED)("is not released where $words", ({ ceiling, hold }) => {
    expect(onlyAnswer("progress", { ceiling })).toEqual(heldBy("autonomy.ceiling", hold));
    expect(onlyAnswer("design", { ceiling })).toEqual(heldAt("merge-ready"));
    for (const kind of ["gate", "break-out"] as const) expect(onlyAnswer(kind, { ceiling })).toEqual(NEVER);
  });
});

describe("an act", () => {
  const acts = ["commit", "push", "publish", "review", "base-merge"] as const;
  it("is held at task by the level, whatever the settings are", () => {
    for (const act of acts) for (const ceiling of CEILINGS) expect(onlyAnswer(act, { level: "task", ceiling }), act).toEqual(heldAt("task"));
  });
  it.each(LOWERED)("is held by the ceiling before either setting where $words", ({ ceiling, hold }) => {
    for (const act of acts) expect(onlyAnswer(act, { ceiling }), act).toEqual(heldBy("autonomy.ceiling", hold));
  });
  it("is released for a review and a clean base merge with commits and pushes held", () => {
    for (const act of ["review", "base-merge"] as const) expect(onlyAnswer(act, {}), act).toEqual(RELEASED);
  });
  it("is never a level's to release for a merge", () => {
    for (const level of ["task", "merge-ready"] as const) for (const ceiling of CEILINGS) expect(onlyAnswer("merge", { level, ceiling })).toEqual(NEVER);
  });
});

describe.each([
  { now: "today", alwaysOn: undefined, commitUnset: heldBy("arc.commitInterlock", { cause: "unset" }), pushUnset: heldBy("arc.pushInterlock", { cause: "unset" }) },
  { now: "with only the commit command always on", alwaysOn: { commit: true, push: false }, commitUnset: RELEASED, pushUnset: heldBy("arc.pushInterlock", { cause: "unset" }) },
  { now: "with both commands always on", alwaysOn: { commit: true, push: true }, commitUnset: RELEASED, pushUnset: RELEASED },
])("$now", ({ alwaysOn, commitUnset, pushUnset }) => {
  const held = (setting: string) => [
    ...(["invalid", "empty", "unreadable"] as const).map(cause => [broken(cause), heldBy(setting, { cause, reason: `what is wrong: ${cause}` })] as const),
    [chosen("manual"), heldBy(setting, { cause: "chosen", value: "manual" })]] as const;
  it("a commit goes by arc.commitInterlock alone", () => {
    for (const [commitInterlock, answer] of [[ABSENT, commitUnset], [chosen("on-task-approval"), RELEASED], [chosen("on-workflow"), RELEASED],
      ...held("arc.commitInterlock")] as const) for (const pushInterlock of PUSH_CHOICES) {
      expect(decideAutonomyRelease("commit", facts({ commitInterlock, pushInterlock }), alwaysOn), JSON.stringify(commitInterlock)).toEqual(answer);
    }
  });
  it("a push and publication go by arc.pushInterlock alone", () => {
    for (const [pushInterlock, answer] of [[ABSENT, pushUnset], [chosen("on-workflow"), RELEASED],
      [chosen("on-sync"), heldBy("arc.pushInterlock", { cause: "chosen", value: "on-sync" })], ...held("arc.pushInterlock")] as const) {
      for (const commitInterlock of COMMIT_CHOICES) for (const act of ["push", "publish"] as const) {
        expect(decideAutonomyRelease(act, facts({ commitInterlock, pushInterlock }), alwaysOn), `${act} ${JSON.stringify(pushInterlock)}`).toEqual(answer);
      }
    }
  });
});

describe("the opt-in to the release commands", () => {
  it("picks the command a released act runs, and changes no answer", async () => {
    const decide = async (releaseOptedIn: string, commit: string | undefined, push: string | undefined) => {
      const config: Record<string, string | undefined> = { "arc.releaseOptedIn": releaseOptedIn, "arc.commitInterlock": commit, "arc.pushInterlock": push };
      const { exec } = scriptGitExec([{ match: { prefix: ["config", "--get"] }, responses: [({ args }) => {
        const value = config[args[2] ?? ""];
        return value === undefined ? { failure: { exitCode: 1 } } : { stdout: `${value}\n`, stderr: "" };
      }] }]);
      const read = facts({ commitInterlock: await readCommitInterlockChoice(exec), pushInterlock: await readPushInterlockChoice(exec) });
      return { commit: decideAutonomyRelease("commit", read), push: decideAutonomyRelease("push", read), words: describeAutonomyLevel(read) };
    };
    const route = (releaseOptedIn: boolean) => resolveReleaseRouting({ releaseOptedIn, commitInterlock: "on-workflow", pushInterlock: "on-workflow" });
    expect([route(true).taskCommit, route(false).taskCommit]).toEqual(["wrapper", "raw"]);
    await expect(decide("false", "on-workflow", "on-workflow")).resolves.toMatchObject({ commit: RELEASED, push: RELEASED });
    for (const commit of [undefined, "manual", "on-task-approval", "on-workflow", "always"]) for (const push of [undefined, "manual", "on-sync", "on-workflow", "always"]) {
      expect(await decide("true", commit, push)).toEqual(await decide("false", commit, push));
    }
  });
});

describe("the words for a level", () => {
  const run = "merge-ready autonomy (next stop: the merge ask)", step = "task autonomy (next stop: the end of this step)";
  it("name the next stop alone at task, whatever the settings are", () => {
    for (const settings of SETTINGS) for (const ceiling of CEILINGS) expect(describeAutonomyLevel(facts({ level: "task", ceiling, ...settings }))).toBe(step);
  });
  it.each([
    { held: "nothing", commitInterlock: chosen("on-task-approval"), pushInterlock: chosen("on-workflow"), words: run },
    { held: "commits", commitInterlock: chosen("manual"), pushInterlock: chosen("on-workflow"), words: `${run} · commits held` },
    { held: "pushes", commitInterlock: chosen("on-workflow"), pushInterlock: chosen("on-sync"), words: `${run} · pushes held` },
    { held: "both", commitInterlock: chosen("manual"), pushInterlock: chosen("manual"), words: `${run} · commits and pushes held` },
    { held: "both, since nobody set either", commitInterlock: ABSENT, pushInterlock: ABSENT, words: `${run} · commits and pushes held` },
    { held: "commits, by a setting nobody can read", commitInterlock: broken("unreadable"), pushInterlock: chosen("on-workflow"),
      words: `${run} · commits held (arc.commitInterlock can't be read)` },
    { held: "both, one by an empty setting", commitInterlock: chosen("manual"), pushInterlock: broken("empty"),
      words: `${run} · commits and pushes held (arc.pushInterlock is empty)` },
    { held: "both, each by a broken setting", commitInterlock: broken("invalid"), pushInterlock: broken("unreadable"),
      words: `${run} · commits and pushes held (arc.commitInterlock is not valid, arc.pushInterlock can't be read)` },
  ])("name what is held at merge-ready: $held", ({ commitInterlock, pushInterlock, words }) => {
    expect(describeAutonomyLevel(facts({ commitInterlock, pushInterlock }))).toBe(words);
  });
  it("say nothing is held by settings nobody chose once both commands are always on", () => {
    const unset = facts({ commitInterlock: ABSENT, pushInterlock: ABSENT });
    expect(describeAutonomyLevel(unset, { commit: true, push: true })).toBe(run);
    expect(describeAutonomyLevel(unset, { commit: true, push: false })).toBe(`${run} · pushes held`);
  });
  it.each(LOWERED)("give the lower level, and what lowered it, where $words", ({ ceiling, words }) => {
    for (const settings of SETTINGS) expect(describeAutonomyLevel(facts({ ceiling, ...settings }))).toBe(`${step} · merge-ready autonomy held (${words})`);
  });
});
