/** Typed operational loci at the Candidate-to-publication boundary. */

import { z } from "zod";
import type { ReviewIntegrationBoundary } from "../../../lib/store/kinds/review/integration-boundary/schema.js";
import { IntegrationBoundaryLocusV2Schema, PublishedIntegrationBoundaryLocusV2Schema, type IntegrationBoundaryLocusV2,
  type RunConvergenceVerificationActionV2Schema, type CandidateReviewResumeBoundaryV2Schema } from "./integration-boundary-locus-v2.js";
export { IntegrationBoundaryLocusV2Schema };

import { canonicalDigest, canonicalize } from "../../../lib/kernel/canonical/canonical-json.js";
import {
  CANDIDATE_VERIFICATION_EVIDENCE_PLACEHOLDER,
  CandidateReviewResponseEvidenceV1Schema,
  type CandidateReviewResponseEvidenceV1,
} from "../../../lib/work-unit/candidate-attestation.js";
import {
  DeliveryPublicReviewContinuationV1Schema,
  type DeliveryPublicReviewContinuationV1,
} from "../../../lib/delivery/public-review-continuation.js";
import { SlugSchema } from "../../../lib/kernel/schema/slug.js";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";
import { attestConvergenceArgv } from "../../integration/spine-refusal.js";
import { GitObjectIdSchema } from "../core/gate-contract-v2-schema.js";
import { ReviewResolveEnvelopeSchema } from "./review-policy-driver.js";
import { StoredReviewResolveEnvelopeSchema } from "./integration-boundary-policy-schema.js";
import { StandardReviewObligationProjectionSchema } from "./standard-review-projection-schema.js";
import {
  DeliveryReviewMemberTerminusSchema,
  OwnerAcceptedReviewTerminusSchema,
  type DeliveryReviewMemberTerminus,
  type OwnerAcceptedReviewTerminus,
} from "./review-terminus.js";

import { CandidateIdSchema, CandidateSubjectDigestSchema, ActionFields, RunSelfReviewActionSchema,
  ContinuePrePublicationActionSchema, PublishedContinuePrePublicationActionSchema, ResolveDeliveryStatusActionSchema,
  PublishCandidateActionSchema, ContinuePublicationActionSchema, StandardReviewReservationTargetSchema,
  StandardReviewReservationV1Schema, type StandardReviewReservationV1, BoundaryIdentityShape, validateUniqueDeliveryTerminusVehicles } from "./integration-boundary-locus-shared.js";
export { RunSelfReviewActionSchema, ContinuePrePublicationActionSchema, ContinueHostedReviewActionSchema,
  ResolveDeliveryStatusActionSchema, PublishCandidateActionSchema, ContinuePublicationActionSchema,
  StandardReviewReservationTargetSchema, type StandardReviewReservationTarget, StandardReviewReservationV1Schema,
  type StandardReviewReservationV1 } from "./integration-boundary-locus-shared.js";

export const PostAttestContinuationSchema = z.strictObject({
  reviewedHead: GitObjectIdSchema,
  nextAction: ContinuePrePublicationActionSchema,
  projectionDisposition: z.literal("keep-staged-until-publication"),
});
export type PostAttestContinuation = z.infer<typeof PostAttestContinuationSchema>;
const RunConvergenceVerificationActionFieldsSchema = z.strictObject({
  kind: z.literal("run-convergence-verification"),
  requiredScope: z.enum(["focused", "full"]),
  verificationKind: z.enum(["focused", "tier-3"]),
  verificationEvidenceRefRequired: z.literal(true),
  attestArgv: z.array(z.string().trim().min(1)).length(8),
  ...ActionFields,
  postAttestContinuation: PostAttestContinuationSchema,
});

function validateConvergenceAction(action: { requiredScope: "focused" | "full"; verificationKind: string;
  attestArgv: string[]; command: string }, context: z.RefinementCtx): void {
  const kinds = action.requiredScope === "focused" ? ["focused"] : ["tier-3", "merge"];
  if (!kinds.includes(action.verificationKind)) {
    context.addIssue({
      code: "custom",
      path: ["verificationKind"],
      message: "convergence verification kind must match the required scope",
    });
  }
  const expectedArgv = attestConvergenceArgv(
    action.attestArgv[2] ?? "",
    action.requiredScope,
    CANDIDATE_VERIFICATION_EVIDENCE_PLACEHOLDER,
  );
  if (canonicalize(action.attestArgv) !== canonicalize(expectedArgv)) {
    context.addIssue({
      code: "custom",
      path: ["attestArgv"],
      message: "convergence attest argv must match its required scope and evidence placeholder",
    });
  }
  if (action.command !== expectedArgv.join(" ")) {
    context.addIssue({
      code: "custom",
      path: ["command"],
      message: "convergence attest command must display the exact required argv",
    });
  }
}
export const RunConvergenceVerificationActionSchema = RunConvergenceVerificationActionFieldsSchema.superRefine(validateConvergenceAction);
/** Published actions accept either backend's verification kind and projection-independent continuation. */
const PublishedPostAttestContinuationSchema = PostAttestContinuationSchema.partial({ projectionDisposition: true });
const LivePostAttestContinuationSchema = PostAttestContinuationSchema.extend({ nextAction: PublishedContinuePrePublicationActionSchema });
export type PublishedPostAttestContinuation = z.infer<typeof PublishedPostAttestContinuationSchema>;
/** Widened transport contract; persisted boundary versions retain their own strict schemas. */
export const PublishedRunConvergenceVerificationActionSchema = RunConvergenceVerificationActionFieldsSchema.extend({
  verificationKind: z.enum(["focused", "tier-3", "merge"]),
  postAttestContinuation: PublishedPostAttestContinuationSchema,
}).superRefine(validateConvergenceAction);

