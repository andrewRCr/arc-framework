/** Typed pre-publication review, delta verification, and Candidate convergence procedure. */

import { VerificationTaskProjectionSchema } from "../../../lib/work-unit/verification-task.js";
import type { ReviewIntegrationBoundary } from "../../../lib/store/kinds/review/integration-boundary/schema.js";
import { z } from "zod";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";

import { SlugSchema } from "../../../lib/kernel/schema/slug.js";
import {
  CandidateLineageTargetSchema,
  CandidateManagedRecordV1Schema,
  CandidateSubjectDeltaSchema,
  CandidateVerificationApplicabilitySchema,
  candidateReviewResponses,
  createCandidateReviewResponseEvidence,
  diffCandidateSubjectSnapshots,
  type CandidateManagedRecordV1,
  type CandidateReviewResponseEvidenceV1,
} from "../../../lib/work-unit/candidate-attestation.js";
import { ReviewTargetSchema } from "../core/gate-contract-v2-schema.js";
import { ReviewResponseSettlementSourceSchema } from "../core/response-plan-schema.js";
import {
  ReviewPolicyRequestSchema,
  ReviewResolveEnvelopeSchema,
  resolveReviewPolicy,
} from "./review-policy-driver.js";
import { DeliveryMemberBindingSchema } from "../core/delivery-member-binding.js";
import { ReviewCommandDiagnosticSchema } from "../core/review-command-diagnostic.js";
import { ReviewClosureSchema } from "../review-closure-schema.js";
import { ReviewRoutingFactsSchema } from "./routing-schema.js";
import {
  PublishedCandidateConvergenceBoundarySchema,
  PublishedCandidateFixBoundarySchema,
  PublishedCandidatePolicyReviewBoundarySchema,
  CandidatePublishReadyBoundarySchema,
  PublishedCandidateReviewResumeBoundarySchema,
  CandidateSelfReviewBoundarySchema,
  ContinuePrePublicationActionSchema,
  createRunConvergenceVerificationAction,
  createStandardReviewReservation as buildStandardReviewReservation,
  PublishCandidateActionSchema,
  RunConvergenceVerificationActionSchema,
  RunSelfReviewActionSchema,
  StandardReviewReservationTargetSchema,
  parseIntegrationBoundaryLocus,
  PostAttestContinuationSchema,

  type PublishedPostAttestContinuation,
  type StandardReviewReservationV1,
} from "./integration-boundary-locus.js";

import { IntegrationBoundaryLocusV2Schema, CandidateSelfReviewBoundaryV2Schema, PublishedCandidateReviewResumeBoundaryV2Schema, PublishedCandidateFixBoundaryV2Schema,
  PublishedCandidateConvergenceBoundaryV2Schema, CandidatePublishReadyBoundaryV2Schema, type RunConvergenceVerificationActionV2Schema } from "./integration-boundary-locus-v2.js";

const CandidateIdSchema = CanonicalDigestSchema;
const CandidateSubjectDigestSchema = CanonicalDigestSchema;
const ReviewEvidenceReferenceSchema = z.string().trim().min(1);

const PrePublicationCandidateCommonSchema = {
  subjectDigest: CandidateSubjectDigestSchema,
  implementationChanged: z.boolean(),
};

