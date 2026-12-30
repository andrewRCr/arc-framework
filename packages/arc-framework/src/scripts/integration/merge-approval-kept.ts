/** what an attempt leaves where it failed and nothing the approval covers changed: the same merge to send again, with its lock back */

import {
  describeLockLeftOff, describeLockRefusal, lockAgainRemedy, lockIsOutOfReach,
} from "../review-gate/merge-lock-refusal.js";
import { IntegrationBindingChangedError } from "./binding-changed.js";
import type { IntegrationFinalPlan, IntegrationMergeDependencies, IntegrationMergeInvalidationReason, IntegrationMergeRequest,
  IntegrationMergeTarget } from "./merge.js";
import { resultFrame, sendAgainArgv } from "./merge-host.js";
import { spineRemedy, type SpineRemedy } from "./spine-refusal.js";

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim() || "It gave no detail.";

function sendAgainRemedy(request: IntegrationMergeRequest): SpineRemedy {
  return spineRemedy("The approval still covers this merge.", "Clear what failed, then re-run the merge", sendAgainArgv(request));
}

/** the result for a step that failed without showing a change */
export function describeFailedAttempt(request: IntegrationMergeRequest, failed: { detail: string; coordinates: object;
  payload?: Record<string, unknown> }) {
  const { detail, coordinates, payload } = failed;
  return { ...resultFrame(request), state: "blocked", nextAction: "retry", reason: "operation-failed", detail, coordinates,
    remedy: sendAgainRemedy(request), payload: { ...payload, checkpointHandle: request.checkpointHandle, detail } };
}

/** why a final plan says nothing of the merge, where a read failed or two reads disagree, or null where it does say */
export function unreadPlanDetail(final: IntegrationFinalPlan): string | null {
  if (final.status === "unavailable") return final.detail;
  if (final.plan.state !== "blocked" || final.plan.reason !== "unsafe-reconcile") return null;
  return final.plan.detail ?? "The base and the head could not be compared.";
}

/** the approved pull request at the head last read, since its lock never goes back on another one */
export function lastReadTarget(approved: IntegrationMergeTarget, observed: IntegrationMergeTarget | null): IntegrationMergeTarget {
  const same = observed !== null && observed.repository.toLowerCase() === approved.repository.toLowerCase()
    && observed.pullRequest === approved.pullRequest;
  return same ? { ...approved, headSha: observed.headSha } : approved;
}

type LockPorts = Pick<IntegrationMergeDependencies, "refreshTarget" | "holdLock" | "createLockRequest" | "hostMerge">;

/** whether the project keeps no lock, so none can be left off; a setting that cannot be read leaves that open */
async function keepsNoLock({ hostMerge }: LockPorts): Promise<boolean> {
  return await hostMerge.readMergeLock().catch(() => null) === "none";
}

/** the pull request at the head it has now, or as last read with what failed where that could not be read */
async function readForLock(dependencies: LockPorts, lastRead: IntegrationMergeTarget): Promise<{ target: IntegrationMergeTarget; failure?: string }> {
  try {
    return { target: await dependencies.refreshTarget(lastRead) };
  } catch (error) {
    // a pull request that was retargeted can still be locked, while a failed read says nothing of where its head is
    return error instanceof IntegrationBindingChangedError || await keepsNoLock(dependencies) ? { target: lastRead }
      : { target: lastRead, failure: messageOf(error) };
  }
}

/** hold the lock, and say what failed where it may still be off */
async function holdAgain(dependencies: LockPorts, target: IntegrationMergeTarget): Promise<string | undefined> {
  try {
    const { state, diagnostics } = await dependencies.holdLock(target);
    // a lock out of reach stays so however often the merge is sent, so it must not hide what else the attempt found
    return state === "held" || state === "no-lock" || lockIsOutOfReach(diagnostics) ? undefined : describeLockRefusal(diagnostics);
  } catch (error) {
    return messageOf(error);
  }
}

/**
 * put the draft lock back after an attempt that stopped
 *
 * @param attempt - the merge request, with the ports it runs on
 * @param stopped - what stopped the attempt, with the coordinates its result names and the pull request as last read
 * @returns the result where the lock may still be off, or nothing where it is back or there is none to put back
 */
export async function relockAfterAttempt({ request, dependencies }: { request: IntegrationMergeRequest; dependencies: LockPorts },
  stopped: { reason: IntegrationMergeInvalidationReason; followed: string; coordinates: object; lastRead: IntegrationMergeTarget }) {
  const { target, failure: unread } = await readForLock(dependencies, stopped.lastRead);
  // without the lock's request only the merge can be named, and it puts the lock back wherever it stops again
  const lockRequest = await dependencies.createLockRequest(target).catch(() => null);
  const failure = unread ?? await holdAgain(dependencies, target);
  if (failure === undefined) return undefined;
  const detail = describeLockLeftOff({ failure, followed: stopped.followed }).slice(0, 4_096);
  return { ...resultFrame(request), state: "blocked", nextAction: "retry", reason: lockRequest === null ? "operation-failed" : "relock-failed",
    detail, coordinates: stopped.coordinates,
    remedy: lockRequest === null ? sendAgainRemedy(request) : lockAgainRemedy(lockRequest, sendAgainArgv(request)),
    payload: { checkpointHandle: request.checkpointHandle, invalidationReason: stopped.reason, detail } };
}