export const LiveRunConvergenceVerificationActionSchema = PublishedRunConvergenceVerificationActionSchema.safeExtend({
  postAttestContinuation: LivePostAttestContinuationSchema.partial({ projectionDisposition: true }),
});

/**
 * Compose a substitution-required convergence-verification action for one work unit.
 *
 * @param workUnit - Work unit bound into the eventual attest invocation.
 * @param requiredScope - Scope required to satisfy the pending convergence.
 * @returns An action whose evidence placeholder must be replaced before invocation.
 */
export function createRunConvergenceVerificationAction(workUnit: string, requiredScope: "focused" | "full",
  postAttestContinuation: PostAttestContinuation, schemaVersion?: 1): z.infer<typeof RunConvergenceVerificationActionSchema>;
/** Compose an action with a continuation that can omit checkout projection bookkeeping. */
export function createRunConvergenceVerificationAction(workUnit: string, requiredScope: "focused" | "full",
  postAttestContinuation: PublishedPostAttestContinuation, schemaVersion?: 1): z.infer<typeof PublishedRunConvergenceVerificationActionSchema>;
/** Emit the native verification kind and omit checkout projection bookkeeping. */
export function createRunConvergenceVerificationAction(workUnit: string, requiredScope: "focused" | "full",
  postAttestContinuation: PublishedPostAttestContinuation, schemaVersion: 2): z.infer<typeof RunConvergenceVerificationActionV2Schema>;
/** Preserve the format selected by the invocation's backend. */
export function createRunConvergenceVerificationAction(workUnit: string, requiredScope: "focused" | "full",
  postAttestContinuation: PublishedPostAttestContinuation, schemaVersion: 1 | 2): z.infer<typeof PublishedRunConvergenceVerificationActionSchema>;
/** Validate the emitted action through the public transport contract. */
export function createRunConvergenceVerificationAction(
  workUnit: string,
  requiredScope: "focused" | "full",
  postAttestContinuation: PublishedPostAttestContinuation,
  schemaVersion: 1 | 2 = 1,
): z.infer<typeof PublishedRunConvergenceVerificationActionSchema> {
  const attestArgv = attestConvergenceArgv(
    workUnit,
    requiredScope,
    CANDIDATE_VERIFICATION_EVIDENCE_PLACEHOLDER,
  );
  return PublishedRunConvergenceVerificationActionSchema.parse({
    kind: "run-convergence-verification",
    requiredScope,
    verificationKind: requiredScope === "focused" ? "focused" : schemaVersion === 2 ? "merge" : "tier-3",
    verificationEvidenceRefRequired: true,
    attestArgv: [...attestArgv],
    command: attestArgv.join(" "),
    interactionText: requiredScope === "focused"
      ? "Run the bounded focused verification, then replace the carried evidence placeholder and attest."
      : "Run arc check gate merge --force, then replace the carried evidence placeholder and attest.",
    postAttestContinuation: schemaVersion === 2
      ? { reviewedHead: postAttestContinuation.reviewedHead, nextAction: postAttestContinuation.nextAction }
      : postAttestContinuation,
  });
}
export const IntegrationBoundaryNextActionSchema = z.discriminatedUnion("kind", [
  RunSelfReviewActionSchema,
  ContinuePrePublicationActionSchema,
  ResolveDeliveryStatusActionSchema,
  RunConvergenceVerificationActionSchema,
  PublishCandidateActionSchema,
  ContinuePublicationActionSchema,
]);
export type IntegrationBoundaryNextAction = z.infer<typeof IntegrationBoundaryNextActionSchema>;

/**
 * Review evidence for a boundary that carried no hosted-review reservation.
 *
 * An absent reservation proves only that no hosted review was carried across publication. The
 * standard lane may have closed through a local review or by Owner acceptance without any pass,
 * and nothing in the reservation distinguishes them, so the statement names neither.
 */
export const NO_HOSTED_REVIEW_RESERVATION_DETAIL =
  "No hosted review was reserved; this evidence does not identify what settled the standard lane.";

const BoundaryCommonShape = {
  schemaVersion: z.literal(1),
  ...BoundaryIdentityShape,
  /** Candidate-scoped residual-risk verdict; subject movement is gated by typed Candidate currentness. */
  terminus: OwnerAcceptedReviewTerminusSchema.nullable().default(null),
  deliveryReviewTermini: z.array(DeliveryReviewMemberTerminusSchema).default([]).superRefine(validateUniqueDeliveryTerminusVehicles),
};

