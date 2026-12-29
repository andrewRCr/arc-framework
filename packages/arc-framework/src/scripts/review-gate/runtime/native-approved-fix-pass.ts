/** Read native approved-fix grants for additional review passes. */

import { conditionalCancellationExhausted, readConditionalAdmissions } from "./native-conditional-admission.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import type { ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { laneSubjectOwnerMatches, type LaneSubjectLineage } from "../core/lane-admission.js";
import type { NativeReviewFactPorts } from "../core/ports.js";
import type { ConfirmResponseHeadContinuation } from "../core/response-head-continuation.js";
import type { ReviewLaneJudgment } from "../policy/review-policy-driver.js";

type ExtraPassChoice = Extract<ReviewDecision["choice"], { kind: "extra-pass" }>;
type ApprovedFixChoice = ExtraPassChoice & { precondition: Extract<ExtraPassChoice["precondition"], { kind: "approved-fix" }> };

function matchingApprovedFix(value: ReviewDecision, input: Parameters<typeof readNativeApprovedFixPassJudgment>[1]):
  value is ReviewDecision & { choice: ApprovedFixChoice } {
  const choice = value.choice;
  return choice.kind === "extra-pass" && choice.precondition.kind === "approved-fix"
    && value.lane === input.lane && choice.passCount === input.passCount
    && laneSubjectOwnerMatches(value.subject.lineage, input.lineage)
    && choice.precondition.repositoryId === input.repositoryId
    && (input.producerId === undefined || choice.precondition.producerId === input.producerId);
}

async function selectedFixPerformance(facts: NativeReviewFactPorts, precondition: ApprovedFixChoice["precondition"]) {
  const response = await facts.responses.read(precondition.producerId, "authority");
  if (response.status === "missing-producer" || response.evidence.length === 0) {
    throw new Error("Restore the approved fix response before retrying its review continuation.");
  }
  const approval = response.evidence.find(record => record.value.dispositionSet.dispositionSetId === precondition.dispositionSetId);
  return approval?.value.successorDispositionSetId === null && approval.value.dispositionSet.producerId === precondition.producerId
    ? approval.value.performance : undefined;
}

/** Observe a live performed-fix grant that continues the current subject beyond its producer's original cap. */
export async function readNativeApprovedFixPassJudgment(facts: NativeReviewFactPorts, input: {
  repositoryId: string; lineage: LaneSubjectLineage; lane: "standard"; producerId?: string; passCount: number; headSha: string;
  confirmResponseHeadContinuation?: ConfirmResponseHeadContinuation;
}): Promise<ReviewLaneJudgment["ceilingOverride"]> {
  if (await facts.readProjectId() !== input.repositoryId) {
    throw new Error("Restore the review subject's project identity before reading its review continuation.");
  }
  const listing = await facts.decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  for (const { value } of listing.records) {
    if (!matchingApprovedFix(value, input)) continue;
    const precondition = value.choice.precondition;
    const key = reviewDecisionKey(value);
    if (listing.records.some(({ value: other }) => other.choice.kind === "withdrawal" && other.choice.decisionKey === key)) continue;
    const performance = await selectedFixPerformance(facts, precondition);
    if (performance === undefined) continue;
    const admissions = await readConditionalAdmissions(facts, key);
    if (admissions.some(value => value.outcome === "clean" || value.outcome === "findings")
      || await conditionalCancellationExhausted(facts, admissions)) continue;
    const launched = input.lineage.kind === "delivery-member" ? undefined
      : await facts.readLaunchedPassProgress?.(precondition.producerId);
    const fromHeadSha = performance.producedHeadSha;
    if (fromHeadSha === input.headSha || await input.confirmResponseHeadContinuation?.({
      repositoryId: input.repositoryId, lineage: input.lineage, producerId: precondition.producerId,
      dispositionSetId: precondition.dispositionSetId, originatingHeadSha: precondition.originatingHeadSha,
      fromHeadSha, toHeadSha: input.headSha })) return {
        exhaustedPassCount: value.choice.passCount, nextPass: admissions[0]?.logicalPass ?? launched?.next ?? value.choice.passCount + 1,
        conditionalPassAuthorizationId: key,
      };
  }
  return undefined;
}
