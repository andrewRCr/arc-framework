/** what an autonomy level releases: one rule for each kind of stop and each act, and the words a person is shown for a level */
import type { AutonomyCeiling, AutonomyCeilingLevel } from "../config/autonomy-ceiling.js";
import type { GitConfigChoice } from "../config/resolve-override.js";
import { COMMIT_INTERLOCK_GIT_CONFIG_KEY, PUSH_INTERLOCK_GIT_CONFIG_KEY, type CommitInterlock, type PushInterlock } from "../config/resolved-settings.js";
import type { ReleaseOperation } from "../release/interlock-validation.js";
import type { AutonomyEntry, AutonomyStop } from "../store/kinds/autonomy-log/index.js";

/** a kind of stop, by the log's name for it. the log's other two are no kind a level is asked about: a suspended grant's
 * stop is about the grant, and the merge ask is the merge, which is an act here */
export type AutonomyStopKind = Exclude<AutonomyStop["kind"], "suspension" | "merge">;

/** an act, by the log's name for it. the log keeps no entry for a push, which takes the release command's name */
export type AutonomyActKind = Extract<AutonomyEntry, { type: "act" }>["kind"] | ReleaseOperation;

/** what the rule goes by, each value already read */
export interface LevelRuleFacts {
  /** the level in force, whatever gave it */
  readonly level: AutonomyCeilingLevel;
  readonly ceiling: AutonomyCeiling;
  readonly commitInterlock: GitConfigChoice<CommitInterlock>;
  readonly pushInterlock: GitConfigChoice<PushInterlock>;
}

/** a setting that holds what the level would release, and why: the value someone chose, none chosen where the act needs
 * one, or something there that can't be used, which `reason` names for a person */
export type SettingHold = {
  readonly by: "setting";
  readonly setting: "autonomy.ceiling" | typeof COMMIT_INTERLOCK_GIT_CONFIG_KEY | typeof PUSH_INTERLOCK_GIT_CONFIG_KEY;
} & (
  | { readonly cause: "chosen"; readonly value: AutonomyCeilingLevel | CommitInterlock | PushInterlock }
  | { readonly cause: "unset" }
  | { readonly cause: "invalid" | "empty" | "unreadable"; readonly reason: string }
);

/** the rule's answer: released, held by the level itself or by a setting, or never a level's to release */
export type AutonomyDecision =
  | { readonly state: "released" }
  | ({ readonly state: "held" } & (SettingHold | { readonly by: "level"; readonly level: AutonomyCeilingLevel }))
  | { readonly state: "never" };

/**
 * whether each release command is always on in this build. neither is: each has an opt-in, and refuses an act at a
 * setting nobody chose. a change that makes one always on sets its value to true
 */
export const RELEASE_COMMANDS_ALWAYS_ON: Readonly<Record<ReleaseOperation, boolean>> = { commit: false, push: false };

// what `merge-ready` answers where no setting holds it. `task` hands nothing over, so there only what is never a level's
// to release answers otherwise than held
const AT_MERGE_READY: Readonly<Record<AutonomyStopKind | AutonomyActKind, AutonomyDecision["state"]>> = {
  progress: "released", design: "held", gate: "never", "break-out": "never",
  commit: "released", push: "released", publish: "released", review: "released", "base-merge": "released", merge: "never",
};

/**
 * say of one kind of stop or one act whether the level in force releases it. whether a grant stands, and whether it lists
 * the act, are for the caller to settle first
 *
 * @param of - the kind of stop, or the act
 * @param facts - the level, the ceiling and the two settings, as read for this act
 * @param alwaysOn - which release commands are always on, which a caller leaves to the build
 * @returns the answer. where more than one thing holds it, the one named is the level, then the ceiling, then the setting
 */
export function decideAutonomyRelease(
  of: AutonomyStopKind | AutonomyActKind, facts: LevelRuleFacts, alwaysOn = RELEASE_COMMANDS_ALWAYS_ON,
): AutonomyDecision {
  const handedOver = AT_MERGE_READY[of];
  if (handedOver === "never") return { state: "never" };
  if (facts.level !== "merge-ready" || handedOver === "held") return { state: "held", by: "level", level: facts.level };
  const hold = findCeilingHold(facts.ceiling) ?? findInterlockHold(of, facts, alwaysOn);
  return hold === null ? { state: "released" } : { state: "held", ...hold };
}

function findCeilingHold(ceiling: AutonomyCeiling): SettingHold | null {
  const held = { by: "setting", setting: "autonomy.ceiling" } as const;
  if (ceiling.state === "no-grant") return { ...held, cause: ceiling.cause, reason: ceiling.reason };
  return ceiling.level === "merge-ready" ? null : { ...held, cause: "chosen", value: ceiling.level };
}