const CandidateReviewBoundaryFields = {
  ...BoundaryCommonShape,
  locus: z.literal("candidate-review-pending"),
};
export const CandidateSelfReviewBoundarySchema = z.strictObject({
  ...CandidateReviewBoundaryFields,
  nextAction: RunSelfReviewActionSchema,
  policy: z.null(),
  reservation: z.null(),
});
const CandidatePolicyReviewBoundarySchema = z.strictObject({
  ...CandidateReviewBoundaryFields,
  nextAction: ContinuePrePublicationActionSchema,
  policy: StoredReviewResolveEnvelopeSchema,
  reservation: z.null(),
});
export const CandidateReviewResumeBoundarySchema = z.strictObject({
  ...CandidateReviewBoundaryFields,
  nextAction: ContinuePrePublicationActionSchema,
  postAttestContinuation: PostAttestContinuationSchema.optional(),
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema.nullable(),
});
export const CandidateReviewBoundarySchema = z.union([
  CandidateSelfReviewBoundarySchema,
  CandidatePolicyReviewBoundarySchema,
  CandidateReviewResumeBoundarySchema,
]);
const CandidateFixBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  locus: z.literal("candidate-fix-pending"),
  nextAction: ContinuePrePublicationActionSchema,
  policy: StoredReviewResolveEnvelopeSchema.nullable(),
  reservation: z.null(),
});
export const CandidateConvergenceBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  locus: z.literal("candidate-convergence-verification-pending"),
  nextAction: RunConvergenceVerificationActionSchema,
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema.nullable(),
}).superRefine((boundary, context) => {
  if (boundary.nextAction.attestArgv[2] !== boundary.workUnit) {
    context.addIssue({
      code: "custom",
      path: ["nextAction", "attestArgv", 2],
      message: "must match the enclosing Candidate boundary design unit",
    });
  }
});
export const CandidatePublishReadyBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  locus: z.literal("candidate-publish-ready"),
  nextAction: PublishCandidateActionSchema,
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema.nullable(),
  /** Version of the Candidate's standard lane owner when readiness was settled. */
  standardLaneOwnerVersion: z.number().int().nonnegative().optional(),
});
export const PublicationPendingBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  mode: z.literal("integration-boundary"),
  locus: z.literal("publication-pending"),
  nextAction: ContinuePublicationActionSchema,
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema.nullable(),
  /** Preserves the review-lane snapshot across a crash before Active → Integrating completes. */
  standardLaneOwnerVersion: z.number().int().nonnegative().optional(),
});
export const HostedReviewPendingBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  mode: z.literal("integration-boundary"),
  locus: z.literal("hosted-review-pending"),
  nextAction: ContinuePrePublicationActionSchema,
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema,
}).superRefine((boundary, context) => {
  if (boundary.reservation.target.kind !== "pinned-head") {
    context.addIssue({
      code: "custom",
      path: ["reservation", "target", "kind"],
      message: "hosted-review-pending is reserved for a pinned singleton target",
    });
  }
});
export const DeliveryStatusRequiredBoundarySchema = z.strictObject({
  ...BoundaryCommonShape,
  mode: z.literal("integration-boundary"),
  locus: z.literal("delivery-status-required"),
  nextAction: ResolveDeliveryStatusActionSchema,
  policy: z.null(),
  reservation: StandardReviewReservationV1Schema,
  deliveryContinuation: DeliveryPublicReviewContinuationV1Schema.optional(),
}).superRefine((boundary, context) => {
  if (boundary.reservation.target.kind !== "delivery") {
    context.addIssue({
      code: "custom",
      path: ["reservation", "target", "kind"],
      message: "delivery status requires a delivery reservation",
    });
  }
  if (boundary.nextAction.workUnitId !== boundary.workUnit) {
    context.addIssue({
      code: "custom",
      path: ["nextAction", "workUnitId"],
      message: "the delivery-status action must identify the boundary design unit",
    });
  }
  if (boundary.deliveryContinuation !== undefined
    && (boundary.reservation.target.kind !== "delivery"
      || boundary.deliveryContinuation.planId !== boundary.reservation.target.planId)) {
    context.addIssue({
      code: "custom",
      path: ["deliveryContinuation"],
      message: "the delivery continuation must match the carried delivery reservation",
    });
  }
});

export const IntegrationBoundaryLocusSchema = z.union([
  CandidateReviewBoundarySchema,
  CandidateFixBoundarySchema,
  CandidateConvergenceBoundarySchema,
  CandidatePublishReadyBoundarySchema,
  PublicationPendingBoundarySchema,
  HostedReviewPendingBoundarySchema,
  DeliveryStatusRequiredBoundarySchema,
]);
export type IntegrationBoundaryLocus = z.infer<typeof IntegrationBoundaryLocusSchema>;
export const PublishedCandidatePolicyReviewBoundarySchema = CandidatePolicyReviewBoundarySchema.extend({
  nextAction: PublishedContinuePrePublicationActionSchema,
  policy: ReviewResolveEnvelopeSchema,
});
export const PublishedCandidateReviewResumeBoundarySchema = CandidateReviewResumeBoundarySchema.extend({
  nextAction: PublishedContinuePrePublicationActionSchema,
  postAttestContinuation: LivePostAttestContinuationSchema.optional(),
});
export const PublishedCandidateFixBoundarySchema = CandidateFixBoundarySchema.extend({
  nextAction: PublishedContinuePrePublicationActionSchema,
  policy: ReviewResolveEnvelopeSchema.nullable(),
});
export const PublishedCandidateConvergenceBoundarySchema = CandidateConvergenceBoundarySchema.safeExtend({
  nextAction: RunConvergenceVerificationActionSchema.safeExtend({ postAttestContinuation: LivePostAttestContinuationSchema }),
});
const PublishedHostedReviewPendingBoundarySchema = HostedReviewPendingBoundarySchema.safeExtend({
  nextAction: PublishedContinuePrePublicationActionSchema,
});
const PublishedIntegrationBoundaryLocusV1Schema = z.union([
  CandidateSelfReviewBoundarySchema, PublishedCandidatePolicyReviewBoundarySchema, PublishedCandidateReviewResumeBoundarySchema,
  PublishedCandidateFixBoundarySchema, PublishedCandidateConvergenceBoundarySchema, CandidatePublishReadyBoundarySchema,
  PublicationPendingBoundarySchema, PublishedHostedReviewPendingBoundarySchema, DeliveryStatusRequiredBoundarySchema,
]);
/** Boundary-bearing results validate the live actions in the record's format. */
export const PublishedIntegrationBoundaryLocusSchema = z.union([
  PublishedIntegrationBoundaryLocusV1Schema, PublishedIntegrationBoundaryLocusV2Schema,
]);
export type PublishedIntegrationBoundaryLocus = z.infer<typeof PublishedIntegrationBoundaryLocusSchema>;

