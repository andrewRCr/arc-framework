/** Carry Candidate applicability, re-rooting, and publication refresh into review status. */
import type { CandidateEffectiveTargetProjection } from "../../lib/work-unit/candidate-effective-target.js";
import type { ReviewIntegrationBoundary } from "../../lib/store/kinds/review/integration-boundary/schema.js";
import { attestArgv, spineRemedy } from "../integration/spine-refusal.js";
import { prePublicationCandidateRefusal } from "./core/pre-publication-remedy.js";
import { projectBlockedPrePublicationCandidateRead, readPrePublicationResolutionSelector } from "./policy/pre-publication-composition.js";
import type { RoutedReviewObligation } from "./status.js";

/** Read the shared Candidate continuation at the same record version and target status observed. */
export async function readReviewStatusCandidateRefusal(
  input: Omit<Parameters<typeof readPrePublicationResolutionSelector>[0], "decision">,
  effective: Exclude<CandidateEffectiveTargetProjection, { state: "current" }>,
): Promise<RoutedReviewObligation> {
  const selector = effective.state === "decision-required"
    ? await readPrePublicationResolutionSelector({ ...input, decision: effective }) : undefined;
  const { reason: detail, continuation } = projectBlockedPrePublicationCandidateRead(effective, selector);
  if (continuation.kind === "re-enter") return { state: "blocked", detail };
  const { remedy } = prePublicationCandidateRefusal(input.name, continuation);
  if (continuation.kind === "establish-new-root") {
    return { state: "blocked", reason: "candidate-new-root-required", detail, remedy };
  }
  return { state: "blocked", reason: "candidate-applicability-required", detail, remedy: spineRemedy(
    "Review status requires an explicit selection for the Candidate's applicability decision.",
    "Use the carried resolutionSelector as the request, add selectedBy and choice (plus targetedEvidenceRef for "
      + "targeted-check), then run",
    remedy.argv,
    continuation.applicability,
  ) };
}

/** Report a mismatched publication, carrying attestation for a stale published subject of the same Candidate. */
export function projectReviewStatusPublicationRefusal(
  boundary: ReviewIntegrationBoundary,
  candidate: Extract<CandidateEffectiveTargetProjection, { state: "current" }>,
): RoutedReviewObligation | null {
  const mismatched = { state: "blocked" as const, detail: "The publication boundary belongs to a different Candidate subject." };
  if (boundary.candidateId !== candidate.candidateId) return mismatched;
  if (boundary.candidateSubjectDigest === candidate.recognizedTarget.subject.subjectDigest) return null;
  if (boundary.locus !== "publication-pending"
    && boundary.locus !== "hosted-review-pending"
    && boundary.locus !== "delivery-status-required") return mismatched;
  const detail = "The recognized Candidate boundary must be refreshed before review status can continue.";
  return { state: "blocked", reason: "candidate-publication-refresh-required", detail, remedy: spineRemedy(
    detail, "Run the following command, then commit the refreshed record and re-run status",
    [...attestArgv(boundary.workUnit), "--json"],
  ) };
}
