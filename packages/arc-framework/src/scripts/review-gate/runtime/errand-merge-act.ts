/** the reads behind an Errand's merge ask, in its merge command's own order, and what each answer says to do first */
import type { z } from "zod";
import type { BaseMovement } from "../../../lib/git/base-drift-types.js";
import type { Slug } from "../../../lib/kernel/schema/slug.js";
import { checksAwaitArgv } from "../change-request-continuations.js";
import type { RequiredChecksObservationResult } from "../checks-await.js";
import { reviewContinuation, type ReviewContinuation } from "../core/review-continuation.js";
import { describeHostClearing } from "../host-clearing.js";
import type { HostHoldPorts } from "../host-hold.js";
import { readHostMerge, type HostMergeOutcome } from "../host-merge-reading.js";
import type { HostMergeVerdict } from "../host-merge-verdict.js";
import { mergeMethodResolveArgv, type MergeMethod } from "../merge-method.js";
import type { StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import type { RequiredChecksObservationInput } from "../required-check.js";
import type { ReviewClosure } from "../review-closure-schema.js";
import type { ErrandMergeNotReadySchema } from "../review-resolve-envelope.js";
import { resolveAgain } from "../review-resolve-continuations.js";
import { renderRemedyArgument } from "../../integration/spine-refusal.js";

const HOST_READ_TIMEOUT_MS = 60_000;

/** the Errand's merge request as the act knows it, without the method its caller supplies */
export interface ErrandMergeDraft {
  schemaVersion: 1;
  identity: { slug: Slug; claimId: string; branch: string; generation: string };
  approvedTarget: { repository: string; pullRequest: number; baseRef: string; headRef: string; headSha: string };
  lane: "reviewed";
}

/** one base merge to start: by hand over a conflict, or a clean one with the rule and overlap that call for it */
export type ErrandBaseMerge = { expectedBase: string } & ({ manual: true }
  | { manual: false; plan: { rule: "ambiguous-merge-base" | "base-currentness-required" | "overlapping"; movement: BaseMovement } });

/** the final plan `arc errand merge` would act on, as far as the act has to tell its answers apart */
export type ErrandMergePlan =
  | { state: "proceed"; baseTipSha: string; movement: BaseMovement; headContainsBase: boolean | null }
  | { state: "target-moved"; headSha: string; detail: string }
  | { state: "retry"; reason: "drift-observation-failed" | "unsafe-reconcile" | "host-pending"; baseTipSha: string | null; detail: string }
  | { state: "stop"; reason: "host-refused" | "base-unrelated"; baseTipSha: string; detail: string; correction: string }
  | { state: "merge-base"; detail: string; merge: ErrandBaseMerge;
    kind: { nextAction: "stop"; reason: "substantive-conflict" } | { nextAction: "reconcile-base"; reason: "base-reconcile-required" }
      | { nextAction: "reconcile-regenerable"; reason: "regenerable-reconcile-required" } };

/** the merge command's own reads and command, which the caller passes in because that command imports this side */
export interface ErrandMergeActReads {
  readPlan(draft: ErrandMergeDraft): Promise<ErrandMergePlan>;
  baseMergeCommand(draft: ErrandMergeDraft, merge: ErrandBaseMerge): { argv: readonly string[]; stdin: unknown };
  readChecks(target: RequiredChecksObservationInput): Promise<RequiredChecksObservationResult>;
  openHostPorts(publishedHead: string): HostHoldPorts;
}

/** one merge act: the request to ask again, and the merge it asks about */
export interface ErrandMergeAct {
  request: z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
  draft: ErrandMergeDraft;
  /** the Errand's checkout, which a release of the lock reads its readiness from */
  treeRoot: string;
  method: MergeMethod;
  mergeLock: "draft" | "none";
}

type Without<Result, Member extends PropertyKey> = Result extends unknown ? Omit<Result, Member> : never;
type MergeNotReady = Without<z.infer<typeof ErrandMergeNotReadySchema>,
  "schemaVersion" | "mode" | "diagnostics" | "errandAct" | "headSha" | "reviewTerms" | "closure"> & { closure?: ReviewClosure };
type ClosedReview = { baseTipSha: string; closure: ReviewClosure };

/** what the act answers, before the caller adds the Errand's own facts */
export type ErrandMergeActAnswer =
  | MergeNotReady
  | { state: "target-moved"; headSha: string; detail: string }
  | ({ state: "closure-open" } & ClosedReview)
  | ({ state: "act-ready"; verdict: HostMergeVerdict; note?: string } & ClosedReview);

/** what the caller adds to a printed merge request before running it */
export function mergeMethodSupply(baseRef: string, path: readonly string[]) {
  const resolver = mergeMethodResolveArgv("non-delivery", baseRef).map(renderRemedyArgument).join(" ");
  return [{ path: [...path], detail: `The method and policyFingerprint that \`${resolver}\` returns as validated.` }];
}

function recheck({ request }: ErrandMergeAct, detail: string, correction?: string): ReviewContinuation {
  return resolveAgain(detail, correction === undefined ? "Recheck the act" : `${correction} To check again, resolve the act again`, request);
}

const BASE_MERGE_CORRECTIONS = {
  stop: "Start the merge in the Errand's checkout and resolve the conflict by hand",
  "reconcile-regenerable": "Start the merge in the Errand's checkout and regenerate the conflicted files",
  "reconcile-base": "Merge the base into the Errand's branch",
} as const;

function baseMerge({ draft }: ErrandMergeAct, reads: ErrandMergeActReads, detail: string,
  nextAction: keyof typeof BASE_MERGE_CORRECTIONS, merge: ErrandBaseMerge): ReviewContinuation {
  return reviewContinuation({ invariant: detail, correction: BASE_MERGE_CORRECTIONS[nextAction],
    ...reads.baseMergeCommand(draft, merge), supply: mergeMethodSupply(draft.approvedTarget.baseRef, ["request", "mergeMethod"]) });
}

/** the answer of a plan the merge command would not send the merge on */
function answerPlan(act: ErrandMergeAct, reads: ErrandMergeActReads,
  plan: Exclude<ErrandMergePlan, { state: "proceed" | "target-moved" }>): MergeNotReady {
  const { detail } = plan;
  const state = "merge-not-ready";
  switch (plan.state) {
    case "retry": {
      const { reason, baseTipSha } = plan;
      return { state, nextAction: "retry", reason, detail, ...(baseTipSha === null ? {} : { baseTipSha }), continuation: recheck(act, detail) };
    }
    case "stop": {
      const { reason, baseTipSha, correction } = plan;
      return { state, nextAction: "stop", reason, detail, baseTipSha, continuation: recheck(act, detail, correction) };
    }
    case "merge-base": {
      const { kind, merge } = plan;
      return { state, ...kind, detail, baseTipSha: merge.expectedBase, continuation: baseMerge(act, reads, detail, kind.nextAction, merge) };
    }
  }
}

type HostStop = Extract<HostMergeOutcome, { outcome: "stop" }>;

/** the release alone, which leaves the merge unapproved: a reviewer can be asked once the draft lock is off */
function releaseOnly({ draft, treeRoot }: ErrandMergeAct): ReviewContinuation {
  const { identity: { slug }, approvedTarget: { repository, pullRequest, headSha } } = draft;
  return {
    ...reviewContinuation({ invariant: "Lifting the draft lock lets a reviewer be asked, and approves no merge.",
      correction: "On the approver's direction, lift it", argv: ["arc", "merge", "lock", "release", "-"],
      stdin: { schemaVersion: 1, treeRoot, target: { repository, pullRequest, headSha }, vehicle: { kind: "errand", slug } } }),
    choiceCondition: "If the approver directs ARC to lift the draft lock, so that a reviewer can be asked.",
  };
}

function answerStop(act: ErrandMergeAct, { reason, detail, ...outcome }: HostStop, evidence: ClosedReview & HostEvidence): MergeNotReady {
  const missingReview = outcome.findings.some(({ kind }) => kind === "review-required");
  const { mergeLock } = act;
  const [correction] = describeHostClearing({ outcome: { reason, findings: outcome.findings }, mergeLock, workItem: "errand" });
  return { state: "merge-not-ready", nextAction: "stop", reason, detail, ...evidence, continuation: recheck(act, detail, correction),
    ...(missingReview && mergeLock === "draft" ? { release: releaseOnly(act) } : {}) };
}

type HostEvidence = Pick<HostStop, "verdict" | "findings" | "unread" | "otherRules">;

/** the answer of the host, which was asked last */
function answerHost(act: ErrandMergeAct, reads: ErrandMergeActReads, movement: BaseMovement, closed: ClosedReview,
  outcome: HostMergeOutcome): ErrandMergeActAnswer {
  const state = "merge-not-ready";
  const { approvedTarget: target } = act.draft;
  if (outcome.outcome === "target-moved") {
    return { state: "target-moved", headSha: outcome.difference === "head" ? outcome.actual : target.headSha, detail: outcome.detail };
  }
  const { verdict } = outcome;
  if (outcome.outcome === "proceed") {
    return { state: "act-ready", ...closed, verdict, ...(outcome.note === undefined ? {} : { note: outcome.note }) };
  }
  const { detail } = outcome;
  if (outcome.outcome === "reconcile") {
    const merge = { expectedBase: closed.baseTipSha, manual: false, plan: { rule: "base-currentness-required", movement } } as const;
    return { state, nextAction: "reconcile-base", reason: "base-reconcile-required", detail, ...closed, verdict,
      continuation: baseMerge(act, reads, detail, "reconcile-base", merge) };
  }
  const { findings, unread, otherRules } = outcome;
  const evidence = { ...closed, verdict, findings, unread, otherRules };
  switch (outcome.outcome) {
    case "wait": return { state, nextAction: "await", reason: outcome.reason, detail, ...evidence,
      continuation: reviewContinuation({ invariant: detail, correction: "Wait on the merge", argv: checksAwaitArgv(target, { forMerge: true }) }),
      retry: recheck(act, "The wait has its result.") };
    case "retry": return { state, nextAction: "retry", reason: "host-pending", detail, ...evidence, continuation: recheck(act, detail) };
    case "stop": return answerStop(act, outcome, evidence);
  }
}

async function readHost({ draft, method, mergeLock }: ErrandMergeAct, headContainsBase: boolean | null,
  reads: ErrandMergeActReads): Promise<HostMergeOutcome> {
  const { repository, pullRequest, headSha, baseRef } = draft.approvedTarget;
  const target = { repository, pullRequest, headSha };
  const checks = await reads.readChecks(target);
  const signal = AbortSignal.timeout(HOST_READ_TIMEOUT_MS);
  try {
    return await readHostMerge({ target: { ...target, baseRef }, mergeLock, method, headContainsBase, lockLifted: false, checks },
      reads.openHostPorts(headSha), signal);
  } catch (error) {
    if (!signal.aborted) throw error;
    return { outcome: "retry", verdict: "pending", findings: [], unread: [], otherRules: [], detail: "The host did not answer in time." };
  }
}

/** read the plan, then review at that plan's base, then the host, and stop at the first that does not let the merge through */
export async function answerErrandMergeAct(act: ErrandMergeAct, reads: ErrandMergeActReads,
  readClosure: (baseTipSha: string) => Promise<ReviewClosure>): Promise<ErrandMergeActAnswer> {
  const plan = await reads.readPlan(act.draft);
  if (plan.state === "target-moved") return plan;
  if (plan.state !== "proceed") return answerPlan(act, reads, plan);
  const { baseTipSha, movement, headContainsBase } = plan;
  const closed = { baseTipSha, closure: await readClosure(baseTipSha) };
  if (closed.closure.blockers.length > 0) return { state: "closure-open", ...closed };
  return answerHost(act, reads, movement, closed, await readHost(act, headContainsBase, reads));
}