/** Parse one structural integration boundary. */
export function parseIntegrationBoundaryLocus(input: unknown): IntegrationBoundaryLocus {
  return IntegrationBoundaryLocusSchema.parse(input);
}

const PublicationBoundaryInputSchema = z.strictObject({
  workUnit: SlugSchema,
  branch: z.string().trim().min(1),
  candidateId: CandidateIdSchema,
  candidateSubjectDigest: CandidateSubjectDigestSchema.nullable().default(null),
  reservation: StandardReviewReservationV1Schema.nullable(),
  terminus: OwnerAcceptedReviewTerminusSchema.nullable().default(null),
  standardLaneOwnerVersion: z.number().int().nonnegative().optional(),
  changeRequest: z.strictObject({
    repository: z.string().trim().min(1),
    pullRequest: z.number().int().positive(),
  }).nullable(),
});
const PublicationBoundaryInputV2Schema = PublicationBoundaryInputSchema.omit({ standardLaneOwnerVersion: true }).extend({
  terminus: CanonicalDigestSchema.nullable().default(null),
  readinessBinding: CanonicalDigestSchema.nullable(),
});

interface CandidateSubjectCoordinates {
  workUnit: string;
  candidateId: string;
  candidateSubjectDigest: string;
}
interface CandidateEntryCoordinates extends Omit<CandidateSubjectCoordinates, "candidateSubjectDigest"> {
  candidateSubjectDigest?: string | null;
}

/** Project the conservative exact Candidate entry point before review evidence is reduced. */
export function projectCandidateReviewBoundary(input: CandidateEntryCoordinates, schemaVersion?: 1): IntegrationBoundaryLocus;
/** Project native Candidate entry without copied policy state. */
export function projectCandidateReviewBoundary(input: CandidateEntryCoordinates, schemaVersion: 2): IntegrationBoundaryLocusV2;
/** Preserve the persisted format selected by the invocation. */
export function projectCandidateReviewBoundary(input: CandidateEntryCoordinates, schemaVersion: 1 | 2): ReviewIntegrationBoundary;
/** Validate Candidate entry through its selected format. */
export function projectCandidateReviewBoundary(input: CandidateEntryCoordinates, schemaVersion: 1 | 2 = 1): ReviewIntegrationBoundary {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const schema = schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    schemaVersion,
    mode: "integration-boundary",
    workUnit,
    candidateId,
    candidateSubjectDigest: input.candidateSubjectDigest ?? null,
    locus: "candidate-review-pending",
    nextAction: {
      kind: "run-self-review",
      command: `arc review pre-publication ${workUnit}`,
      interactionText: "Run or resume the typed pre-publication review procedure.",
    },
    ...(schemaVersion === 1 ? { policy: null } : {}),
    reservation: null,
    terminus: null,
  });
}

interface AttestedBoundaryRecoveryInput extends CandidateSubjectCoordinates {
  stored: ReviewIntegrationBoundary | null;
  repairCurrent: boolean;
}

/**
 * Recover Candidate-scoped Owner acceptance after attestation proves subject movement non-semantic.
 *
 * @param input - Stored boundary plus the attestation's currentness and Candidate coordinates.
 * @returns The rebound public boundary, or `null` when no durable verdict can carry.
 */
export function recoverAttestedOwnerTerminusBoundary(input: AttestedBoundaryRecoveryInput & { stored: IntegrationBoundaryLocus | null }): IntegrationBoundaryLocus | null;
/** Retain named native authority without decoding it as an embedded verdict. */
export function recoverAttestedOwnerTerminusBoundary(input: AttestedBoundaryRecoveryInput): ReviewIntegrationBoundary | null;
/** Rebind the existing authority only after exact Candidate repair has been established. */
export function recoverAttestedOwnerTerminusBoundary(input: AttestedBoundaryRecoveryInput): ReviewIntegrationBoundary | null {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const candidateSubjectDigest = CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest);
  const stored = input.stored;
  if (!input.repairCurrent
    || stored === null
    || stored.workUnit !== workUnit
    || stored.candidateId !== candidateId
    || stored.terminus === null
    || (stored.locus !== "publication-pending"
      && stored.locus !== "hosted-review-pending"
      && stored.locus !== "delivery-status-required")) {
    return null;
  }
  const schema = stored.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    ...stored,
    candidateSubjectDigest,
  });
}