export const PrePublicationReviewRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  workUnit: SlugSchema,
  candidateId: CandidateIdSchema,
  reservationTarget: StandardReviewReservationTargetSchema,
  /**
   * The immutable review target composed from repository state, or `null` when it is not derivable.
   *
   * Downstream review operations require the immutable target identity. A null target still lets the
   * procedure route to work that can proceed before the checkout produces an exact target.
   */
  target: ReviewTargetSchema.nullable().default(null),
  /** Normalized facts used for review routing. */
  routingFacts: ReviewRoutingFactsSchema,
  /** Candidate authority carried while reviewing a private delivery member. */
  responseBinding: DeliveryMemberBindingSchema.optional(),
  selfReview: z.enum(["inactive", "pending", "settled"]),
  standard: ReviewPolicyRequestSchema,
  /** Repository-derived completion of the latest standard findings response. */
  pendingResponse: z.strictObject({
    standard: ReviewResponseSettlementSourceSchema.nullable(),
  }),
  candidate: z.union([
    z.strictObject({
      ...PrePublicationCandidateCommonSchema,
      convergenceVerification: z.literal("satisfied"),
      convergenceScope: z.null(),
    }),
    z.strictObject({
      ...PrePublicationCandidateCommonSchema,
      convergenceVerification: z.literal("pending"),
      convergenceScope: z.enum(["focused", "full"]),
    }),
  ]),
}).superRefine((request, context) => {
  if (request.reservationTarget.repository.toLowerCase() !== request.standard.target.repository.toLowerCase()) {
    context.addIssue({
      code: "custom",
      path: ["reservationTarget", "repository"],
      message: "must match the standard review target repository",
    });
  }
  if (request.responseBinding !== undefined
    && (request.target?.kind !== "delivery-member"
      || request.responseBinding.candidate.workUnit !== request.workUnit
      || request.responseBinding.candidate.candidateId !== request.candidateId
      || request.target.headSha !== request.responseBinding.deliveryMember.head)) {
    context.addIssue({
      code: "custom",
      path: ["responseBinding"],
      message: "must bind this Candidate and exact private delivery-member target",
    });
  }
});
export type PrePublicationReviewRequest = z.infer<typeof PrePublicationReviewRequestSchema>;

type PrePublicationNextAction =
  | z.infer<typeof RunSelfReviewActionSchema>
  | z.infer<typeof ContinuePrePublicationActionSchema>
  | z.infer<typeof RunConvergenceVerificationActionSchema>
  | z.infer<typeof PublishCandidateActionSchema>;
type RoutinePrePublicationNextAction = Exclude<
  PrePublicationNextAction,
  z.infer<typeof RunConvergenceVerificationActionSchema>
>;

export { StandardReviewReservationV1Schema } from "./integration-boundary-locus.js";
export type { StandardReviewReservationV1 } from "./integration-boundary-locus.js";

const PrePublicationEnvelopeFields = {
  mode: z.literal("pre-publication-review"),
  candidateSubjectDigest: CandidateSubjectDigestSchema,
  /** The immutable target the exact-target operations this envelope routes to require. */
  target: ReviewTargetSchema.nullable(),
  responseBinding: DeliveryMemberBindingSchema.optional(),
  /** Why this call composed what it did, such as routing inputs it rejected; never part of the durable boundary. */
  diagnostics: z.array(ReviewCommandDiagnosticSchema).optional(),
  closure: ReviewClosureSchema.optional(),
  verificationTask: VerificationTaskProjectionSchema.optional(),
};
export const PrePublicationReviewEnvelopeSchema = z.union([
  CandidateSelfReviewBoundaryV2Schema.extend({ ...PrePublicationEnvelopeFields, policy: z.null() }),
  PublishedCandidateReviewResumeBoundaryV2Schema.extend({ ...PrePublicationEnvelopeFields, policy: ReviewResolveEnvelopeSchema.nullable() }),
  PublishedCandidateFixBoundaryV2Schema.extend({ ...PrePublicationEnvelopeFields, policy: ReviewResolveEnvelopeSchema.nullable() }),
  PublishedCandidateConvergenceBoundaryV2Schema.safeExtend({ ...PrePublicationEnvelopeFields, policy: z.null() }),
  CandidatePublishReadyBoundaryV2Schema.extend({ ...PrePublicationEnvelopeFields, policy: z.null() }),
  CandidateSelfReviewBoundarySchema.extend(PrePublicationEnvelopeFields),
  PublishedCandidatePolicyReviewBoundarySchema.extend(PrePublicationEnvelopeFields),
  PublishedCandidateReviewResumeBoundarySchema.extend(PrePublicationEnvelopeFields),
  PublishedCandidateFixBoundarySchema.extend(PrePublicationEnvelopeFields),
  PublishedCandidateConvergenceBoundarySchema.safeExtend(PrePublicationEnvelopeFields),
  CandidatePublishReadyBoundarySchema.extend(PrePublicationEnvelopeFields),
]);
export type PrePublicationReviewEnvelope = z.infer<typeof PrePublicationReviewEnvelopeSchema>;

