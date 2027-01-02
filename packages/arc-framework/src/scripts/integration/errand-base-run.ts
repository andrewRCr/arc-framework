/** the run an Errand's base merge is part of: what it checks and logs before the merge, and the stop it makes at a conflict */
import { checkAutonomyAct, enterAutonomyAct, type ActAdmission } from "../../lib/autonomy/act-check.js";
import type { LoggedAct, PublishAct } from "../../lib/autonomy/act-decision.js";
import { readLevelFacts } from "../../lib/autonomy/level-facts.js";
import { decideAutonomyRelease } from "../../lib/autonomy/level-rule.js";
import { shorten } from "../../lib/autonomy/stop-report.js";
import type { PushInterlock } from "../../lib/config/resolved-settings.js";
import { parseAutonomyLog } from "../../lib/store/kinds/autonomy-log/index.js";
import type { BaseMergeResult } from "../base/merge.js";
import type { ReconcilePlan } from "../base/reconcile-measure.js";
import type { ReviewBreakOut } from "../review-gate/core/run-fields.js";
import { ReviewRunRefusalError } from "../review-gate/runtime/review-act.js";
import type { ReviewRun } from "../review-gate/runtime/review-run.js";
import { isRunning, logBreakOut } from "../review-gate/runtime/run-step-log.js";
import type { IntegrationMergeTarget } from "./merge.js";

type BaseMergeAct = Extract<LoggedAct, { readonly kind: "base-merge" }>;
type Conflict = Extract<BaseMergeResult, { state: "conflict" }>;
type PushTarget = Pick<IntegrationMergeTarget, "repository" | "baseRef" | "headSha">;

/** one base merge as its command was asked for it */
export interface AskedBaseMerge {
  readonly expectedBase: string;
  readonly head: string;
  /** the plan that called for the merge, which holds the overlap it met */
  readonly plan: ReconcilePlan | undefined;
  /** the generation that came with the request, or undefined where none did */
  readonly generation: string | undefined;
  /** the command whose result named the merge */
  readonly namedBy: string;
}

/**
 * check a base merge before anything is merged
 * @returns the admission to log it from, or null where no store holds a run
 * @throws the run's refusal, which names the boundary to ask
 */
export async function checkBaseMerge(run: ReviewRun | null, { expectedBase, head, plan, generation, namedBy }: AskedBaseMerge): Promise<ActAdmission<BaseMergeAct> | null> {
  if (run === null) return null;
  const act: BaseMergeAct = { kind: "base-merge", target: { baseCommit: expectedBase, head }, movement: plan?.movement ?? "unknown" };
  const checked = await checkAutonomyAct(run.input, { act, namedBy, generation: generation ?? null, approval: null });
  if (checked.outcome === "refused") throw new ReviewRunRefusalError(checked);
  return checked;
}

/** log a checked base merge, which its caller makes only once this is done. one on a person's own word is not logged */
export async function enterBaseMerge(run: ReviewRun | null, admission: ActAdmission<BaseMergeAct> | null): Promise<void> {
  if (run === null || admission === null) return;
  const entered = await enterAutonomyAct({ admission }, { store: run.store, provenance: { verb: "errand", lifecycleAction: "merge" }, now: () => new Date(), random: Math.random });
  if (entered.outcome === "refused") throw new ReviewRunRefusalError(entered);
}

/** stop the run at a conflict, with the merge still in progress. nothing is logged where no grant is in force here */
export async function stopAtConflict(run: ReviewRun | null, { expectedBase, expectedHead, conflictedPaths = [] }: Conflict): Promise<ReviewBreakOut | undefined> {
  if (!isRunning(run)) return undefined;
  return logBreakOut(run, {
    found: `The base at ${shorten(expectedBase)} conflicts with this change at ${shorten(expectedHead)} in ${namePaths(conflictedPaths)}. The merge is in progress in this checkout and is not committed.`,
    recommendation: "Resolve the conflict by hand here, and commit the merge only as the resolution you approve. The session shows you that resolution with this, and each alternative it set aside.",
  });
}

const MOST_PATHS = 12;
function namePaths(paths: readonly string[]): string {
  const more = paths.length - MOST_PATHS;
  return `${paths.length === 1 ? "one file" : `${paths.length} files`}: ${paths.slice(0, MOST_PATHS).join(", ")}${more > 0 ? `, and ${more} more that git status lists` : ""}`;
}

/**
 * whether the push of a resolution waits for a person. while a grant is in force here its level decides, as for every push of a run
 * @param pushInterlock - the setting in effect, which decides alone where no grant is
 */
export async function holdsPush(run: ReviewRun | null | undefined, pushInterlock: PushInterlock): Promise<boolean> {
  if (!isRunning(run)) return pushInterlock !== "on-workflow";
  return decideAutonomyRelease("push", await readLevelFacts(run.input, run.standing.state)).state !== "released";
}

/**
 * check the push of a resolution as the publication it is, before its command is given to anyone. the change request is open
 * already, so nothing else looks at the run between the resolution and its push. while a grant is in force here `holdsPush`
 * decides instead, and an Errand that never had a grant costs no more than the reading it has
 * @param to - the change request it goes to, and the resolution's own commit
 * @throws the run's refusal, which names the boundary to ask
 */
export async function checkPush(run: ReviewRun | null | undefined, { repository, baseRef, headSha }: PushTarget): Promise<void> {
  if (run == null || run.standing.release !== null) return;
  const act: PublishAct = { kind: "publish", target: { repository, base: baseRef, head: headSha } };
  const checked = await checkAutonomyAct(run.input, { act, namedBy: "arc errand merge", generation: null, approval: null });
  if (checked.outcome === "refused") throw new ReviewRunRefusalError(checked);
}

/** whether a stop has its answer, whatever that answer was and whatever has become of the grant since */
export function isAnswered(run: ReviewRun | null, stop: string): boolean {
  return parseAutonomyLog(run?.standing.records.log?.content ?? null).entries.some(entry => entry.type === "answer" && entry.to === stop);
}

/**
 * stop the run at a conflict that was met before the run was given, so that no record names a stop for it. a stop that waits
 * already holds the run, and this one is made once that has its answer
 */
export async function metBeforeRun(run: ReviewRun | null, { expectedBase, conflictedPaths, head }: { readonly expectedBase: string; readonly conflictedPaths: readonly string[]; readonly head: string }):
Promise<ReviewBreakOut | undefined> {
  if (!isRunning(run)) return undefined;
  return logBreakOut(run, { found: `This change met a conflict with the base at ${shorten(expectedBase)} before its run was given, in ${namePaths(conflictedPaths)}. The checkout is at ${shorten(head)}.`,
    recommendation: "Go on with the resolution by hand as you approve it. The session shows you that resolution with this, and each alternative it set aside." });
}
