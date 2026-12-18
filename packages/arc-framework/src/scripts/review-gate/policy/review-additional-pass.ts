/** Exact Owner authorization for another standard pass after convergence. */

import { z } from "zod";
import type { ReviewAttempt } from "./review-policy-attempt.js";

import { GitObjectIdSchema, ReviewIdentifierSchema, ReviewCanonicalDigestSchema } from "../core/gate-contract-v2-schema.js";
import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../core/review-pass.js";

export const ReviewPolicyTargetSchema = z.strictObject({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u),
  pullRequest: z.int().positive().nullable(),
  headSha: GitObjectIdSchema,
}).readonly();

export const HeldAdditionalPassBasisSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("producer"), producerId: ReviewIdentifierSchema }),
  z.strictObject({ kind: z.literal("accepted-stop"), decisionKey: ReviewCanonicalDigestSchema }),
]);
export type HeldAdditionalPassBasis = z.infer<typeof HeldAdditionalPassBasisSchema>;

type AdditionalBasisInput = { basis?: HeldAdditionalPassBasis; precedingProducerId?: string };

/** Bind the current basis and continue reading ordinary producer-only grants. */
export function additionalPassBasis(input: AdditionalBasisInput): HeldAdditionalPassBasis | undefined {
  return input.basis ?? (input.precedingProducerId === undefined ? undefined
    : { kind: "producer", producerId: input.precedingProducerId });
}

/** Compare both choices of admission basis without depending on the input's serialized form. */
export function sameAdditionalPassBasis(left: HeldAdditionalPassBasis | undefined, right: HeldAdditionalPassBasis | undefined): boolean {
  if (left?.kind === "producer") return right?.kind === "producer" && left.producerId === right.producerId;
  if (left?.kind === "accepted-stop") return right?.kind === "accepted-stop" && left.decisionKey === right.decisionKey;
  return right === undefined;
}

/** Preserve the chosen wire fields when relaying authority into a canonical identity. */
export function projectAdditionalPassBasis(input: AdditionalBasisInput): AdditionalBasisInput {
  if (input.basis !== undefined) return { basis: input.basis };
  return input.precedingProducerId === undefined ? {} : { precedingProducerId: input.precedingProducerId };
}

const additionalPassFields = {
  precedingProducerId: ReviewIdentifierSchema.optional(),
  basis: HeldAdditionalPassBasisSchema.optional(),
  completedPasses: CompletedReviewPassCountSchema,
  nextPass: ReviewPassSchema,
  decisionKey: ReviewCanonicalDigestSchema.optional(),
};
const hasExactBasis = (input: AdditionalBasisInput) => (input.basis === undefined) !== (input.precedingProducerId === undefined);
const exactBasisMessage = "Supply one additional-pass basis.";
export const ReviewAdditionalPassJudgmentSchema = z.strictObject({
  headSha: GitObjectIdSchema,
  ...additionalPassFields,
}).refine(hasExactBasis, exactBasisMessage).readonly();

export const ReviewAdditionalPassAuthorizationSchema = z.strictObject({
  target: ReviewPolicyTargetSchema,
  lane: z.literal("standard"),
  ...additionalPassFields,
}).refine(hasExactBasis, exactBasisMessage).readonly();
export type ReviewAdditionalPassAuthorization = z.infer<typeof ReviewAdditionalPassAuthorizationSchema>;

function sameReviewTarget(
  left: z.infer<typeof ReviewPolicyTargetSchema>,
  right: z.infer<typeof ReviewPolicyTargetSchema>,
): boolean {
  return left.repository.toLowerCase() === right.repository.toLowerCase()
    && left.pullRequest === right.pullRequest
    && left.headSha === right.headSha;
}

function convergedSignal(signal: { coverageAdequate: boolean; materialFix: boolean } | undefined): boolean {
  return signal !== undefined && signal.coverageAdequate && !signal.materialFix;
}

