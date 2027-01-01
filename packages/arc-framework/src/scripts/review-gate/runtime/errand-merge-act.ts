/** the reads behind an Errand's merge ask, in its merge command's own order, and what each answer says to do first */
import type { z } from "zod";
import type { BaseMovement } from "../../../lib/git/base-drift-types.js";
import type { Slug } from "../../../lib/kernel/schema/slug.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { checksAwaitArgv } from "../change-request-continuations.js";
import type { RequiredChecksObservationResult } from "../checks-await.js";
import { reviewContinuation, type ReviewContinuation } from "../core/review-continuation.js";
import { describeHostClearing } from "../host-clearing.js";
import type { HostHoldPorts } from "../host-hold.js";
import { readHostMergeInTime, type HostMergeOutcome } from "../host-merge-reading.js";
import type { HostMergeVerdict } from "../host-merge-verdict.js";
import { mergeMethodResolveArgv, type MergeMethod } from "../merge-method.js";
import type { StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import type { RequiredChecksObservationInput } from "../required-check.js";
import { waitsForBase, type ReviewClosure } from "../review-closure-schema.js";
import type { ErrandMergeNotReadySchema } from "../review-resolve-envelope.js";
import { resolveAgain } from "../review-resolve-continuations.js";
import { renderRemedyArgument } from "../../integration/spine-refusal.js";

/** the Errand's merge request as the act knows it, without the method its caller supplies */
export interface ErrandMergeDraft {
  schemaVersion: 1;
  identity: { slug: Slug; claimId: string; branch: string; generation: string };
  approvedTarget: { repository: string; pullRequest: number; baseRef: string; headRef: string; headSha: string };
  lane: "reviewed";
}

/** one base merge to start: by hand over a conflict, or a clean one with the rule and overlap that call for it */
type ErrandBaseMerge = { expectedBase: string } & ({ manual: true }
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
  baseMergeCommand(draft: ErrandMergeDraft, merge: ErrandBaseMerge): { argv: readonly string[]; stdin: object };
  readChecks(target: RequiredChecksObservationInput): Promise<RequiredChecksObservationResult>;
  openHostPorts(publishedHead: string): HostHoldPorts;
  /**
   * the merge by an approval given ahead, where the Errand's log may hold one for it, and null where a person has to be
   * asked. it reads the log as this clone holds it, and a log it can't read is one of those cases and never a failure.
   */
  mergeGivenAhead(draft: ErrandMergeDraft, workItem: OwnerIdentity): Promise<{ argv: readonly string[]; stdin: object } | null>;
}

/** one merge act: the request to ask again, and the merge it asks about */
export interface ErrandMergeAct {
  request: z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
  draft: ErrandMergeDraft;
  /** the Errand as the store names it, whose log is read */
  workItem: OwnerIdentity;
  /** the Errand's checkout, which a release of the lock reads its readiness from */
  treeRoot: string;
  method: MergeMethod;
  mergeLock: "draft" | "none";
}

type Without<Result, Member extends PropertyKey> = Result extends unknown ? Omit<Result, Member> : never;
type MergeNotReady = Without<z.infer<typeof ErrandMergeNotReadySchema>,
  "schemaVersion" | "mode" | "diagnostics" | "errandAct" | "headSha" | "reviewTerms" | "closure"> & { closure?: ReviewClosure };
type ClosedReview = { baseTipSha: string; closure: ReviewClosure };

/** an answer that lets no merge through yet */
type HeldMerge =
  | MergeNotReady
  | { state: "target-moved"; headSha: string; detail: string }
  | ({ state: "closure-open" } & ClosedReview);
type ReadyMerge = { state: "act-ready"; verdict: HostMergeVerdict; note?: string } & ClosedReview;
/** how a merge that nothing holds goes on: by an approval given ahead, or by the one to ask for */
type MergeStep = { nextAction: "merge-given" | "request-approval"; continuation: ReviewContinuation };

/** what the act answers, before the caller adds the Errand's own facts */
export type ErrandMergeActAnswer = HeldMerge | (ReadyMerge & MergeStep);

/** what the caller adds to a printed merge request before running it */
function mergeMethodSupply(baseRef: string, path: readonly string[]) {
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

function baseMerge({ draft, request }: ErrandMergeAct, reads: ErrandMergeActReads, detail: string,
  nextAction: keyof typeof BASE_MERGE_CORRECTIONS, merge: ErrandBaseMerge): ReviewContinuation {
  const { argv, stdin } = reads.baseMergeCommand(draft, merge);
  // the act comes before the ask, so the head this merge moves was never approved
  return reviewContinuation({ invariant: detail, correction: BASE_MERGE_CORRECTIONS[nextAction], argv,
    stdin: { ...stdin, beforeApproval: true, ...(!merge.manual && { mergeAct: request }) },
    supply: mergeMethodSupply(draft.approvedTarget.baseRef, ["request", "mergeMethod"]) });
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
  outcome: HostMergeOutcome): HeldMerge | ReadyMerge {
  const state = "merge-not-ready";
  const { approvedTarget: target } = act.draft;
  if (outcome.outcome === "target-moved") {
    return { state: "target-moved", headSha: outcome.difference === "head" ? outcome.actual : target.headSha, detail: outcome.detail };
  }
  const { verdict } = outcome;
  if (outcome.outcome === "reconcile") {
    const { detail } = outcome;
    const merge = { expectedBase: closed.baseTipSha, manual: false, plan: { rule: "base-currentness-required", movement } } as const;
    return { state, nextAction: "reconcile-base", reason: "base-reconcile-required", detail, ...closed, verdict,
      continuation: baseMerge(act, reads, detail, "reconcile-base", merge) };
  }
  // a step that waits for a base merge stays open where neither the plan nor the host calls for one
  if (closed.closure.blockers.length > 0) return { state: "closure-open", ...closed };
  if (outcome.outcome === "proceed") {
    return { state: "act-ready", ...closed, verdict, ...(outcome.note === undefined ? {} : { note: outcome.note }) };
  }
  const { detail, findings, unread, otherRules } = outcome;
  const evidence = { ...closed, verdict, findings, unread, otherRules };
  switch (outcome.outcome) {
    case "wait": return { state, nextAction: "await", reason: outcome.reason, detail, ...evidence,
      continuation: reviewContinuation({ invariant: detail, correction: "Wait on the merge", argv: checksAwaitArgv(target, { forMerge: true }) }),
      retry: recheck(act, "The wait has its result.") };
    case "retry": return { state, nextAction: "retry", reason: "host-pending", detail, ...evidence, continuation: recheck(act, detail) };
    case "stop": return answerStop(act, outcome, evidence);
  }
}

/** name the merge of this exact head. an approval given ahead is looked for only here, so no other answer pays for the read. */
async function nameMerge({ draft, workItem }: ErrandMergeAct, reads: ErrandMergeActReads): Promise<MergeStep> {
  const given = await reads.mergeGivenAhead(draft, workItem);
  if (given !== null) {
    return { nextAction: "merge-given", continuation: reviewContinuation({ ...given,
      invariant: "Review is closed for the merge of this head, the host allows it, and the Errand's log holds an approval given ahead for it.",
      correction: "The merge command pulls and checks everything again first. Run it" }) };
  }
  return { nextAction: "request-approval", continuation: reviewContinuation({
    invariant: "Review is closed for the merge of this head, and the host allows it.",
    correction: "With the Owner's approval, merge it", argv: ["arc", "errand", "merge", draft.identity.slug, "-", "--json"],
    stdin: draft, supply: mergeMethodSupply(draft.approvedTarget.baseRef, ["mergeMethod"]) }) };
}

async function readHost({ draft, method, mergeLock }: ErrandMergeAct, headContainsBase: boolean | null,
  reads: ErrandMergeActReads): Promise<HostMergeOutcome> {
  const { repository, pullRequest, headSha, baseRef } = draft.approvedTarget;
  const target = { repository, pullRequest, headSha };
  const checks = await reads.readChecks(target);
  return readHostMergeInTime({ target: { ...target, baseRef }, mergeLock, method, headContainsBase, lockLifted: false, checks },
    reads.openHostPorts(headSha));
}

/** a comparison, or a fix's owed read, that two merge bases stop: it can run only once that base is merged in */
function runsAfterBaseMerge(blocker: ReviewClosure["blockers"][number], comparison: ReviewClosure["comparison"]): boolean {
  return (blocker.kind === "code-comparison-unavailable" || blocker.kind === "code-fix-read-owed")
    && comparison?.kind === "could-not-run" && comparison.reason === "ambiguous-merge-base"
    && blocker.remedy === `${comparison.detail} ${comparison.recovery.remedy}`;
}

/** what review still owes before a base merge, or nothing where every open step waits for that merge */
export function openBeforeBaseMerge(closure: ReviewClosure): ReviewClosure | undefined {
  const { comparison } = closure;
  const blockers = closure.blockers.filter(blocker => !waitsForBase(blocker, comparison) && !runsAfterBaseMerge(blocker, comparison));
  return blockers.length === 0 ? undefined : { ...closure, blockers };
}

/**
 * read the plan, then review at that plan's base, then the host, and stop at the first that does not let the merge through.
 *
 * a clean base merge waits for the review too, all but the steps that wait for that merge. one over a conflict does not.
 */
export async function answerErrandMergeAct(act: ErrandMergeAct, reads: ErrandMergeActReads,
  readClosure: (baseTipSha: string) => Promise<ReviewClosure>): Promise<ErrandMergeActAnswer> {
  const plan = await reads.readPlan(act.draft);
  if (plan.state === "target-moved") return plan;
  const mergesCleanly = plan.state === "merge-base" && !plan.merge.manual;
  if (plan.state !== "proceed" && !mergesCleanly) return answerPlan(act, reads, plan);
  const baseTipSha = plan.state === "proceed" ? plan.baseTipSha : plan.merge.expectedBase;
  const closure = await readClosure(baseTipSha);
  const open = openBeforeBaseMerge(closure);
  if (open !== undefined) return { state: "closure-open", baseTipSha, closure: open };
  if (plan.state !== "proceed") return { ...answerPlan(act, reads, plan), closure };
  const answered = answerHost(act, reads, plan.movement, { baseTipSha, closure }, await readHost(act, plan.headContainsBase, reads));
  return answered.state === "act-ready" ? { ...answered, ...await nameMerge(act, reads) } : answered;
}
