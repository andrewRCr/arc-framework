/** Shared derivation of convergence and admissible correction coverage for the next look. */
import { canonicalize } from "../../../lib/kernel/index.js";
import type { GitExec } from "../../../lib/git/exec.js";
import { currentApprovedDispositionNode } from "../core/advisory-records.js";
import { laneSubjectOwnerMatches } from "../core/lane-admission.js";
import { fixesMaterialFinding } from "../core/review-convergence.js";
import { validateApprovedDispositionRecordForResult } from "../core/review-result-disposition.js";
import type { ReviewResult } from "../core/review-result.js";
import { resolveIncrementalCorrectionScope, type IncrementalPredecessorApplicability } from "./incremental-coverage-basis.js";
import { confirmPerformedResponse, type PerformedResponseProofInput } from "./performed-response-proof.js";
import { confirmDeliveryCorrectionLeg } from "./delivery-correction-proof.js";
import { proveReviewDeltaRange } from "./review-delta-range-proof.js";
import { readIncrementalPredecessorResponseEvidence } from "./review-policy-evidence.js";
import type { StandardReviewObligationProjection } from "./standard-review-projection-schema.js";
import type { ReviewResultReader } from "../core/ports.js";

import { type ReviewNextPassContext } from "./review-next-pass-schema.js";
import { rethrowNativeRefusal } from "../../../lib/store/native-refusal.js";
export { ReviewNextPassContextSchema, type ReviewNextPassContext } from "./review-next-pass-schema.js";

/** Record evidence and optional checkout-bound Git proof for a correction-chain leg. */
export interface ReviewCorrectionLegInput extends PerformedResponseProofInput {
  readonly rangeProof?: { readonly cwd: string; readonly exec: GitExec };
}

/** Current target and record readers shared by convergence and correction-chain confirmation. */
export interface ReviewNextPassInput extends Omit<ReviewCorrectionLegInput, "predecessor" | "currentResult" | "currentTarget"> {
  readonly headBoundLaterReads?: true;
  /** Caller-owned source and lifecycle admission; omission keeps delta checks unavailable. */
  readonly deltaAdmission?: {
    readonly sources: readonly string[];
    readonly surface: "ordinary" | "pre-publication" | "open-pr-errand";
  };
  readonly completePasses: number;
  readonly completedPasses: number;
  readonly predecessorLogicalPass?: number;
  readonly predecessor: ReviewResult | null;
  readonly predecessorCarries?: true;
  readonly currentTarget: PerformedResponseProofInput["currentTarget"] | null;
  readonly standardReview: StandardReviewObligationProjection;
  readonly resultReader: ReviewResultReader;
  readonly confirmApplicability?: (predecessor: ReviewResult, current: ReviewResult) => Promise<IncrementalPredecessorApplicability>;
  readonly confirmCurrentApplicability?: (predecessor: ReviewResult) => Promise<IncrementalPredecessorApplicability>;
}

async function approvedDispositionSet(input: Pick<PerformedResponseProofInput, "predecessor" | "dispositionStore">) {
  const record = await input.dispositionStore.readDispositionRecord(input.predecessor.producerId);
  return record === null ? null : currentApprovedDispositionNode(
    validateApprovedDispositionRecordForResult(record, input.predecessor),
  ).approvedDisposition.dispositionSet;
}

async function predecessorFacts(input: Pick<PerformedResponseProofInput,
  "predecessor" | "dispositionStore" | "readResponsePerformance"
> & { headBoundLaterReads?: true }): Promise<Pick<ReviewNextPassContext, "convergence" | "responseDue">
  & { readonly performedFix: boolean; readonly fixCheckRequired: boolean }> {
  const { predecessor } = input;
  const response = await readIncrementalPredecessorResponseEvidence(
    predecessor, input.dispositionStore, input.readResponsePerformance,
  );
  const set = predecessor.originalOutcome === "clean" ? null : await approvedDispositionSet(input);
  const findings = predecessor.originalOutcome === "clean" ? [] : set?.findings ?? null;
  const convergence = findings !== null && fixesMaterialFinding(findings) ? "unconverged"
    : response.status === "performed" ? "converged" : "pending";
  const performedFix = response.status === "performed" && response.hasFix;
  return {
    convergence,
    responseDue: predecessor.originalOutcome === "findings" && response.status !== "performed",
    performedFix,
    fixCheckRequired: performedFix && (input.headBoundLaterReads === true || set?.proposedVerification === "full"),
  };
}