/** Retain an immutable additional-pass predecessor independently of successor source eligibility. */
export function verifiedAdditionalPassPredecessor(request: {
  attempts: readonly ReviewAttempt[];
  additionalPassAuthorization?: AdditionalBasisInput;
  heldAdditionalPass?: true;
  verifiedTerminalSignal?: { reviewOperationId: string };
}): ReviewAttempt | undefined {
  const terminal = request.attempts.at(-1);
  return (request.additionalPassAuthorization !== undefined || request.heldAdditionalPass === true)
    && (terminal?.outcome === "clean" || terminal?.outcome === "findings")
    && request.verifiedTerminalSignal?.reviewOperationId === terminal.reviewOperationId
    ? terminal : undefined;
}

type FixCheckSuccessorRequest = {
  attempts: readonly ReviewAttempt[];
  verifiedTerminalSignal?: { reviewOperationId: string; effectiveCoverage: string | null; materialFix: boolean };
  standardReview: { retrigger: string };
  nextPassContext?: { convergence: string; responseDue: boolean; incremental: unknown };
  chosenCoverage?: "complete" | "incremental";
};

/**
 * Recognize a verified converged fix check that still requires its complete final successor: one that came back
 * clean, or whose findings fixed nothing material and leave no response due.
 */
export function isConvergedFixCheckCompleteSuccessor(request: FixCheckSuccessorRequest): boolean {
  const terminal = request.attempts.at(-1);
  const signal = request.verifiedTerminalSignal;
  return (terminal?.outcome === "clean" || terminal?.outcome === "findings")
    && signal?.reviewOperationId === terminal.reviewOperationId
    && signal.effectiveCoverage === "incremental" && !signal.materialFix
    && request.standardReview.retrigger === "full-final"
    && request.nextPassContext?.convergence === "converged" && !request.nextPassContext.responseDue
    && request.chosenCoverage !== "incremental"
    && (request.chosenCoverage === "complete" || request.nextPassContext.incremental === null);
}

/**
 * Validate an elective pass against the exact latest converged producer and pass count.
 *
 * @param input - Live policy target, progress, signal, and Owner authorization.
 * @returns A typed mismatch reason, or null when the authorization is admissible.
 */
export function invalidAdditionalPassReason(input: {
  target: z.infer<typeof ReviewPolicyTargetSchema>;
  completedPasses: number;
  nextLogicalPass?: number;
  authorization?: ReviewAdditionalPassAuthorization;
  terminal?: { outcome: string; reviewOperationId?: string };
  signal?: { coverageAdequate: boolean; materialFix: boolean };
  carriedPredecessor?: { producerId: string };
  successor?: FixCheckSuccessorRequest;
}): "target-mismatch" | "pass-count-mismatch" | "next-pass-mismatch"
  | "preceding-producer-mismatch" | "pass-not-converged" | null {
  const { authorization } = input;
  if (authorization === undefined) return null;
  if (authorization.basis !== undefined) return "preceding-producer-mismatch";
  if (!sameReviewTarget(authorization.target, input.target)) return "target-mismatch";
  if (authorization.completedPasses !== input.completedPasses) return "pass-count-mismatch";
  if (authorization.nextPass !== (input.nextLogicalPass ?? input.completedPasses + 1)) return "next-pass-mismatch";
  if (input.terminal === undefined && input.carriedPredecessor?.producerId === authorization.precedingProducerId) return null;
  if ((input.terminal?.outcome !== "clean" && input.terminal?.outcome !== "findings")
    || input.terminal.reviewOperationId !== authorization.precedingProducerId) {
    return "preceding-producer-mismatch";
  }
  if (!convergedSignal(input.signal)
    && (input.successor === undefined || !isConvergedFixCheckCompleteSuccessor(input.successor))) return "pass-not-converged";
  return null;
}

/** Project a full additional grant into a relay judgment without losing its recorded decision. */
export function projectReviewAdditionalPassJudgment(authorization: ReviewAdditionalPassAuthorization):
  Omit<ReviewAdditionalPassAuthorization, "target" | "lane"> & { readonly headSha: string } {
  return { headSha: authorization.target.headSha, ...projectAdditionalPassBasis(authorization),
    completedPasses: authorization.completedPasses, nextPass: authorization.nextPass,
    ...(authorization.decisionKey === undefined ? {} : { decisionKey: authorization.decisionKey }) };
}
