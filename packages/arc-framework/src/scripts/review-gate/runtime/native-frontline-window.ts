/** Read a vehicle’s recorded opening-window decisions and bounded follow-up authority. */
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { laneSubjectOwnerMatches, type LaneSubjectLineage } from "../core/lane-admission.js";
import type { NativeReviewFactPorts } from "../core/ports.js";
import type { ConfirmResponseHeadContinuation } from "../core/response-head-continuation.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { readNativeApprovedFixPassJudgment } from "./native-approved-fix-pass.js";

/** Read complete selected-owner decisions across the supplied validated lineage reach. */
export async function nativeFrontlineWindowSkipped(facts: NativeReviewFactPorts, input: {
  repositoryId: string; lineages: readonly LaneSubjectLineage[];
}): Promise<boolean> {
  if (await facts.readProjectId() !== input.repositoryId) {
    throw new Error("Restore the review subject's project identity before reading its frontline window.");
  }
  const listing = await facts.decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const withdrawn = new Set(listing.records.flatMap(({ value }) => value.choice.kind === "withdrawal" ? [value.choice.decisionKey] : []));
  const latest = listing.records.map(({ value }) => value).filter(value => value.lane === "frontline"
    && value.choice.kind === "lane-skip"
    && input.lineages.some(lineage => laneSubjectOwnerMatches(value.subject.lineage, lineage))).sort((left, right) => {
      const a = left.decidedAt === null ? Number.NEGATIVE_INFINITY : Date.parse(left.decidedAt);
      const b = right.decidedAt === null ? Number.NEGATIVE_INFINITY : Date.parse(right.decidedAt);
      if (a !== b) return a < b ? 1 : -1;
      return reviewDecisionKey(right).localeCompare(reviewDecisionKey(left));
    })[0];
  return latest !== undefined && !withdrawn.has(reviewDecisionKey(latest));
}

/** Observe whether live performed-fix authority keeps the current frontline cap open. */
export async function nativeFrontlineCapContinues(facts: NativeReviewFactPorts, input: {
  repositoryId: string; lineage: LaneSubjectLineage; producerId: string; passCount: number; headSha: string;
  confirmResponseHeadContinuation?: ConfirmResponseHeadContinuation;
}): Promise<boolean> {
  return await readNativeApprovedFixPassJudgment(facts, { ...input, lane: "frontline" }) !== undefined;
}
