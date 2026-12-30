/** what a refused merge lock shows, and what a merge says where it could not put the lock back */

import { commandLine, spineRemedy } from "../integration/spine-refusal.js";
import type { MergeLockTransitionRequest } from "./merge-lock.js";

/** what a lock's refusal reports, its reason first */
export type LockDiagnostics = readonly { readonly code: string; readonly message: string }[];

/** the codes that show another head, or another pull request, repository or branch; every other code names a failure */
const SHOWN_CHANGES: ReadonlyMap<string, "head" | "target"> = new Map([
  ["stale-head", "head"], ["release-not-reverted", "head"],
  ["repository-mismatch", "target"], ["pull-request-mismatch", "target"], ["vehicle-branch-mismatch", "target"],
]);

/** the pull requests no lock can be put back on */
const OUT_OF_REACH: ReadonlySet<string> = new Set(["pull-request-closed", "repository-mismatch", "pull-request-mismatch"]);

const MAY_BE_UNLOCKED = "The pull request may still be unlocked.";

/** the part of the approved target a lock's refusal shows has changed, or null where it shows only a failure */
export function lockRefusalChange(diagnostics: LockDiagnostics = []): "head" | "target" | null {
  return diagnostics.map(({ code }) => SHOWN_CHANGES.get(code)).find(change => change !== undefined) ?? null;
}

/** whether a lock was refused because its pull request is closed or no longer there */
export function lockIsOutOfReach(diagnostics: LockDiagnostics = []): boolean {
  return diagnostics.some(({ code }) => OUT_OF_REACH.has(code));
}

/** say why a lock was refused, in the lock's own words */
export function describeLockRefusal(diagnostics: LockDiagnostics = []): string {
  return diagnostics.map(({ message }) => message).join(" ") || "The merge lock was refused.";
}

/** say that a pull request may be unlocked, why it could not be locked again and what had stopped the merge before that */
export function describeLockLeftOff({ failure, followed }: { failure: string; followed: string }): string {
  return `${MAY_BE_UNLOCKED} Locking it again failed: ${failure} What stopped the merge before that: ${followed}`;
}

/**
 * the lock's own command, with the merge to run after it. the lock can be refused where the head moved, which only the
 * merge settles.
 *
 * @param mergeInput - what the merge command reads on standard input, where it reads its request there
 */
export function lockAgainRemedy(request: MergeLockTransitionRequest, mergeArgv: readonly string[], mergeInput?: unknown) {
  const remedy = spineRemedy(MAY_BE_UNLOCKED, "Lock it again", ["arc", "merge", "lock", "hold", "-"], request);
  return { ...remedy, text: `${remedy.text} Then run \`${commandLine({ argv: mergeArgv, stdin: mergeInput })}\`, even if the lock is refused.` };
}
