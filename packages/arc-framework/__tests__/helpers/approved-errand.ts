/** an approved Errand's merge, at the host an approved design unit's merge uses */
import {
  ErrandMergeRequestSchema, mergeErrand, type ErrandMergeDependencies, type ErrandMergeResult,
} from "../../src/scripts/integration/errand-merge.js";
import { MergeLockTransitionRequestSchema } from "../../src/scripts/review-gate/merge-lock.js";
import { approvedUnit, digest, target, type Arranged } from "./approved-merge.js";

const claimId = "1234567890abcdef1234567890abcdef";
export const identity = { slug: "example", claimId, branch: target.headRef, generation: `errand-v1/example/${claimId}` };
export const again = ["arc", "errand", "merge", "example", "-", "--json"];

export type ErrandArranged = Omit<Arranged, "overrides" | "stackPosition"> & { overrides?: Partial<ErrandMergeDependencies> };

/**
 * an approved Errand at a host that lifts and holds its draft lock, and merges whatever it is asked to unless it refuses.
 * `unit` holds the host's own steps, which a case can put faults in.
 */
export function approvedErrand({ overrides = {}, ...arranged }: ErrandArranged = {}) {
  const unit = approvedUnit(arranged), { host, dependencies: at } = unit;
  const request = ErrandMergeRequestSchema.parse({ schemaVersion: 1, identity, approvedTarget: target, lane: "reviewed",
    mergeMethod: { method: arranged.method ?? "merge", policyFingerprint: digest("d") } });
  const dependencies: ErrandMergeDependencies = {
    readCurrentIdentity: async () => request.identity,
    readClosure: async () => undefined,
    readMerged: asked => at.readMerged(asked),
    refreshTarget: asked => at.refreshTarget(asked),
    observeChecks: asked => at.observeChecks(asked),
    resolveMergeMethod: (repository, baseRef) => at.resolveMergeMethod(repository, "non-delivery", baseRef),
    readFinalPlan: async (asked, answer) => {
      const final = await at.readFinalPlan(asked, answer);
      return final.status === "unavailable" ? final : { ...final, baseBranch: "main", headContainsBase: arranged.headContainsBase ?? undefined };
    },
    hostMerge: at.hostMerge,
    releaseLock: async asked => {
      const { state, diagnostics = [] } = await at.releaseLock(asked);
      return { state, diagnostics } as Awaited<ReturnType<ErrandMergeDependencies["releaseLock"]>>;
    },
    holdLock: asked => at.holdLock(asked),
    createLockRequest: async ({ repository, pullRequest, headSha }) => MergeLockTransitionRequestSchema.parse({ schemaVersion: 1,
      treeRoot: "/candidate", target: { repository, pullRequest, headSha }, vehicle: { kind: "errand", slug: identity.slug } }),
    mergePinned: (asked, method) => at.mergePinned(asked, method),
    ...overrides,
  };
  return { host, unit, request, dependencies, merge: () => mergeErrand(request, dependencies) };
}

/** the command a stop prints, with the input it reads and the text around it */
export function printed(result: ErrandMergeResult): { argv: readonly string[]; text: string; stdin?: unknown } {
  if (!("continuation" in result) || !("kind" in result.continuation) || result.continuation.kind !== "remedy") {
    throw new Error(`Expected a stop with a command, not ${JSON.stringify(result)}`);
  }
  return result.continuation.remedy;
}

/** the merge a remedy names after the lock's command: its arguments, and the input its shell line pipes in */
export function mergeAfterLock(text: string): { argv: string; stdin: unknown } {
  const [, input, argv] = /Then run `printf '%s\\n' '(.+)' \| (.+)`, even if the lock is refused\.$/su.exec(text) ?? [];
  if (input === undefined || argv === undefined) throw new Error(`Expected a merge command with its input in ${text}`);
  return { argv, stdin: JSON.parse(input.replaceAll(`'"'"'`, "'")) };
}