/**
 * Recover exact singleton publication progress after attestation in the public lifecycle.
 *
 * A subject the attestation recognized as the current Candidate's carries publication with it: the movement
 * is one the Candidate already accounts for, such as a base merge that combined cleanly with it.
 *
 * @param input - Stored boundary, exact Candidate coordinates, whether the work unit is Integrating or Shipped, and
 *   whether the attestation recognized the current subject as the same Candidate.
 * @returns The public boundary bound to the current subject, or null when publication authority cannot carry.
 */
export function recoverAttestedSingletonPublicationBoundary(input: AttestedBoundaryRecoveryInput & {
  stored: IntegrationBoundaryLocus | null; publicLifecycle: boolean;
}): IntegrationBoundaryLocus | null;
/** Retain native publication bindings through an exact singleton continuation. */
export function recoverAttestedSingletonPublicationBoundary(input: AttestedBoundaryRecoveryInput & { publicLifecycle: boolean }): ReviewIntegrationBoundary | null;
/** Preserve the stored format after singleton lifecycle and Candidate admission. */
export function recoverAttestedSingletonPublicationBoundary(input: AttestedBoundaryRecoveryInput & { publicLifecycle: boolean }): ReviewIntegrationBoundary | null {
  const stored = input.stored;
  if (!input.publicLifecycle
    || stored === null
    || stored.workUnit !== input.workUnit
    || stored.candidateId !== input.candidateId
    || (stored.candidateSubjectDigest !== input.candidateSubjectDigest && !input.repairCurrent)
    || (stored.locus !== "publication-pending" && stored.locus !== "hosted-review-pending")
    || stored.reservation?.target.kind === "delivery") return null;
  const schema = stored.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    ...stored,
    candidateSubjectDigest: CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest),
  });
}

/** Identify publication records whose reservation belongs to a singleton Candidate. */
export function isSingletonPublicationBoundary(stored: ReviewIntegrationBoundary | null): stored is Extract<
  ReviewIntegrationBoundary, { locus: "publication-pending" | "hosted-review-pending" }
> {
  return stored !== null && stored.mode === "integration-boundary"
    && (stored.locus === "publication-pending" || stored.locus === "hosted-review-pending")
    && stored.reservation?.target.kind !== "delivery";
}

/** Carry the exact stored publication record to a subject established by its caller. */
export function withPublicationSubject(
  stored: ReviewIntegrationBoundary,
  candidateSubjectDigest: NonNullable<ReviewIntegrationBoundary["candidateSubjectDigest"]>,
): ReviewIntegrationBoundary {
  if (stored.candidateSubjectDigest === candidateSubjectDigest) return stored;
  const schema = stored.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({ ...stored, candidateSubjectDigest });
}

interface SingletonResponseRebindInput {
  stored: ReviewIntegrationBoundary | null;
  workUnit: string;
  response: CandidateReviewResponseEvidenceV1;
  requirePublished: boolean;
}

/**
 * Carry a verified Candidate response into its published singleton boundary.
 *
 * @param input - Stored boundary, exact work unit and response, and whether publication must exist.
 * @returns The rebound boundary, or null when this is not a published singleton response.
 */
export function rebindSingletonPublicationResponseBoundary(input: SingletonResponseRebindInput & { stored: IntegrationBoundaryLocus | null }): IntegrationBoundaryLocus | null;
/** Retain native readiness and decision references across a verified singleton response. */
export function rebindSingletonPublicationResponseBoundary(input: SingletonResponseRebindInput): ReviewIntegrationBoundary | null;
/** Enforce exact response coordinates before carrying either stored format. */
export function rebindSingletonPublicationResponseBoundary(input: SingletonResponseRebindInput): ReviewIntegrationBoundary | null {
  const response = CandidateReviewResponseEvidenceV1Schema.parse(input.response);
  const stored = input.stored;
  if (!isSingletonPublicationBoundary(stored)) {
    if (input.requirePublished) {
      throw new Error("The hosted singleton response has no published Candidate boundary. "
        + "Restore the exact boundary and replay the approved response.");
    }
    return null;
  }
  if (stored.workUnit !== SlugSchema.parse(input.workUnit)
    || stored.candidateId !== response.candidateId) {
    throw new Error("The singleton publication boundary belongs to another Candidate. "
      + "Restore the correct boundary and replay the approved response.");
  }
  const oldDigest = response.oldTarget.subject.subjectDigest;
  const newDigest = response.newTarget.subject.subjectDigest;
  if (stored.candidateSubjectDigest === newDigest) return stored;
  if (stored.candidateSubjectDigest !== oldDigest) {
    throw new Error("The singleton publication boundary does not match the reviewed Candidate subject. "
      + "Reconcile the boundary and replay the approved response.");
  }
  return withPublicationSubject(stored, newDigest);
}

interface CandidateReviewResumeInput extends CandidateSubjectCoordinates {
  reservation: StandardReviewReservationV1 | null;
  terminus?: OwnerAcceptedReviewTerminus | null;
  deliveryReviewTermini?: readonly DeliveryReviewMemberTerminus[];
  postAttestContinuation: PostAttestContinuation;
}
type NativeReviewResumeFields = z.infer<typeof CandidateReviewResumeBoundaryV2Schema>;
type NativeCandidateReviewResumeInput = Omit<CandidateReviewResumeInput, "terminus" | "deliveryReviewTermini" | "postAttestContinuation"> & {
  terminus?: NativeReviewResumeFields["terminus"];
  deliveryReviewTermini?: readonly NativeReviewResumeFields["deliveryReviewTermini"][number][];
  postAttestContinuation: PublishedPostAttestContinuation;
};

