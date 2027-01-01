/** what an Errand's merge act takes from the merge command, and what its result adds to its reading */
import { readConfigSettings } from "../lib/config/status-reader.js";
import { resolveIdentity } from "../lib/git/identity.js";
import { readErrandLog } from "../lib/merge-word/errand-log-read.js";
import { findStandingWord } from "../lib/merge-word/standing-word.js";
import type { OwnerIdentity } from "../lib/store/index.js";
import {
  describeBlockedErrandPlan, errandBaseReconcileCommand, finalPlanIsExact, type ErrandMergeFinalPlan,
} from "../scripts/integration/errand-merge.js";
import { createErrandMergeDependencies } from "../scripts/integration/errand-merge-composition.js";
import { mergeAgain } from "../scripts/integration/errand-merge-host.js";
import { GivenAheadMergeRequestSchema } from "../scripts/integration/errand-merge-word.js";
import { describeCheckpointReconciliation } from "../scripts/integration/checkpoint-reconciliation-detail.js";
import { IntegrationBindingChangedError } from "../scripts/integration/merge.js";
import { hostAdmissionRefusalCorrection } from "../scripts/review-gate/change-request.js";
import { hostedGhRunner, type HostedProcessRunner } from "../scripts/review-gate/hosted/gh-process.js";
import { createGhHostHoldPorts } from "../scripts/review-gate/hosts/github/host-hold-ports.js";
import { observeGhVehicleChecks } from "../scripts/review-gate/hosts/github/published-check-observation.js";
import type { ErrandMergeActReads, ErrandMergeDraft, ErrandMergePlan } from "../scripts/review-gate/runtime/errand-merge-act.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "../scripts/review-gate/runtime/invocation.js";
import { commandLine, type ReadingFacts } from "./command-result-reading.js";
import { createErrandMergeWordReads } from "./errand-merge-word-reads.js";

type AvailablePlan = Extract<ErrandMergeFinalPlan, { status: "available" }>;

/** say what the merge command would do with its final plan, short of sending the merge */
export function describeErrandMergePlan(final: ErrandMergeFinalPlan, target: ErrandMergeDraft["approvedTarget"]): ErrandMergePlan {
  if (final.status === "unavailable") {
    if (final.target !== null && final.target.headSha !== target.headSha) return movedPlan(final.target.headSha, final.detail);
    return { state: "retry", reason: "drift-observation-failed", baseTipSha: final.baseOid, detail: final.detail };
  }
  if (!finalPlanIsExact(final, target)) {
    return movedPlan(final.target.headSha, "The merge evidence no longer describes the pull request the request names.");
  }
  const { plan, observation: { movement }, baseOid: expectedBase } = final;
  if (plan.state === "proceed") return { state: "proceed", baseTipSha: expectedBase, movement, headContainsBase: final.headContainsBase ?? null };
  if (plan.state === "blocked") return describeBlockedPlan(final, plan);
  const detail = describeCheckpointReconciliation(plan.rule);
  return plan.nextAction === "reconcile-regenerable"
    ? { state: "merge-base", detail, merge: { expectedBase, manual: true },
      kind: { nextAction: "reconcile-regenerable", reason: "regenerable-reconcile-required" } }
    : { state: "merge-base", detail, merge: { expectedBase, manual: false, plan: { rule: plan.rule, movement } },
      kind: { nextAction: "reconcile-base", reason: "base-reconcile-required" } };
}

function movedPlan(headSha: string, detail: string): ErrandMergePlan {
  return { state: "target-moved", headSha, detail };
}

function describeBlockedPlan({ baseOid, observation }: AvailablePlan, plan: Extract<AvailablePlan["plan"], { state: "blocked" }>): ErrandMergePlan {
  const detail = describeBlockedErrandPlan(plan);
  switch (plan.reason) {
    case "unsafe-reconcile":
    case "host-pending":
      return { state: "retry", reason: plan.reason, baseTipSha: baseOid, detail };
    case "host-refused":
      return { state: "stop", reason: plan.reason, baseTipSha: baseOid, detail,
        correction: `${hostAdmissionRefusalCorrection(observation.admission) ?? "Resolve the refusal"}.` };
    case "base-unrelated":
      return { state: "stop", reason: plan.reason, baseTipSha: baseOid, detail, correction: "Repair the base or merge evidence." };
    case "conflict":
      return { state: "merge-base", detail: plan.paths === undefined ? detail : `${detail} Conflicting files: ${plan.paths.join(", ")}.`,
        merge: { expectedBase: baseOid, manual: true }, kind: { nextAction: "stop", reason: "substantive-conflict" } };
  }
}

