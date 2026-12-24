/** shared source-verified review signals and lane choices */

import { z } from "zod";

import { ReviewIdentifierSchema } from "./gate-contract-v2-schema.js";
import { ReviewSeveritySchema, type FindingDisposition, type ReviewSeverity } from "./review-primitives.js";

/** The fields of one disposition-set finding that convergence reads. */
export interface ConvergenceFinding {
  readonly disposition: FindingDisposition;
  /** ARC's source-verified grade; `null` when the observation was not supported. */
  readonly verifiedSeverity: ReviewSeverity | null;
}

/**
 * Whether a grade is severe enough that fixing it can require another pass.
 *
 * @param severity - A verified grade, or `null` for an unsupported observation.
 * @returns `true` for `major` and `critical`.
 */
export function isMaterialSeverity(severity: ReviewSeverity | null): boolean {
  return severity === "major" || severity === "critical";
}

/**
 * Whether a disposition set fixes a material finding — the one outcome that requires another pass.
 *
 * @param findings - The proposed or approved disposition set's findings.
 * @returns `true` when any finding is a `fix` of a verified major or critical grade.
 */
export function fixesMaterialFinding(findings: readonly ConvergenceFinding[]): boolean {
  return findings.some((finding) => finding.disposition === "fix" && isMaterialSeverity(finding.verifiedSeverity));
}

/** One terminal pass's verified outcome, derived from its producer and approved dispositions; never caller-asserted. */
const TerminalReviewSignalSchema = z.strictObject({
  reviewOperationId: ReviewIdentifierSchema,
  confirmedFindingCount: z.number().int().nonnegative(),
  maxConfirmedSeverity: ReviewSeveritySchema.nullable(),
  /** Whether the approved dispositions fix a material finding, which alone requires another pass. */
  materialFix: z.boolean(),
  coverageAdequate: z.boolean(),
}).superRefine((signal, context) => {
  if ((signal.confirmedFindingCount === 0) !== (signal.maxConfirmedSeverity === null)) {
    context.addIssue({
      code: "custom",
      message: "confirmed finding count and maximum severity must agree",
      path: ["maxConfirmedSeverity"],
    });
  }
  if (signal.materialFix && !isMaterialSeverity(signal.maxConfirmedSeverity)) {
    context.addIssue({
      code: "custom",
      message: "a material fix requires a major or critical confirmed finding",
      path: ["materialFix"],
    });
  }
});
export const VerifiedTerminalReviewSignalSchema = TerminalReviewSignalSchema.readonly();
export type VerifiedTerminalReviewSignal = z.infer<typeof VerifiedTerminalReviewSignalSchema>;

/** Repository-derived coverage is internal policy evidence, outside the persisted terminal signal. */
export const InternalVerifiedTerminalReviewSignalSchema = TerminalReviewSignalSchema.safeExtend({
  effectiveCoverage: z.enum(["complete", "incremental"]).nullable(),
  refusedCompletion: z.literal(true).optional(),
  materialFindings: z.strictObject({ critical: z.number().int().nonnegative(), major: z.number().int().nonnegative() }).optional(),
}).readonly();
export type InternalVerifiedTerminalReviewSignal = z.infer<typeof InternalVerifiedTerminalReviewSignalSchema>;

/** runnable choices for a lane with a successor or an incremental close */
export const ReviewLaneOfferSchema = z.strictObject({
  critical: z.number().int().nonnegative(),
  major: z.number().int().nonnegative(),
  completePass: z.strictObject({
    sources: z.array(ReviewIdentifierSchema).min(1),
    ceilingOverrideRequired: z.boolean(),
  }).nullable(),
  acceptedStop: z.boolean(),
  closeOnLocalFixReads: z.boolean(),
});

/** project the same settled and provisional choices from source-verified grades and eligible readers */
export function projectReviewLaneOffer(input: {
  critical: number; major: number; sources: readonly string[]; localFixRead: boolean; retrigger: string;
  atCeiling: boolean; requiredHostedRead: boolean; refusedCompletion?: true;
  /** whether the Owner already took another complete pass that is still owed, so no further grant is asked for it */
  passHeld?: true;
}): z.infer<typeof ReviewLaneOfferSchema> | undefined {
  const { critical, major, sources } = input;
  const material = critical + major > 0;
  const complete = input.requiredHostedRead || input.refusedCompletion === true
    || (material && (input.retrigger === "full-final" || input.atCeiling));
  if (!complete && !material) return undefined;
  return { critical, major,
    completePass: complete && sources.length > 0 ? { sources: [...sources], ceilingOverrideRequired: input.atCeiling && input.passHeld !== true } : null,
    acceptedStop: complete, closeOnLocalFixReads: material && input.retrigger === "incremental" && input.localFixRead };
}

/** verified code findings on the complete pass and the credited reads that extend it */
export const CodeBarSchema = z.strictObject({
  completeProducerId: z.string().min(1),
  throughProducerId: z.string().min(1),
  critical: z.number().int().nonnegative(),
  major: z.number().int().nonnegative(),
  localFixReads: z.boolean(),
});

/** count each source-verified major and critical finding */
export function countVerifiedMaterialFindings(findings: readonly (Pick<ConvergenceFinding, "verifiedSeverity"> & {
  readonly sourceVerification: string;
})[]): { critical: number; major: number } {
  let critical = 0;
  let major = 0;
  for (const finding of findings) {
    if (finding.sourceVerification !== "verified") continue;
    if (finding.verifiedSeverity === "critical") critical += 1;
    if (finding.verifiedSeverity === "major") major += 1;
  }
  return { critical, major };
}