function findInterlockHold(
  of: AutonomyStopKind | AutonomyActKind, { commitInterlock, pushInterlock }: LevelRuleFacts, alwaysOn: Readonly<Record<ReleaseOperation, boolean>>,
): SettingHold | null {
  if (of === "commit") return alwaysOn.commit ? findCommitHold(commitInterlock) : findInterimCommitHold(commitInterlock);
  // publication puts the branch before people, so what holds its push holds it too, pushed already or not
  if (of === "push" || of === "publish") return alwaysOn.push ? findPushHold(pushInterlock) : findInterimPushHold(pushInterlock);
  // neither setting covers the commit of a clean base merge, whose push goes by the line above
  return null;
}

/** what holds a commit: only a setting someone chose, or one that can't be used. a run's commits are task commits */
function findCommitHold(choice: GitConfigChoice<CommitInterlock>): SettingHold | null {
  return findChoiceHold(COMMIT_INTERLOCK_GIT_CONFIG_KEY, choice, ["on-task-approval", "on-workflow"]);
}

/** what holds a commit while `arc release commit` is not always on: a setting nobody chose too, since that command refuses there */
function findInterimCommitHold(choice: GitConfigChoice<CommitInterlock>): SettingHold | null {
  return choice.state === "absent" ? { by: "setting", setting: COMMIT_INTERLOCK_GIT_CONFIG_KEY, cause: "unset" } : findCommitHold(choice);
}

/** what holds a push: only a setting someone chose, or one that can't be used. `on-sync` releases what a sync sends, and no push of a run is one */
function findPushHold(choice: GitConfigChoice<PushInterlock>): SettingHold | null {
  return findChoiceHold(PUSH_INTERLOCK_GIT_CONFIG_KEY, choice, ["on-workflow"]);
}

/** what holds a push while `arc release push` is not always on: a setting nobody chose too, since that command refuses there */
function findInterimPushHold(choice: GitConfigChoice<PushInterlock>): SettingHold | null {
  return choice.state === "absent" ? { by: "setting", setting: PUSH_INTERLOCK_GIT_CONFIG_KEY, cause: "unset" } : findPushHold(choice);
}

function findChoiceHold<Value extends CommitInterlock | PushInterlock>(
  setting: SettingHold["setting"], choice: GitConfigChoice<Value>, releasing: readonly Value[],
): SettingHold | null {
  if (choice.state === "absent") return null;
  if (choice.state === "withheld") return { by: "setting", setting, cause: choice.cause, reason: choice.reason };
  return releasing.includes(choice.value) ? null : { by: "setting", setting, cause: "chosen", value: choice.value };
}

const NEXT_STOP: Readonly<Record<AutonomyCeilingLevel, string>> = { task: "the end of this step", "merge-ready": "the merge ask" };
const UNUSABLE = { invalid: "is not valid", empty: "is empty", unreadable: "can't be read" } as const;

/**
 * put a level in the words every surface shows: its name with its next stop, then what is held. a setting that can't be
 * used is named beside what it holds, and a lowered ceiling shows the level that applies
 *
 * @param facts - the level, the ceiling and the two settings, as read now
 * @param alwaysOn - which release commands are always on, which a caller leaves to the build
 * @returns one line, with no final period
 */
export function describeAutonomyLevel(facts: LevelRuleFacts, alwaysOn = RELEASE_COMMANDS_ALWAYS_ON): string {
  const going = decideAutonomyRelease("progress", facts, alwaysOn);
  if (going.state === "held") {
    if (going.by === "level") return nameLevel("task");
    return `${nameLevel("task")} · ${facts.level} autonomy held (${"reason" in going ? nameUnusable(going) : `${going.setting} is task`})`;
  }
  const held = ([["commits", "commit"], ["pushes", "push"]] as const).flatMap(([name, act]) => {
    const decision = decideAutonomyRelease(act, facts, alwaysOn);
    return decision.state === "held" && decision.by === "setting" ? [{ name, decision }] : [];
  });
  if (held.length === 0) return nameLevel(facts.level);
  const unusable = held.flatMap(({ decision }) => "reason" in decision ? [nameUnusable(decision)] : []);
  return `${nameLevel(facts.level)} · ${held.map(({ name }) => name).join(" and ")} held${unusable.length === 0 ? "" : ` (${unusable.join(", ")})`}`;
}

function nameLevel(level: AutonomyCeilingLevel): string { return `${level} autonomy (next stop: ${NEXT_STOP[level]})`; }

function nameUnusable({ setting, cause }: Extract<SettingHold, { reason: string }>): string { return `${setting} ${UNUSABLE[cause]}`; }