/** Resume pre-publication after convergence without discarding its carried hosted-review authority. */
export function projectCandidateReviewResumeBoundary(input: CandidateReviewResumeInput, schemaVersion?: 1): IntegrationBoundaryLocus;
/** Resume native convergence with portable authority references. */
export function projectCandidateReviewResumeBoundary(input: NativeCandidateReviewResumeInput, schemaVersion: 2): IntegrationBoundaryLocusV2;
/** Validate the selected format without translating embedded verdicts into decision references. */
export function projectCandidateReviewResumeBoundary(input: CandidateReviewResumeInput | NativeCandidateReviewResumeInput,
  schemaVersion: 1 | 2 = 1): ReviewIntegrationBoundary {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const candidateSubjectDigest = CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest);
  const schema = schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    schemaVersion,
    mode: "pre-publication-review",
    workUnit,
    candidateId,
    candidateSubjectDigest,
    locus: "candidate-review-pending",
    nextAction: input.postAttestContinuation.nextAction,
    postAttestContinuation: schemaVersion === 2
      ? { reviewedHead: input.postAttestContinuation.reviewedHead, nextAction: input.postAttestContinuation.nextAction }
      : input.postAttestContinuation,
    ...(schemaVersion === 1 ? { policy: null } : {}),
    reservation: input.reservation,
    terminus: input.terminus ?? null,
    deliveryReviewTermini: input.deliveryReviewTermini ?? [],
  });
}

/**
 * Recover an approved Candidate fix response before ordinary currentness can demand a new root.
 *
 * @param input - Work-unit and Candidate coordinates for the source-free recovery boundary.
 * @returns A pre-publication boundary that keeps the approved response resumable.
 */
export function projectCandidateFixResumeBoundary(input: CandidateSubjectCoordinates, schemaVersion?: 1): IntegrationBoundaryLocus;
/** Retain source-free native fix authority in a version-two boundary. */
export function projectCandidateFixResumeBoundary(input: CandidateSubjectCoordinates, schemaVersion: 2): IntegrationBoundaryLocusV2;
/** Preserve the persisted format selected by the invocation. */
export function projectCandidateFixResumeBoundary(input: CandidateSubjectCoordinates, schemaVersion: 1 | 2): ReviewIntegrationBoundary;
/** Validate fix re-entry through its selected format. */
export function projectCandidateFixResumeBoundary(input: CandidateSubjectCoordinates, schemaVersion: 1 | 2 = 1): ReviewIntegrationBoundary {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const candidateSubjectDigest = CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest);
  const schema = schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    schemaVersion,
    mode: "pre-publication-review",
    workUnit,
    candidateId,
    candidateSubjectDigest,
    locus: "candidate-fix-pending",
    nextAction: {
      kind: "continue-pre-publication-review",
      command: `arc review pre-publication ${workUnit}`,
      interactionText: "Resume the approved Candidate review fix response.",
    },
    ...(schemaVersion === 1 ? { policy: null } : {}),
    reservation: null,
    terminus: null,
  });
}

/**
 * Recover an exact Active prepublication locus without reviving stale review authority.
 *
 * @param input - Stored boundary and the authoritative current Candidate identity.
 * @returns The exact stored prepublication locus when every binding matches; otherwise `null`.
 */
export function recoverPrePublicationBoundary(input: {
  stored: IntegrationBoundaryLocus | null;
  workUnit: string;
  candidateId: string;
  candidateSubjectDigest: string;
}): IntegrationBoundaryLocus | null;
/** Retain the exact native or repository prepublication boundary when its subject matches. */
export function recoverPrePublicationBoundary(input: {
  stored: ReviewIntegrationBoundary | null;
  workUnit: string;
  candidateId: string;
  candidateSubjectDigest: string;
}): ReviewIntegrationBoundary | null;
/** Check common Candidate coordinates before carrying either persisted format. */
export function recoverPrePublicationBoundary(input: {
  stored: ReviewIntegrationBoundary | null;
  workUnit: string;
  candidateId: string;
  candidateSubjectDigest: string;
}): ReviewIntegrationBoundary | null {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const candidateSubjectDigest = CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest);
  const stored = input.stored;
  if (stored === null
    || stored.workUnit !== workUnit
    || stored.candidateId !== candidateId
    || stored.candidateSubjectDigest !== candidateSubjectDigest
    || stored.locus === "publication-pending"
    || stored.locus === "hosted-review-pending"
    || stored.locus === "delivery-status-required") return null;
  return stored;
}

/**
 * Project one post-submission resume point from the evidence that decides it.
 *
 * The locus is derived rather than supplied, because a caller asserting it can only repeat what it
 * was told: a carried reservation names a hosted review that cannot run until a change request
 * exists to run it against, so those two facts together — and only together — place the work unit
 * at the hosted resume point. Every other combination continues publication, including a
 * reservation still waiting for its change request.
 */