type ActCheckout = ReviewInvocationInput & ReviewInvocationContext;

/**
 * whether the Errand's log, as this clone holds it, may have an approval given ahead for this merge. a log that can't be
 * read whole still says yes where nothing it shows rules the approval out, since the merge command then names the repair.
 */
async function mayGoByApproval({ cwd, exec, store, reads }: ActCheckout, { identity: errand, approvedTarget: target }: ErrandMergeDraft,
  workItem: OwnerIdentity): Promise<boolean> {
  try {
    const identity = await (reads?.identity() ?? resolveIdentity({ exec }));
    if (identity === null) return false;
    // the command's own store pulls an ended item's history to read it, and the live one never does
    const { log } = createErrandMergeWordReads({ cwd, exec, identity, store: reads?.live ?? store });
    const { clone, content, observed } = await log({ ...errand, workItem });
    const answer = findStandingWord({ log: readErrandLog(content), conflicted: (observed.expected?.conflicts ?? []).length > 0, clone,
      merge: { head: target.headSha, branch: target.headRef, base: target.baseRef } });
    return answer.status === "stands" || answer.status === "no-verdict" && answer.possible !== null;
  } catch {
    // the person can always be asked, so a log that can't be reached never holds up the act
    return false;
  }
}

/** bind the merge command's plan, its base merge and its merge by an approval given ahead, and the host's reads, to one checkout */
export function createErrandMergeActReads(input: ActCheckout, runner: HostedProcessRunner = hostedGhRunner): ErrandMergeActReads {
  const { cwd, exec, store, reads, projectId } = input;
  return {
    readPlan: async ({ identity: { slug }, approvedTarget }) => {
      try {
        const identity = await (reads?.identity() ?? resolveIdentity({ exec }));
        // the merge command refuses without one, so no plan of its own exists to answer from
        if (identity === null) throw new Error("No ARC identity is configured.");
        const merge = createErrandMergeDependencies({ cwd, exec, store, reads, projectId, identity, slug, hostedRunner: runner });
        return describeErrandMergePlan(await merge.readFinalPlan(approvedTarget), approvedTarget);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return error instanceof IntegrationBindingChangedError ? movedPlan(approvedTarget.headSha, detail)
          : { state: "retry", reason: "drift-observation-failed", baseTipSha: null, detail };
      }
    },
    baseMergeCommand: (draft, merge) => errandBaseReconcileCommand(draft, merge.expectedBase, merge.manual, merge.manual ? undefined : merge.plan),
    readChecks: target => observeGhVehicleChecks({ target, runner, delivery: false,
      readSettings: async () => (await readConfigSettings(cwd)).settings }),
    openHostPorts: publishedHead => createGhHostHoldPorts(runner, publishedHead),
    mergeGivenAhead: async (draft, workItem) => await mayGoByApproval(input, draft, workItem)
      ? mergeAgain({ submitted: GivenAheadMergeRequestSchema.parse({ ...draft, kind: "given-ahead" }) }) : null,
  };
}

/** the host's answer on an Errand's merge, any note on its checks, and the release offered where a review is missing */
export const errandMergeActFacts: ReadingFacts = ({ verdict, note, release }) => {
  const offered = release as (Parameters<typeof commandLine>[0] & { choiceCondition?: string }) | undefined;
  return [
    ...(typeof verdict === "string" ? [`Host verdict: ${verdict}`] : []),
    ...(typeof note === "string" ? [`Note: ${note}`] : []),
    ...(offered === undefined ? [] : [`Choice: ${offered.choiceCondition ?? ""}`, `Release: ${commandLine(offered)}`]),
  ];
};