/**
 * The durable boundary an envelope carries, without the target and diagnostics composed alongside it.
 *
 * Both are derived live on every call; persisting them would record facts that go stale the moment
 * the head or the call's inputs change, against a boundary deliberately keyed to the reviewable
 * subject instead.
 */
export function prePublicationBoundary(envelope: PrePublicationReviewEnvelope): ReviewIntegrationBoundary {
  const boundary: Record<string, unknown> = { ...envelope };
  delete boundary.target;
  delete boundary.responseBinding;
  delete boundary.diagnostics;
  delete boundary.closure;
  if (envelope.schemaVersion === 2) {
    delete boundary.policy;
    return IntegrationBoundaryLocusV2Schema.parse(boundary);
  }
  return parseIntegrationBoundaryLocus(boundary);
}

/** Project the next pre-publication action while delegating lane mechanics to the review-policy driver. */
export function projectPrePublicationReview(
  input: unknown,
  postAttestContinuation: PublishedPostAttestContinuation,
  nativeBoundary?: NativePrePublicationBoundary,
): PrePublicationReviewEnvelope {
  const request = PrePublicationReviewRequestSchema.parse(input);
  const nativeTerminus = request.standard.terminus;
  if (nativeTerminus?.schemaVersion === 2 && nativeBoundary?.terminus !== nativeTerminus.decisionKey) {
    throw new Error("Native terminus requires its matching boundary key; recompose the boundary on its owning backend.");
  }
  if (request.selfReview === "pending") {
    return envelope(request, {
      locus: "candidate-review-pending",
      nextAction: action(request.workUnit, "run-self-review", "Run the active author self-review method."),
    }, nativeBoundary);
  }

  const standard = resolveReviewPolicy(request.standard);
  if (request.pendingResponse.standard !== null) {
    return pendingResponseEnvelope(request, standard, request.pendingResponse.standard, nativeBoundary);
  }
  if (standard.state === "findings") return policyEnvelope(request, standard, nativeBoundary);
  if (!isSettledStandard(standard.state)) return policyEnvelope(request, standard, nativeBoundary);
  const reservation = standard.state === "awaiting-change-request"
    ? createStandardReviewReservation(request, firstWaitingSource(standard.payload.waitingSources))
    : null;
  const resolvedTerminus = standard.state === "owner-accepted" ? standard.payload.terminus : null;
  const terminus = resolvedTerminus?.schemaVersion === 1 ? resolvedTerminus : null;

  if (request.candidate.convergenceVerification === "pending") {
    return envelope(request, {
      locus: "candidate-convergence-verification-pending",
      nextAction: nativeBoundary === undefined
        ? createRunConvergenceVerificationAction(request.workUnit, request.candidate.convergenceScope,
          PostAttestContinuationSchema.parse(postAttestContinuation))
        : createRunConvergenceVerificationAction(request.workUnit, request.candidate.convergenceScope, postAttestContinuation, 2),
      reservation,
      terminus,
    }, nativeBoundary);
  }
  return envelope(request, {
    locus: "candidate-publish-ready",
    nextAction: action(request.workUnit, "publish-candidate", "Publish the current Candidate."),
    reservation,
    terminus,
  }, nativeBoundary);
}

/** Already-resolved native authority carried by the emitted boundary. */
interface NativePrePublicationBoundary {
  terminus: z.infer<typeof CanonicalDigestSchema> | null;
  readinessBinding: z.infer<typeof CanonicalDigestSchema> | null;
}

export const CandidateDeltaVerificationProjectionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  candidateId: CandidateIdSchema,
  oldTarget: CandidateLineageTargetSchema,
  newTarget: CandidateLineageTargetSchema,
  delta: CandidateSubjectDeltaSchema,
  priorEvidenceRefs: z.array(ReviewEvidenceReferenceSchema),
  allowedApplicability: z.tuple([
    z.literal("targeted"),
    z.literal("focused"),
    z.literal("full"),
  ]),
});
export type CandidateDeltaVerificationProjection = z.infer<typeof CandidateDeltaVerificationProjectionSchema>;

