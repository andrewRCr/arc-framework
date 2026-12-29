/** Compose stored pass judgments and the existing per-call lane invocation before pure policy runs. */
import { projectAdditionalPassBasis } from "./review-additional-pass.js";
import { requireNativeReviewDecisionReferences } from "./review-grant-references.js";
import { omitSpentReviewCeilingOverride } from "./review-ceiling-override.js";
import type { CanonicalDigest } from "../../../lib/kernel/index.js";
import type { NativeOwnerAcceptedReviewTerminus } from "./review-terminus.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { LaneProgressProjection } from "../lane-progress.js";
import type { ReviewLaneJudgment, ReviewPolicyCommandRequest, ReviewPolicyBoundRequest } from "./review-policy-driver.js";
import type { CandidateRead, PrePublicationCompositionDependencies, PrePublicationGrantContext, ReviewLane, ReviewPolicyTarget } from "./pre-publication-contract.js";

/** Derive the exact grant subject and effective count from the lane's prepared repository facts. */
export function prePublicationGrantContext(input: {
  candidate: Extract<CandidateRead, { status: "current" }>; lane: ReviewLane; lineage?: LaneSubjectLineage;
  policyTarget: ReviewPolicyTarget; exactTarget: ReviewTarget | null; progress: LaneProgressProjection;
}): PrePublicationGrantContext {
  const { candidate, lane, policyTarget, exactTarget, progress } = input;
  const lineage = input.lineage ?? { kind: "candidate" as const, candidateId: candidate.candidateId };
  return { repositoryId: exactTarget?.repositoryId, lane, policyTarget,
    completedPasses: progress.status === "recorded" ? progress.completedPasses : 0,
    subject: { lineage, headSha: policyTarget.headSha,
      subjectDigest: lineage.kind === "candidate" ? candidate.subjectDigest : exactTarget?.targetId ?? null } };
}

/** Bind native grants to their actual Candidate subject or review target without changing caller routing inputs. */
export async function composePrePublicationLaneJudgment(input: {
  candidate: Extract<CandidateRead, { status: "current" }>; lane: ReviewLane; lineage?: LaneSubjectLineage;
  policyTarget: ReviewPolicyTarget; exactTarget: ReviewTarget | null; progress: LaneProgressProjection;
  judgment?: ReviewLaneJudgment; dependencies: PrePublicationCompositionDependencies;
}): Promise<{
  completedPasses: number; currentLineage: LaneSubjectLineage; judgment?: ReviewLaneJudgment;
  invocation: ReviewLaneJudgment["invocation"]; terminus?: NativeOwnerAcceptedReviewTerminus;
  extraPassAuthority: Pick<ReviewPolicyCommandRequest, "ceilingOverride" | "additionalPassAuthorization">;
}> {
  const { candidate, lane, policyTarget, dependencies } = input;
  const context = prePublicationGrantContext(input);
  const { completedPasses, subject } = context;
  const currentLineage = subject.lineage;
  const terminus = await resolveLaneTerminus(candidate, subject, dependencies);
  const judgment = dependencies.resolveExtraPassJudgment === undefined ? input.judgment
    : await dependencies.resolveExtraPassJudgment({ ...context, judgment: input.judgment });
  return { completedPasses, currentLineage, judgment, terminus,
    invocation: judgment?.invocation,
    extraPassAuthority: dependencies.resolveExtraPassJudgment === undefined ? {} : bindLaneExtraPassJudgment(judgment, policyTarget, lane) };
}

/**
 * Read the standard lane's recorded terminus. A delivery member's lane also reads the singleton terminus recorded on
 * its current Candidate, which a fresh judgment applies to the selected member and a continuation no longer carries.
 */
async function resolveLaneTerminus(
  candidate: Extract<CandidateRead, { status: "current" }>,
  subject: { lineage: LaneSubjectLineage; headSha: string; subjectDigest: CanonicalDigest | null },
  dependencies: PrePublicationCompositionDependencies,
): Promise<NativeOwnerAcceptedReviewTerminus | undefined> {
  if (subject.lineage.kind !== "delivery-member" && dependencies.readHeadBoundStop !== undefined) {
    const stop = await dependencies.readHeadBoundStop(subject.headSha);
    if (stop !== undefined) return stop;
  }
  if (dependencies.resolveNativeTerminus === undefined) return undefined;
  const own = await dependencies.resolveNativeTerminus({ subject });
  if (own !== undefined || subject.lineage.kind === "candidate") return own;
  return dependencies.resolveNativeTerminus({ subject: { lineage: { kind: "candidate", candidateId: candidate.candidateId },
    headSha: subject.headSha, subjectDigest: candidate.subjectDigest } });
}

/** Keep a judgment's routing choices without the extra-pass grants the Owner bound to one subject. */
export function withoutExtraPassGrants(judgment: ReviewLaneJudgment | undefined): ReviewLaneJudgment | undefined {
  if (judgment === undefined) return undefined;
  const { ceilingOverride, additionalPassAuthorization, ...routing } = judgment;
  void ceilingOverride; void additionalPassAuthorization;
  return routing;
}

/** Preserve in-repository token-carried grants while native composition uses its resolved decisions. */
export function applyPrePublicationExtraPassJudgment<Request extends ReviewPolicyBoundRequest>(request: Request, input: {
  native: boolean; lane: ReviewLane; policyTarget: ReviewPolicyTarget; judgment?: ReviewLaneJudgment;
}): Request {
  requireNativeReviewDecisionReferences(input.native, input.judgment);
  if (input.native) return request;
  const { judgment, lane, policyTarget } = input;
  const ceiling = judgment?.ceilingOverride;
  const additional = judgment?.additionalPassAuthorization;
  const applied = { ...request,
    ...(ceiling === undefined ? {} : { ceilingOverride: { ...ceiling, target: policyTarget, lane } }),
    ...(additional === undefined || request.completedPasses > additional.completedPasses ? {} : {
      additionalPassAuthorization: { ...projectAdditionalPassBasis(additional), completedPasses: additional.completedPasses,
        nextPass: additional.nextPass, target: { ...policyTarget, headSha: additional.headSha }, lane: "standard" as const },
    }) };
  const terminal = request.attempts.at(-1);
  return terminal?.outcome === "clean" || terminal?.outcome === "findings"
    ? applied : omitSpentReviewCeilingOverride(applied);
}

/** carry the requested grants into policy so it can resolve their stored authority */
export function bindLaneExtraPassJudgment(judgment: ReviewLaneJudgment | undefined, target: ReviewPolicyTarget, lane: ReviewLane):
  Pick<ReviewPolicyCommandRequest, "ceilingOverride" | "additionalPassAuthorization"> {
  const ceiling = judgment?.ceilingOverride, additional = judgment?.additionalPassAuthorization;
  return { ...(ceiling === undefined ? {} : { ceilingOverride: { ...ceiling, target, lane } }),
    ...(additional === undefined ? {} : { additionalPassAuthorization: { target: { ...target, headSha: additional.headSha },
      lane: "standard" as const, ...projectAdditionalPassBasis(additional),
      completedPasses: additional.completedPasses, nextPass: additional.nextPass,
      ...(additional.decisionKey === undefined ? {} : { decisionKey: additional.decisionKey }) } }) };
}