/** Preserve a site's grounds while proving fixes through the subject's performed-response proof. */
export async function confirmReviewCorrectionLeg(input: ReviewCorrectionLegInput & {
  readonly confirmGrounds?: () => Promise<IncrementalPredecessorApplicability>;
}): Promise<IncrementalPredecessorApplicability> {
  const grounds = await input.confirmGrounds?.().catch((error: unknown) => {
    rethrowNativeRefusal(error);
    return "unavailable" as const;
  }) ?? "unavailable";
  if (input.predecessor.target.kind !== "change-set") return confirmDeliveryCorrectionLeg(input, grounds);
  const set = await approvedDispositionSet(input);
  const existing = set?.findings.some(finding => finding.disposition === "fix") === true
    ? await confirmPerformedResponse(input) : grounds;
  if (existing === "applicable" || input.rangeProof === undefined) return existing;
  const { convergence } = await predecessorFacts(input);
  return await proveReviewDeltaRange({ ...input.rangeProof, predecessor: input.predecessor.target,
    current: input.currentTarget, convergence }) ? "range-proven" : existing;
}

function samePolicy(predecessor: ReviewResult, input: ReviewNextPassInput,
  currentTarget: PerformedResponseProofInput["currentTarget"]): boolean {
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = predecessor.requirement;
  return predecessor.admission.logicalPass === (input.predecessorLogicalPass ?? input.completedPasses)
    && predecessor.repositoryId === currentTarget.repositoryId
    && laneSubjectOwnerMatches(predecessor.admission.lineage, input.currentLineage)
    && canonicalize({ obligation, reasons: [...reasons].sort(), rubricVersion, rubricDigest, retrigger, count })
      === canonicalize({ ...input.standardReview, reasons: [...input.standardReview.reasons].sort() });
}

/**
 * under full-final a converged look can admit a fix check when its vehicle calls for one and a local source can run it
 */
function incrementalBasis(input: ReviewNextPassInput, ground: IncrementalPredecessorApplicability,
  facts: Pick<Awaited<ReturnType<typeof predecessorFacts>>, "convergence" | "fixCheckRequired">,
): "fix-check" | "delta-check" | null {
  if (input.headBoundLaterReads === true && facts.fixCheckRequired) return "fix-check";
  if (ground !== "range-proven") {
    const repairsNeedCheck = facts.convergence === "unconverged" || (facts.convergence === "converged"
      && facts.fixCheckRequired && input.deltaAdmission?.sources.includes("delegated-agent") === true);
    return input.standardReview.retrigger === "full-final" && !repairsNeedCheck ? null : "fix-check";
  }
  const admission = input.deltaAdmission;
  if (input.currentTarget?.kind !== "change-set" || input.currentLineage.kind === "delivery-member"
    || admission === undefined || !admission.sources.includes("delegated-agent")) return null;
  return input.standardReview.retrigger === "incremental" || admission.surface !== "ordinary" ? "delta-check" : null;
}

/** Derive the predecessor's convergence, response obligation, and exact next correction scope. */
export async function deriveReviewNextPassContext(input: ReviewNextPassInput): Promise<ReviewNextPassContext> {
  const context = await deriveNextLook(input);
  return input.currentLineage.kind === "head-bound" ? context : { ...context, endsOnResponse: true };
}