export function projectPublicationBoundary(input: unknown, schemaVersion: 1): IntegrationBoundaryLocus;
/** Project native publication with the readiness binding that authorized it. */
export function projectPublicationBoundary(input: unknown, schemaVersion: 2): IntegrationBoundaryLocusV2;
/** Select the persisted format explicitly at the backend boundary. */
export function projectPublicationBoundary(input: unknown, schemaVersion: 1 | 2): ReviewIntegrationBoundary;
/** Preserve shared publication routing across both persisted formats. */
export function projectPublicationBoundary(input: unknown, schemaVersion: 1 | 2): ReviewIntegrationBoundary {
  const value = schemaVersion === 2 ? PublicationBoundaryInputV2Schema.parse(input) : PublicationBoundaryInputSchema.parse(input);
  const hosted = value.reservation !== null && value.changeRequest !== null;
  const deliveryHosted = hosted && value.reservation?.target.kind === "delivery";
  const projection = {
    schemaVersion,
    mode: "integration-boundary",
    workUnit: value.workUnit,
    candidateId: value.candidateId,
    candidateSubjectDigest: value.candidateSubjectDigest,
    locus: deliveryHosted
      ? "delivery-status-required"
      : hosted
        ? "hosted-review-pending"
        : "publication-pending",
    nextAction: {
      kind: deliveryHosted
        ? "resolve-delivery-status"
        : hosted
          ? "continue-pre-publication-review"
          : "continue-publication",
      command: deliveryHosted
        ? `arc review status --work-unit ${value.workUnit}`
        : hosted
          ? `arc review pre-publication ${value.workUnit}`
        : `git push -u origin ${value.branch}`,
      interactionText: deliveryHosted
        ? "Resolve the retained delivery status."
        : hosted
          ? "Continue the reserved hosted standard review."
        : "Resume publication at the idempotent push, then resolve or open the change request.",
      ...(deliveryHosted ? { workUnitId: value.workUnit } : {}),
    },
    reservation: value.reservation,
    terminus: value.terminus,
  };
  if ("readinessBinding" in value) return IntegrationBoundaryLocusV2Schema.parse({
    ...projection,
    ...(!hosted ? { readinessBinding: value.readinessBinding } : {}),
  });
  return IntegrationBoundaryLocusSchema.parse({
    ...projection,
    policy: null,
    ...(!hosted && value.standardLaneOwnerVersion !== undefined
      ? { standardLaneOwnerVersion: value.standardLaneOwnerVersion }
      : {}),
  });
}

interface CorrectiveDeliveryBoundaryInput {
  readonly workUnit: string;
  readonly candidateId: string;
  readonly candidateSubjectDigest: string;
  readonly supersedesCandidateId: string | null;
  readonly sourceBoundary: ReviewIntegrationBoundary;
  readonly deliveryContinuation: DeliveryPublicReviewContinuationV1;
}

/**
 * Rebind one carried public delivery reservation to a renewed Candidate continuation.
 *
 * @param input - Renewed Candidate identity, exact source boundary, and current delivery binding.
 * @returns One provider-neutral delivery-status boundary carrying the unchanged public reservation.
 */
export function projectCorrectiveDeliveryStatusBoundary(input: CorrectiveDeliveryBoundaryInput & { sourceBoundary: IntegrationBoundaryLocus }): IntegrationBoundaryLocus;
/** Carry native delivery authority in the source boundary's own format. */
export function projectCorrectiveDeliveryStatusBoundary(input: CorrectiveDeliveryBoundaryInput): ReviewIntegrationBoundary;
/** Validate exact delivery binding before projecting either stored format. */
export function projectCorrectiveDeliveryStatusBoundary(input: CorrectiveDeliveryBoundaryInput): ReviewIntegrationBoundary {
  const workUnit = SlugSchema.parse(input.workUnit);
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const candidateSubjectDigest = CandidateSubjectDigestSchema.parse(input.candidateSubjectDigest);
  const supersedesCandidateId = input.supersedesCandidateId === null
    ? null
    : CandidateIdSchema.parse(input.supersedesCandidateId);
  const source = (input.sourceBoundary.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema)
    .parse(input.sourceBoundary);
  const continuation = DeliveryPublicReviewContinuationV1Schema.parse(input.deliveryContinuation);
  if (source.mode !== "integration-boundary"
    || (source.locus !== "publication-pending"
      && source.locus !== "hosted-review-pending"
      && source.locus !== "delivery-status-required")
    || source.workUnit !== workUnit
    || source.candidateSubjectDigest === null
    || (source.candidateId !== candidateId && source.candidateId !== supersedesCandidateId)
    || source.reservation === null
    || source.reservation.target.kind !== "delivery"
    || source.reservation.target.workUnitId !== workUnit
    || source.reservation.target.planId !== continuation.planId) {
    throw new Error("Corrective Candidate renewal requires the exact carried public delivery reservation.");
  }
  const schema = source.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
  return schema.parse({
    schemaVersion: source.schemaVersion,
    mode: "integration-boundary",
    workUnit,
    candidateId,
    candidateSubjectDigest,
    locus: "delivery-status-required",
    nextAction: {
      kind: "resolve-delivery-status",
      workUnitId: workUnit,
      command: `arc review status --work-unit ${workUnit}`,
      interactionText: "Resolve the retained delivery status.",
    },
    ...(source.schemaVersion === 1 ? { policy: null } : {}),
    reservation: source.reservation,
    terminus: source.terminus,
    deliveryReviewTermini: source.deliveryReviewTermini,
    deliveryContinuation: continuation,
  });
}

interface PublicationRecoveryInput {
  stored: ReviewIntegrationBoundary | null;
  workUnit: string;
  branch: string;
  candidateId: string;
  candidateSubjectDigest: string;
}

