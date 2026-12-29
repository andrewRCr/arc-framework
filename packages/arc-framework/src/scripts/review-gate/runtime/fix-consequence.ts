/** Predict the lane consequence of proposed fixes from convergence and configured local coverage. */
import type { ProposedDispositionSet } from "../core/disposition-records.js";
import type { ReviewResult } from "../core/review-result.js";
import type { LaterReviewSource } from "../policy/review-source-eligibility.js";
import type { ProvisionalFixConsequence } from "../core/provisional-pass-assessment.js";

function nextPassCoverage(
  input: Parameters<typeof projectFixConsequence>[0], errand: boolean, convergedFixCheck: boolean,
): Extract<ProvisionalFixConsequence, { kind: "next-pass" }>["coverage"] {
  if (input.chainAdequate && input.delegatedAgentSelectable) {
    if (input.materialFix || input.launched === true) return "incremental-when-proven";
    // A minor-only fix converges the look, so the configured source's complete pass comes first, beside a fix check:
    // under `full-final`, only where the approved fixes change behavior, as the performed fixes then must too.
    const { retrigger } = input.result.requirement;
    if (errand && (retrigger === "incremental" || input.proposal.dispositionSet.proposedVerification === "full")) {
      return "complete-or-incremental";
    }
  }
  return input.launched === true || errand || convergedFixCheck ? "complete" : null;
}

/** What approving the proposal's fixes does to the lane subject that owns the reviewed result's pass progress. */
export function projectFixConsequence(input: {
  proposal: ProposedDispositionSet;
  result: ReviewResult;
  chainAdequate: boolean;
  delegatedAgentSelectable: boolean;
  standardReviewOff: boolean;
  materialFix: boolean;
  belowCeiling: boolean;
  launched?: boolean;
  fixReader?: LaterReviewSource;
}): ProvisionalFixConsequence {
  if (!input.proposal.dispositionSet.findings.some((finding) => finding.disposition === "fix")) {
    return { kind: "no-fix" };
  }
  if (input.fixReader !== undefined) {
    switch (input.fixReader.kind) {
      case "local": return { kind: "next-pass", coverage: "incremental-when-proven" };
      case "hosted": return input.belowCeiling ? { kind: "next-pass", coverage: "complete" } : { kind: "ceiling-decision" };
      case "accepted-stop": return { kind: "accepted-stop" };
    }
  }
  return projectFixWithoutReader(input);
}

function projectFixWithoutReader(input: Parameters<typeof projectFixConsequence>[0]): ProvisionalFixConsequence {
  const { result } = input;
  const lineage = result.admission.lineage;
  // An Errand's standard progress is bound to its head, so every fixed head starts unreviewed.
  const errand = lineage.kind === "head-bound" && lineage.vehicleKind === "errand";
  const convergedFixCheck = !input.materialFix
    && lineage.kind === "delivery-member" && result.requirement.retrigger === "full-final"
    && result.admission.effectiveCoverage === "incremental";
  if (input.materialFix || input.launched === true || errand || convergedFixCheck) {
    if (input.standardReviewOff) return { kind: "review-off" };
    const coverage = nextPassCoverage(input, errand, convergedFixCheck);
    if (!input.belowCeiling && coverage !== "incremental-when-proven" && coverage !== "complete-or-incremental") {
      return { kind: "ceiling-decision" };
    }
    return { kind: "next-pass", coverage };
  }
  return lineage.kind === "delivery-member"
    ? { kind: "lane-closes" }
    : { kind: "decided-at-fixed-head" };
}