async function deriveNextLook(input: ReviewNextPassInput): Promise<ReviewNextPassContext> {
  const { predecessor, currentTarget, completePasses } = input;
  if (predecessor === null) return { completePasses, convergence: "none", responseDue: false, incremental: null };
  const readResponseEvidence = (result: ReviewResult) => readIncrementalPredecessorResponseEvidence(
    result, input.dispositionStore, input.readResponsePerformance, input.headBoundLaterReads,
  );
  const facts = await predecessorFacts({ ...input, predecessor });
  const { convergence, responseDue } = facts;
  if (currentTarget === null || !samePolicy(predecessor, input, currentTarget)) {
    return { completePasses, convergence, responseDue, incremental: null };
  }
  if (input.predecessorCarries === true) {
    return { completePasses, convergence, responseDue, incremental: null,
      ...(convergence === "converged" && !responseDue && predecessor.admission.effectiveCoverage === "complete"
        ? { carriedPredecessor: { producerId: predecessor.producerId, headSha: predecessor.target.headSha,
          logicalPass: predecessor.admission.logicalPass } } : {}) };
  }
  const { confirmApplicability, confirmCurrentApplicability } = input;
  const currentLeg: { ground: IncrementalPredecessorApplicability } = { ground: "unavailable" };
  const scope = await resolveIncrementalCorrectionScope({ predecessor, currentHeadSha: currentTarget.headSha }, {
    boundedFindings: input.headBoundLaterReads,
    resultReader: input.resultReader,
    readResponseEvidence,
    confirmApplicability: (earlier, current) => confirmReviewCorrectionLeg({
      ...input, predecessor: earlier, currentTarget: current.target,
      currentLineage: current.admission.lineage, currentResult: current,
      confirmGrounds: confirmApplicability === undefined ? undefined
        : () => confirmApplicability(earlier, current),
    }),
    confirmCurrentApplicability: async earlier => {
      const ground = await confirmReviewCorrectionLeg({
        ...input, predecessor: earlier, currentTarget,
        confirmGrounds: confirmCurrentApplicability === undefined ? undefined
          : () => confirmCurrentApplicability(earlier),
      });
      currentLeg.ground = ground;
      return ground;
    },
  });
  const basis = incrementalBasis(input, currentLeg.ground, facts);
  const laterRead = input.headBoundLaterReads !== true || predecessor.target.headSha === currentTarget.headSha
    ? undefined : facts.performedFix ? "fix" : currentLeg.ground === "range-proven" ? "difference" : undefined;
  return { completePasses, convergence, responseDue, incremental: scope === null || basis === null ? null : { basis, scope },
    ...(laterRead === undefined ? {} : { laterRead }) };
}

/** Select a referenced terminal or an owning composition's earlier-head producer before deriving the next look. */
export async function deriveReviewNextPassContextFromAttempts(input: Omit<ReviewNextPassInput, "predecessor"> & {
  readonly attempts: readonly { readonly outcome: string; readonly reviewOperationId?: string }[];
  readonly predecessorOperationId?: string;
}): Promise<ReviewNextPassContext> {
  const terminal = input.attempts.at(-1);
  const producerId = terminal?.outcome === "clean" || terminal?.outcome === "findings"
    ? terminal.reviewOperationId : input.predecessorOperationId;
  return deriveReviewNextPassContext({
    ...input,
    predecessor: producerId === undefined ? null : await input.resultReader.readResult(producerId),
  });
}

/** Select the latest completed producer, ignoring retries that produced no verdict. */
export function latestCompletedLaneAttempt<Attempt extends { readonly logicalPass: number; readonly outcome: string }>(
  attempts: readonly Attempt[],
): Attempt | undefined {
  return [...attempts].filter(attempt => attempt.outcome === "clean" || attempt.outcome === "findings"
    || attempt.outcome === "settled-findings").sort((left, right) => right.logicalPass - left.logicalPass)[0];
}