/** Recover the public integration projection without dropping same-Candidate prepublication authority. */
export function recoverPublicationBoundary(input: PublicationRecoveryInput & { stored: IntegrationBoundaryLocus | null }): IntegrationBoundaryLocus | null;
/** Recover publication while retaining the stored record's format. */
export function recoverPublicationBoundary(input: PublicationRecoveryInput): ReviewIntegrationBoundary | null;
/** Preserve the binding that authorized the transition to publication. */
export function recoverPublicationBoundary(input: PublicationRecoveryInput): ReviewIntegrationBoundary | null {
  const stored = input.stored;
  if (stored === null
    || stored.workUnit !== input.workUnit
    || stored.candidateId !== input.candidateId
    || stored.candidateSubjectDigest === null) return null;
  if (stored.locus === "publication-pending"
    || stored.locus === "hosted-review-pending"
    || stored.locus === "delivery-status-required") {
    // The Candidate record's latest response subject is authoritative for the current lineage.
    // Rebind the carried publication authority instead of treating that approved advance as stale.
    const schema = stored.schemaVersion === 2 ? IntegrationBoundaryLocusV2Schema : IntegrationBoundaryLocusSchema;
    return schema.parse({
      ...stored,
      candidateSubjectDigest: input.candidateSubjectDigest,
    });
  }
  if (stored.locus !== "candidate-publish-ready") return null;
  if (stored.schemaVersion === 2) return projectPublicationBoundary({
    workUnit: input.workUnit,
    branch: input.branch,
    candidateId: input.candidateId,
    candidateSubjectDigest: input.candidateSubjectDigest,
    reservation: stored.reservation,
    terminus: stored.terminus,
    readinessBinding: stored.readinessBinding,
    changeRequest: null,
  }, 2);
  return projectPublicationBoundary({
    workUnit: input.workUnit,
    branch: input.branch,
    candidateId: input.candidateId,
    candidateSubjectDigest: input.candidateSubjectDigest,
    reservation: stored.reservation,
    terminus: stored.terminus,
    changeRequest: null,
  }, 1);
}

/**
 * Recover the exact resume locus for a work unit that remains Integrating during Candidate renewal.
 *
 * @param input - Stored boundary and the authoritative current Candidate and branch identity.
 * @returns The recoverable integration or same-Candidate review locus; otherwise `null`.
 */
export function recoverIntegratingBoundary(input: PublicationRecoveryInput & { stored: IntegrationBoundaryLocus | null }): IntegrationBoundaryLocus | null;
/** Recover either persisted format without reducing its stored authority. */
export function recoverIntegratingBoundary(input: PublicationRecoveryInput): ReviewIntegrationBoundary | null;
/** Apply public recovery first, then exact Candidate prepublication recovery. */
export function recoverIntegratingBoundary(input: PublicationRecoveryInput): ReviewIntegrationBoundary | null {
  return recoverPublicationBoundary(input) ?? recoverPrePublicationBoundary({
    stored: input.stored,
    workUnit: input.workUnit,
    candidateId: input.candidateId,
    candidateSubjectDigest: input.candidateSubjectDigest,
  });
}

/** Create the exact hosted-first reservation carried across publication. */
interface StandardReviewReservationInputBase {
  candidateId: string;
  sourceId: string;
  sources?: readonly string[];
  obligation: z.input<typeof StandardReviewObligationProjectionSchema>;
}

/** Create a reservation with an explicit vehicle or singleton pinned-head coordinates. */
export function createStandardReviewReservation(input: StandardReviewReservationInputBase & (
  | { target: z.input<typeof StandardReviewReservationTargetSchema> }
  | { repository: string; headSha: string }
)): StandardReviewReservationV1 {
  const candidateId = CandidateIdSchema.parse(input.candidateId);
  const sourceId = z.string().trim().min(1).parse(input.sourceId);
  const configuredSources = z.array(z.string().trim().min(1)).min(1).parse(input.sources ?? [sourceId]);
  const selectedSourceIndex = configuredSources.indexOf(sourceId);
  if (selectedSourceIndex < 0) {
    throw new Error("reserved source must belong to the ordered standard-review sources");
  }
  const sources = configuredSources.slice(selectedSourceIndex);
  const target = "target" in input
    ? StandardReviewReservationTargetSchema.parse(input.target)
    : StandardReviewReservationTargetSchema.parse({
        kind: "pinned-head",
        repository: input.repository,
        headSha: input.headSha,
      });
  const fields = {
    schemaVersion: 1 as const,
    semanticsVersion: "standard-review-reservation/v1" as const,
    sources,
    target,
    obligation: input.obligation,
  };
  return StandardReviewReservationV1Schema.parse({
    ...fields,
    reservationId: canonicalDigest({
      domain: "arc.standard-review.reservation/v1",
      candidateId,
      selectedSource: sourceId,
      ...fields,
    }),
  });
}


/** reserve the first hosted read at a singleton's exact publication head */
export function createSingletonStandardReviewReservation(input: {
  ownerUid: string; repository: string; headSha: string; sourceId: string; sources: readonly string[];
  obligation: z.input<typeof StandardReviewObligationProjectionSchema>;
}): StandardReviewReservationV1 {
  const fields = { schemaVersion: 1, semanticsVersion: "standard-review-reservation/v1", sources: input.sources,
    target: { kind: "pinned-head", repository: input.repository, headSha: input.headSha }, obligation: input.obligation };
  return StandardReviewReservationV1Schema.parse({ ...fields, reservationId: canonicalDigest({
    domain: "arc.standard-review.singleton-reservation/v1", ownerUid: input.ownerUid, source: input.sourceId, ...fields,
  }) });
}