/** Supply the exact Candidate delta and prior evidence before performed verification is recorded. */
export function projectCandidateDeltaVerification(input: {
  record: CandidateManagedRecordV1;
  current: z.input<typeof CandidateLineageTargetSchema>;
  oldTarget: z.input<typeof CandidateLineageTargetSchema>;
}): CandidateDeltaVerificationProjection {
  const record = CandidateManagedRecordV1Schema.parse(input.record);
  const current = CandidateLineageTargetSchema.parse(input.current);
  const oldTarget = CandidateLineageTargetSchema.parse(input.oldTarget);
  return CandidateDeltaVerificationProjectionSchema.parse({
    schemaVersion: 1,
    candidateId: record.attestation.candidateId,
    oldTarget,
    newTarget: current,
    delta: diffCandidateSubjectSnapshots(oldTarget.subject, current.subject),
    priorEvidenceRefs: [
      record.attestation.verificationEvidenceRef,
      ...candidateReviewResponses(record).flatMap(({ verificationEvidenceRefs }) => verificationEvidenceRefs),
      ...record.lineageAttestations.map(({ verificationEvidenceRef }) => verificationEvidenceRef),
    ],
    allowedApplicability: ["targeted", "focused", "full"],
  });
}

export const RecordCandidateVerifiedResponseInputSchema = z.strictObject({
  projection: CandidateDeltaVerificationProjectionSchema,
  dispositionId: CandidateIdSchema,
  approvedBy: z.string().trim().min(1),
  appliedBy: z.string().trim().min(1),
  approvedVerification: CandidateVerificationApplicabilitySchema.optional(),
  applicability: CandidateVerificationApplicabilitySchema,
  verificationEvidenceRefs: z.array(ReviewEvidenceReferenceSchema).min(1),
});

/** Record one performed verification and any approved scope supplied by the response boundary. */
export function recordCandidateVerifiedResponse(input: unknown): CandidateReviewResponseEvidenceV1 {
  const request = RecordCandidateVerifiedResponseInputSchema.parse(input);
  const exactDelta = diffCandidateSubjectSnapshots(
    request.projection.oldTarget.subject,
    request.projection.newTarget.subject,
  );
  if (!sameDelta(exactDelta, request.projection.delta)) {
    throw new Error("Candidate delta verification projection does not match its exact targets");
  }
  const transitionInput = {
    candidateId: request.projection.candidateId,
    oldTarget: request.projection.oldTarget,
    newTarget: request.projection.newTarget,
    dispositionId: request.dispositionId,
    approvedBy: request.approvedBy,
    appliedBy: request.appliedBy,
    ...(request.approvedVerification === undefined
      ? {}
      : { approvedVerification: request.approvedVerification }),
    applicability: request.applicability,
    verificationEvidenceRefs: request.verificationEvidenceRefs,
    implementationChanged: deltaChanged(exactDelta),
  };
  return createCandidateReviewResponseEvidence(transitionInput);
}

function policyEnvelope(
  request: PrePublicationReviewRequest,
  policy: z.infer<typeof ReviewResolveEnvelopeSchema>,
  nativeBoundary?: NativePrePublicationBoundary,
): PrePublicationReviewEnvelope {
  const findings = policy.state === "findings";
  const interactionText = findings
    ? `Disposition and respond to the standard review findings as one bounded increment.`
    : `Continue the standard review from the typed policy result '${policy.state}'.`;
  return envelope(request, {
    locus: findings ? "candidate-fix-pending" : "candidate-review-pending",
    nextAction: ContinuePrePublicationActionSchema.parse(
      action(request.workUnit, "continue-pre-publication-review", interactionText),
    ),
    policy,
  }, nativeBoundary);
}

function pendingResponseEnvelope(
  request: PrePublicationReviewRequest,
  policy: z.infer<typeof ReviewResolveEnvelopeSchema>,
  source: z.infer<typeof ReviewResponseSettlementSourceSchema>,
  nativeBoundary?: NativePrePublicationBoundary,
): PrePublicationReviewEnvelope {
  const terminal = request.standard.attempts.at(-1);
  if (terminal?.outcome !== "findings") {
    throw new Error("pending review response requires its terminal findings producer");
  }
  return envelope(request, {
    locus: "candidate-fix-pending",
    nextAction: ContinuePrePublicationActionSchema.parse({
      kind: "continue-pre-publication-review",
      command: "arc review respond -",
      responseOperationId: terminal.reviewOperationId,
      responseSource: source,
      interactionText: `Complete the standard review findings response, then resume pre-publication review.`,
    }),
    policy,
  }, nativeBoundary);
}

function envelope(
  request: PrePublicationReviewRequest,
  projection: Pick<PrePublicationReviewEnvelope, "locus">
    & { nextAction: PrePublicationNextAction | z.infer<typeof RunConvergenceVerificationActionV2Schema> }
    & Partial<Pick<PrePublicationReviewEnvelope, "policy" | "reservation" | "terminus">>,
  nativeBoundary?: NativePrePublicationBoundary,
): PrePublicationReviewEnvelope {
  return PrePublicationReviewEnvelopeSchema.parse({
    schemaVersion: nativeBoundary === undefined ? 1 : 2,
    mode: "pre-publication-review",
    workUnit: request.workUnit,
    candidateId: request.candidateId,
    candidateSubjectDigest: request.candidate.subjectDigest,
    target: request.target,
    ...(request.responseBinding === undefined ? {} : { responseBinding: request.responseBinding }),
    policy: null,
    reservation: null,
    terminus: null,
    ...projection,
    ...(nativeBoundary === undefined ? {} : { terminus: nativeBoundary.terminus,
      ...(projection.locus === "candidate-publish-ready"
        ? { readinessBinding: nativeBoundary.readinessBinding } : {}) }),
  });
}

function action(
  workUnit: string,
  kind: RoutinePrePublicationNextAction["kind"],
  interactionText: string,
): RoutinePrePublicationNextAction {
  const command = kind === "publish-candidate"
    ? `arc publish ${workUnit} --json`
    : `arc review pre-publication ${workUnit}`;
  return z.union([
    RunSelfReviewActionSchema,
    ContinuePrePublicationActionSchema,
    PublishCandidateActionSchema,
  ]).parse({ kind, command, interactionText });
}

function isSettledStandard(state: z.infer<typeof ReviewResolveEnvelopeSchema>["state"]): boolean {
  return state === "no-op"
    || state === "pass-complete"
    || state === "awaiting-change-request"
    || state === "owner-accepted";
}

function sameDelta(
  left: z.infer<typeof CandidateSubjectDeltaSchema>,
  right: z.infer<typeof CandidateSubjectDeltaSchema>,
): boolean {
  return left.added.join("\0") === right.added.join("\0")
    && left.removed.join("\0") === right.removed.join("\0")
    && left.changed.join("\0") === right.changed.join("\0");
}

function deltaChanged(delta: z.infer<typeof CandidateSubjectDeltaSchema>): boolean {
  return delta.added.length > 0 || delta.removed.length > 0 || delta.changed.length > 0;
}

function firstWaitingSource(sources: readonly string[]): string {
  const source = sources[0];
  if (source === undefined) throw new Error("awaiting-change-request requires one reserved source");
  return source;
}

function createStandardReviewReservation(
  request: PrePublicationReviewRequest,
  sourceId: string,
): StandardReviewReservationV1 {
  const fields = {
    schemaVersion: 1 as const,
    semanticsVersion: "standard-review-reservation/v1" as const,
    candidateId: request.candidateId,
    sourceId,
    target: request.reservationTarget,
    obligation: request.standard.standardReview,
  };
  return buildStandardReviewReservation({
    candidateId: fields.candidateId,
    sourceId: fields.sourceId,
    sources: request.standard.sources,
    target: fields.target,
    obligation: fields.obligation,
  });
}
