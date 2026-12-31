/** Exact-target review, check, and base-status reduction. */

import { ContinueSingletonReviewActionSchema } from "../../lib/store/kinds/review/integration-boundary/singleton.js";
import { projectDeliveryReviewCursor } from "./status-delivery-cursor.js";
import { OpenCodeLookSchema, ReviewClosureSchema, ReviewComparisonSchema, StandingAcceptedStopSchema } from "./review-closure-schema.js";
import { LaterReviewSourceSchema } from "./policy/review-source-eligibility.js";
import { projectDeliveryTerminusOffer, type DeliveryTerminusOfferBinding } from "./status-terminus-offer.js";
import { singletonNeedsLocalPrepare, SingletonLocalPrepareActionSchema, projectSingletonLocalPrepareAction } from "./singleton-local-prepare-action.js";
import type { StandardReviewObligationProjection } from "./policy/standard-review-projection-schema.js";
import { projectHostedIncrementalRefusal, projectReviewDriverRefusal, ReviewDriverRefusalReasonSchema, ReviewDriverRefusalSchema } from "./status-driver-refusal.js";
import { carryReviewStatusRetry, reviewStatusRouteArgv, routeDischargeCoverageOffer, type ReviewStatusRoute } from "./status-route.js";
import { z } from "zod";
import { createLiveReviewDecisionPort } from "../../lib/store/kinds/review/decision/access.js";
import { reviewFactListingError } from "../../lib/store/kinds/review/fact-access.js";
import type { OwnerIdentity } from "../../lib/store/identity.js";
import { additionalPassBasis, sameAdditionalPassBasis } from "./policy/review-additional-pass.js";
import type { ReviewInvocationContext } from "./runtime/invocation.js";
import type { ReviewSubjectResolution } from "./core/review-subject.js";
import type { ReviewStatusPolicyJudgment } from "./status-judgment.js";
import { PublishedContinuePrePublicationActionSchema } from "./policy/integration-boundary-locus-shared.js";
import type { UnreservedReviewObligation } from "./status-unreserved-obligation.js";
import { refineObligationLevel, ReviewStatusObligationLevelSchema, stateObligationLevel, type BoundObligationLevel }
  from "./status-obligation-level.js";
import { NativeReviewOperationRefSchema, nativeReviewOperationReferenceMatches } from "./core/review-operation-reference.js";

import {
  BaseMovementObservationSchema,
  composeEvidenceDelta,
  reduceEvidenceApplicability,
  type BaseMovementObservation,
} from "../../lib/evidence-applicability/index.js";

import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import {
  DeliveryReviewMemberVehicleSchema,
  sameDeliveryReviewMemberIdentity,
  sameDeliveryReviewMemberVehicle,
  type DeliveryReviewMemberVehicle,
} from "../../lib/delivery/review-vehicle.js";
import type { DeliveryTerminalCoordinateAdvanceProof } from
  "../../lib/delivery/public-review-continuation.js";
import { ChangeRequestTargetRefSchema, type LocalHeadAdvance } from "./change-request.js";
import {
  SpineRemedySchema,
  checkpointResumeArgv,
  spineRemedy,
  type SpineRemedy,
} from "../integration/spine-refusal.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import type { IncrementalReviewScope } from "./core/incremental-review-scope.js";
import {
  type HostedProviderId,
  HostedProviderIdSchema,
  HostedReviewCoverageSchema,
  HostedRequestEnvelopeSchema,
  type HostedRequestEnvelope,
  HostedTargetSchema,
  type HostedReviewCoverage,
} from "./hosted/request.js";
import { composeHostedRequest, HostedRequestCommandInputSchema } from "./runtime/hosted-request-input.js";
import { composeOwedHostedReadRequest, type OwedPullRequestRead } from "./runtime/owed-hosted-read-request.js";
import { HostedAwaitEnvelopeSchema } from "./hosted/await.js";
import { ErrandReviewContinuationDecisionSchema } from "./errand-review-continuation.js";
import { HostReviewStatusSchema, type HostReviewStatus } from "./host-review.js";
import { ReviewContributionApplicabilityResultSchema } from
  "./policy/review-contribution-applicability.js";
import {
  ReviewApplicabilityDecisionProjectionSchema,
  ReviewApplicabilitySelectionBatchOfferSchema,
  ReviewApplicabilitySelectionOfferSchema,
} from "./policy/review-applicability-resolution.js";
import { ReviewContinuationSchema, type ReviewContinuation } from "./core/review-continuation.js";
import { criteriaRecordRemedy } from "./core/criteria-record-remedy.js";
import { HostedFindingsResponsePlanSchema } from "./core/response-plan-schema.js";
import {
  ReviewAdditionalPassAuthorizationSchema,
  type ReviewAdditionalPassAuthorization,
  type ReviewCeilingOverride,
  type ReviewResolveEnvelope,
} from "./policy/review-policy-driver.js";
import { StandardReviewCeilingOverrideSchema } from "./policy/review-ceiling-override.js";
import {
  StandardDeliveryLocalReviewAdmissionSchema,
  DeliveryLocalReviewScopeSelectionSchema,
  DeliveryLocalReviewSelectionSchema,
} from "./policy/delivery-local-review-admission.js";
import {
  DeliveryReviewTerminusAcceptanceActionSchema,
} from "./policy/delivery-review-terminus.js";
import type { ResolvedDeliveryReviewMemberTerminus } from "./policy/review-terminus.js";
import {
  LiveRunConvergenceVerificationActionSchema,
  RunSelfReviewActionSchema,
} from "./policy/integration-boundary-locus.js";
import {
  ReviewCoverageSelectionActionSchema,
  selectReviewCoverageChoice,
  type ReviewCoverageSelectionAction,
} from "./policy/review-coverage-selection.js";

const ObjectIdSchema = GitObjectIdSchema;
export const ReviewStatusSourceIdSchema = z.union([
  HostedProviderIdSchema,
  z.literal("delegated-agent"),
]);
const BlockedReviewApplicabilitySchema = ReviewContributionApplicabilityResultSchema.refine(
  (projection) => projection.state !== "applicable" && projection.state !== "decision-required",
  "blocked review applicability must carry a closed non-decision result",
);
const ReviewApplicabilitySelectionActionSchema = z.union([
  ReviewApplicabilitySelectionOfferSchema,
  ReviewApplicabilitySelectionBatchOfferSchema,
]);

export const ReviewStatusTargetInputSchema = z.strictObject({
  target: ChangeRequestTargetRefSchema,
  ceilingOverride: StandardReviewCeilingOverrideSchema.optional(),
  additionalPassAuthorization: ReviewAdditionalPassAuthorizationSchema.optional(),
  coverage: HostedReviewCoverageSchema.optional(),
  sourceId: ReviewStatusSourceIdSchema.optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
});
export type ReviewStatusTargetInput = z.infer<typeof ReviewStatusTargetInputSchema>;
export const ReviewStatusWorkUnitInputSchema = z.strictObject({
  workUnitId: SlugSchema,
  ceilingOverride: StandardReviewCeilingOverrideSchema.optional(),
  additionalPassAuthorization: ReviewAdditionalPassAuthorizationSchema.optional(),
  coverage: HostedReviewCoverageSchema.optional(),
  sourceId: ReviewStatusSourceIdSchema.optional(),
});
export type ReviewStatusWorkUnitInput = z.infer<typeof ReviewStatusWorkUnitInputSchema>;

export const DeliveryReviewAttemptProgressSchema = z.strictObject({
  updatedAt: z.iso.datetime({ offset: true }),
  headSha: GitObjectIdSchema,
  sourceId: z.string().trim().min(1),
  outcome: z.string().trim().min(1),
  requestedCoverage: HostedReviewCoverageSchema,
  effectiveCoverage: HostedReviewCoverageSchema.nullable(),
  findingCount: z.number().int().nonnegative(),
  settledFindingCount: z.number().int().nonnegative(),
}).superRefine((attempt, context) => {
  if (attempt.settledFindingCount > attempt.findingCount) {
    context.addIssue({
      code: "custom",
      path: ["settledFindingCount"],
      message: "settled findings cannot exceed the attempt's finding count",
    });
  }
});

export const DeliveryReviewMemberProgressSchema = z.strictObject({
  completedPasses: z.number().int().nonnegative().optional(),
  completePasses: z.number().int().nonnegative(),
  passCeiling: z.number().int().positive(),
  attempts: z.array(DeliveryReviewAttemptProgressSchema),
}).superRefine((progress, context) => {
  if (progress.completedPasses !== undefined && progress.completePasses > progress.completedPasses) {
    context.addIssue({
      code: "custom",
      path: ["completePasses"],
      message: "complete passes cannot exceed completed logical passes",
    });
  }
});

export const DeliveryReviewConjunctionMemberSchema = z.strictObject({
  position: z.number().int().positive(),
  memberCount: z.number().int().positive(),
  chunkKey: SlugSchema,
  title: z.string().trim().min(1),
  target: HostedTargetSchema,
  vehicle: DeliveryReviewMemberVehicleSchema,
  state: z.enum(["discharged", "outstanding"]),
  detail: z.string().min(1),
  progress: DeliveryReviewMemberProgressSchema,
}).superRefine((member, context) => {
  if (member.position > member.memberCount) {
    context.addIssue({
      code: "custom",
      path: ["position"],
      message: "delivery review member position must fit the conjunction",
    });
  }
  if (member.target.headSha !== member.vehicle.head) {
    context.addIssue({
      code: "custom",
      path: ["target", "headSha"],
      message: "delivery review member target must match its vehicle head",
    });
  }
});

export const DeliveryReviewConjunctionSchema = z.strictObject({
  kind: z.literal("delivery"),
  status: z.enum(["discharged", "outstanding"]),
  members: z.array(DeliveryReviewConjunctionMemberSchema).min(1),
}).superRefine((conjunction, context) => {
  const discharged = conjunction.members.every((member) => member.state === "discharged");
  if ((conjunction.status === "discharged") !== discharged) {
    context.addIssue({
      code: "custom",
      path: ["status"],
      message: "delivery review conjunction status must match its complete member set",
    });
  }
  const first = conjunction.members[0];
  for (const [index, member] of conjunction.members.entries()) {
    if (member.position !== index + 1 || member.memberCount !== conjunction.members.length) {
      context.addIssue({
        code: "custom",
        path: ["members", index, "position"],
        message: "delivery review conjunction members must preserve complete plan order",
      });
    }
    if (first !== undefined
      && (member.vehicle.planId !== first.vehicle.planId
        || member.vehicle.workUnitId !== first.vehicle.workUnitId)) {
      context.addIssue({
        code: "custom",
        path: ["members", index, "vehicle"],
        message: "delivery review conjunction members must share one delivery identity",
      });
    }
  }
});
export type DeliveryReviewConjunction = z.infer<typeof DeliveryReviewConjunctionSchema>;

/** Select one uniquely exact member without granting review clearance. */
function selectExactDeliveryMember(
  target: z.infer<typeof ChangeRequestTargetRefSchema>,
  conjunction: DeliveryReviewConjunction,
): DeliveryReviewConjunction["members"][number] | null {
  const matches = conjunction.members.filter((member) =>
    member.target.repository.toLowerCase() === target.repository.toLowerCase()
      && member.target.headSha === target.headSha);
  return matches.length === 1 ? matches[0] ?? null : null;
}

/**
 * Select one uniquely exact discharged member from a delivery review conjunction.
 *
 * @param target - Exact member change-request target selected by the caller.
 * @param conjunction - Fresh routed review state for the complete delivery.
 * @returns The discharged selected member, or null when the binding is absent or ambiguous.
 */
export function selectDischargedDeliveryMember(
  target: z.infer<typeof ChangeRequestTargetRefSchema>,
  conjunction: DeliveryReviewConjunction,
): DeliveryReviewConjunction["members"][number] | null {
  const member = selectExactDeliveryMember(target, conjunction);
  return member?.state === "discharged" ? member : null;
}

export const DeliveryReviewCursorSchema = z.strictObject({
  status: z.enum(["outstanding", "discharged"]),
  completedMemberCount: z.number().int().nonnegative(),
  memberCount: z.number().int().positive(),
  currentMember: DeliveryReviewConjunctionMemberSchema.nullable(),
}).superRefine((cursor, context) => {
  if (cursor.completedMemberCount > cursor.memberCount
    || (cursor.currentMember === null) !== (cursor.status === "discharged")
    || (cursor.status === "discharged" && cursor.completedMemberCount !== cursor.memberCount)
    || (cursor.currentMember !== null
      && (cursor.currentMember.state !== "outstanding"
        || cursor.currentMember.memberCount !== cursor.memberCount))) {
    context.addIssue({
      code: "custom",
      message: "delivery review cursor must match its member completion state",
    });
  }
});

export const DeliveryLocalResumeActionSchema = z.strictObject({
  schemaVersion: z.literal(1),
  operationRef: NativeReviewOperationRefSchema.optional(),
  operationId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u),
}).refine(value => value.operationRef === undefined || nativeReviewOperationReferenceMatches(value.operationRef, value.operationId),
{ path: ["operationRef"], message: "reference must match the requested operation" });

const RoutedReviewCoverageRefusalSchema = z.strictObject({
  state: z.literal("blocked"),
  reason: z.enum(["coverage-unsupported", "coverage-selection-invalid"]),
  detail: z.string().min(1),
  conjunction: DeliveryReviewConjunctionSchema.refine(
    (conjunction) => conjunction.status === "outstanding",
    "a delivery review coverage refusal requires an outstanding conjunction",
  ),
});
const RoutedReviewCoverageRequiredSchema = z.strictObject({
  state: z.literal("coverage-required"),
  detail: z.string().min(1),
  conjunction: DeliveryReviewConjunctionSchema.refine(
    (conjunction) => conjunction.status === "outstanding",
    "coverage selection requires an outstanding delivery review conjunction",
  ),
  coverageSelectionAction: ReviewCoverageSelectionActionSchema,
});

/** the next step the publication boundary names while pre-publication review is outstanding */
const PrePublicationContinuationSchema = z.discriminatedUnion("kind", [
  ContinueSingletonReviewActionSchema,
  RunSelfReviewActionSchema,
  PublishedContinuePrePublicationActionSchema,
  LiveRunConvergenceVerificationActionSchema,
]);

export const RoutedReviewObligationSchema = z.union([
  z.strictObject({ state: z.literal("blocked"), scope: z.literal("singleton"),
    detail: z.string().min(1), closureBlocker: ReviewClosureSchema.shape.blockers.element }),
  z.strictObject({ state: z.literal("blocked"), scope: z.literal("singleton").optional(),
    detail: z.string().min(1), publicationRemedy: SpineRemedySchema }),
  z.strictObject({ state: z.literal("blocked"), scope: z.literal("errand"),
    detail: z.string().min(1), openLook: OpenCodeLookSchema,
    comparison: ReviewComparisonSchema.optional(), acceptedStop: StandingAcceptedStopSchema.optional() }),
  z.strictObject({
    state: z.enum(["settled", "review-required", "blocked"]),
    detail: z.string().min(1),
    comparison: ReviewComparisonSchema.optional(),
    acceptedStop: StandingAcceptedStopSchema.optional(),
    laterRead: LaterReviewSourceSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    prePublicationAction: PrePublicationContinuationSchema,
    comparison: ReviewComparisonSchema.optional(),
  }),
  z.strictObject({ state: z.literal("review-required"), detail: z.string().min(1), scope: z.literal("singleton"),
    singletonLocalAction: SingletonLocalPrepareActionSchema }),
  ReviewDriverRefusalSchema,
  ReviewDriverRefusalSchema.extend({ conjunction: DeliveryReviewConjunctionSchema }),
  RoutedReviewCoverageRefusalSchema,
  RoutedReviewCoverageRequiredSchema,
  z.strictObject({
    state: z.literal("settled"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "discharged",
      "settled delivery review requires a discharged conjunction",
    ),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery review requires an outstanding conjunction",
    ),
    action: HostedRequestEnvelopeSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    action: HostedRequestCommandInputSchema,
    laterRead: LaterReviewSourceSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("errand"),
    action: HostedRequestCommandInputSchema,
    comparison: ReviewComparisonSchema.optional(),
    laterRead: LaterReviewSourceSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("errand"),
    continuationDecision: ErrandReviewContinuationDecisionSchema,
    comparison: ReviewComparisonSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.enum(["singleton", "errand"]),
    awaitAction: HostedAwaitEnvelopeSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery hosted review await requires an outstanding conjunction",
    ),
    awaitAction: HostedAwaitEnvelopeSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery local review requires an outstanding conjunction",
    ),
    localAction: DeliveryLocalReviewSelectionSchema.safeExtend({ ceilingOverride: StandardReviewCeilingOverrideSchema.optional() }),
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    localResumeAction: DeliveryLocalResumeActionSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery local review resume requires an outstanding conjunction",
    ),
    localResumeAction: DeliveryLocalResumeActionSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    selectionAction: ReviewApplicabilitySelectionActionSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery review applicability requires an outstanding conjunction",
    ),
    selectionAction: ReviewApplicabilitySelectionActionSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    responsePlan: HostedFindingsResponsePlanSchema,
  }),
  z.strictObject({
    state: z.literal("review-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery findings response requires an outstanding conjunction",
    ),
    responsePlan: HostedFindingsResponsePlanSchema,
  }),
  z.strictObject({
    state: z.literal("approval-required"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "delivery review ceiling approval requires an outstanding conjunction",
    ),
    consequence: StandardReviewCeilingOverrideSchema,
  }),
  z.strictObject({
    state: z.literal("approval-required"),
    detail: z.string().min(1),
    scope: z.literal("errand"),
    consequence: StandardReviewCeilingOverrideSchema,
    comparison: ReviewComparisonSchema.optional(),
  }),
  z.strictObject({
    state: z.literal("approval-required"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    consequence: StandardReviewCeilingOverrideSchema,
  }),
  z.strictObject({
    state: z.literal("applicability-blocked"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    applicability: BlockedReviewApplicabilitySchema,
  }),
  z.strictObject({
    state: z.literal("applicability-blocked"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "blocked review applicability requires an outstanding conjunction",
    ),
    applicability: BlockedReviewApplicabilitySchema,
  }),
  z.strictObject({
    state: z.literal("applicability-conflict"),
    detail: z.string().min(1),
    scope: z.literal("singleton"),
    applicability: ReviewApplicabilityDecisionProjectionSchema,
  }),
  z.strictObject({
    state: z.literal("applicability-conflict"),
    detail: z.string().min(1),
    conjunction: DeliveryReviewConjunctionSchema.refine(
      (conjunction) => conjunction.status === "outstanding",
      "conflicting review applicability requires an outstanding conjunction",
    ),
    applicability: ReviewApplicabilityDecisionProjectionSchema,
  }),
]);
export type RoutedReviewObligation = z.infer<typeof RoutedReviewObligationSchema>;

interface ReviewApplicabilityContext {
  readonly workUnitId: string;
  readonly expectedRecordVersion: string;
  readonly candidateId: string;
}

interface ReviewDischargeIntervention {
  readonly terminalPolicyState?: ReviewResolveEnvelope["state"];
  readonly detail: string;
  readonly requestCoverage?: HostedReviewCoverage;
  readonly applicability?: z.infer<typeof ReviewContributionApplicabilityResultSchema>;
  readonly equivalentApplicabilities?: readonly z.infer<typeof ReviewContributionApplicabilityResultSchema>[];
  readonly applicabilityAuthority?: "decision-required" | "blocked";
  readonly responsePlan?: z.infer<typeof HostedFindingsResponsePlanSchema>;
  readonly awaitAction?: z.infer<typeof HostedAwaitEnvelopeSchema>;
  readonly localResumeAction?: z.infer<typeof DeliveryLocalResumeActionSchema>;
  readonly coverageSelectionAction?: ReviewCoverageSelectionAction;
}

/** Git-proved mechanical movement from one exact stored terminus vehicle to its current terminal target. */
export interface DeliveryReviewOwnerTerminusAdvance {
  readonly priorVehicle: DeliveryReviewMemberVehicle;
  readonly currentVehicle: DeliveryReviewMemberVehicle;
  readonly proof: DeliveryTerminalCoordinateAdvanceProof;
}

/**
 * Decide whether one exact stored Owner terminus discharges a delivery-member projection.
 *
 * @param input - Exact member target, current discharge state, and retained Owner termini.
 * @returns Whether the member is discharged by an exact, still-current Owner terminus.
 */
export function isDeliveryReviewMemberDischargedByOwnerTerminus(input: {
  readonly target: { readonly vehicle: DeliveryReviewMemberVehicle };
  readonly discharge: {
    readonly discharged: boolean;
    readonly nextSource: string | null;
    readonly terminalPolicyState?: ReviewResolveEnvelope["state"];
    readonly applicability?: z.infer<typeof ReviewContributionApplicabilityResultSchema>;
    readonly applicabilityAuthority?: "decision-required" | "blocked";
    readonly responsePlan?: z.infer<typeof HostedFindingsResponsePlanSchema>;
    readonly awaitAction?: z.infer<typeof HostedAwaitEnvelopeSchema>;
    readonly localResumeAction?: z.infer<typeof DeliveryLocalResumeActionSchema>;
    readonly coverageSelectionAction?: ReviewCoverageSelectionAction;
    readonly completedPasses: number;
  };
  readonly ownerTermini?: readonly ResolvedDeliveryReviewMemberTerminus[];
  readonly ownerTerminusAdvances?: readonly DeliveryReviewOwnerTerminusAdvance[];
}): boolean {
  const terminus = input.ownerTermini?.find((record) => {
    if (sameDeliveryReviewMemberVehicle(record.vehicle, input.target.vehicle)) return true;
    return input.ownerTerminusAdvances?.some((advance) => (
      sameDeliveryReviewMemberVehicle(record.vehicle, advance.priorVehicle)
      && sameDeliveryReviewMemberVehicle(input.target.vehicle, advance.currentVehicle)
      && sameDeliveryReviewMemberIdentity(advance.priorVehicle, advance.currentVehicle)
      && advance.proof.priorHead === advance.priorVehicle.head
      && advance.proof.currentHead === advance.currentVehicle.head
    )) ?? false;
  });
  const replayedApplicability = input.discharge.applicability?.state === "decision-required"
    && input.discharge.applicabilityAuthority !== "blocked";
  const coverageContinuation = input.discharge.terminalPolicyState === "coverage-required"
    || input.discharge.coverageSelectionAction !== undefined;
  const hasPendingIntervention = input.discharge.responsePlan !== undefined
    || input.discharge.awaitAction !== undefined
    || input.discharge.localResumeAction !== undefined
    || (!replayedApplicability && ((input.discharge.nextSource === null && !coverageContinuation)
      || (input.discharge.applicability !== undefined && input.discharge.applicability.state !== "applicable")));
  return terminus !== undefined
    && !input.discharge.discharged
    && !hasPendingIntervention
    && terminus.terminus.completedPasses === input.discharge.completedPasses;
}

function composeReviewDischargeIntervention(
  discharge: ReviewDischargeIntervention,
  applicabilityContext: ReviewApplicabilityContext | undefined,
  conjunction?: DeliveryReviewConjunction,
): RoutedReviewObligation | null {
  const subject = conjunction === undefined
    ? { scope: "singleton" as const }
    : { conjunction };
  if (discharge.applicability?.state === "decision-required"
    && discharge.applicabilityAuthority === "blocked") {
    return RoutedReviewObligationSchema.parse({
      state: "applicability-conflict",
      detail: discharge.detail,
      ...subject,
      applicability: discharge.applicability,
    });
  }
  if (discharge.applicability?.state === "decision-required") {
    if (applicabilityContext === undefined) {
      return {
        state: "blocked",
        detail: "The review applicability decision is missing its canonical Candidate coordinates.",
      };
    }
    const equivalent = discharge.equivalentApplicabilities?.filter(
      (projection): projection is z.infer<typeof ReviewApplicabilityDecisionProjectionSchema> => (
        projection.state === "decision-required"
      ),
    ) ?? [];
    return RoutedReviewObligationSchema.parse({
      state: "review-required",
      detail: discharge.detail,
      ...subject,
      selectionAction: {
        schemaVersion: 1,
        kind: equivalent.length < 2
          ? "review-applicability-selection"
          : "review-applicability-selection-batch",
        workUnitId: applicabilityContext.workUnitId,
        expectedRecordVersion: applicabilityContext.expectedRecordVersion,
        candidateId: applicabilityContext.candidateId,
        ...(equivalent.length < 2
          ? { projection: discharge.applicability }
          : { projections: equivalent }),
        choices: ["covered", "review-required"],
        interactionText: "Choose `covered` only when the exact residual is already covered; otherwise choose "
          + "`review-required`.",
      },
    });
  }
  if (discharge.applicability !== undefined
    && discharge.applicability.state !== "applicable") {
    return RoutedReviewObligationSchema.parse({
      state: "applicability-blocked",
      detail: discharge.detail,
      ...subject,
      applicability: discharge.applicability,
    });
  }
  if (discharge.responsePlan !== undefined) {
    return RoutedReviewObligationSchema.parse({
      state: "review-required",
      detail: discharge.detail,
      ...subject,
      responsePlan: discharge.responsePlan,
    });
  }
  if (discharge.awaitAction !== undefined) {
    return RoutedReviewObligationSchema.parse({
      state: "review-required",
      detail: discharge.detail,
      ...subject,
      awaitAction: discharge.awaitAction,
    });
  }
  if (discharge.localResumeAction !== undefined) {
    return RoutedReviewObligationSchema.parse({
      state: "review-required",
      detail: discharge.detail,
      ...subject,
      localResumeAction: discharge.localResumeAction,
    });
  }
  if (discharge.coverageSelectionAction !== undefined) {
    if (conjunction === undefined) {
      return {
        state: "blocked",
        detail: "Review coverage selection is unavailable without one exact delivery-member subject.",
      };
    }
    return RoutedReviewObligationSchema.parse({
      state: "coverage-required",
      detail: discharge.detail,
      conjunction,
      coverageSelectionAction: discharge.coverageSelectionAction,
    });
  }
  return null;
}

interface SingletonReviewRequest {
  readonly localCodeReaderUnavailable?: true;
  readonly launches?: boolean;
  readonly wholeTarget?: boolean;
  readonly standardReview?: StandardReviewObligationProjection;
  readonly target: z.infer<typeof HostedTargetSchema>;
  readonly admission: ReviewResolveEnvelope;
  readonly sourceId: string;
  readonly coverage: HostedReviewCoverage;
  readonly correctionScope?: IncrementalReviewScope;
  readonly ceilingOverride?: ReviewCeilingOverride;
  readonly additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
  readonly invocation?: HostedRequestEnvelope["invocation"];
}

/** Preserve the typed review intervention projected for one ordinary change-request target. */
export function composeSingletonReviewObligation(input: {
  readonly statusRoute?: ReviewStatusRoute;
  readonly discharge: ReviewDischargeIntervention & { readonly discharged: boolean };
  readonly applicabilityContext?: ReviewApplicabilityContext;
  readonly publication?: { workUnitId: string; ownerUid: string; headSha: string };
  readonly request?: SingletonReviewRequest;
  readonly owedRead?: OwedPullRequestRead;
}): RoutedReviewObligation {
  if (input.discharge.discharged) {
    return RoutedReviewObligationSchema.parse({
      state: "settled",
      detail: input.discharge.detail,
    });
  }
  const intervention = composeReviewDischargeIntervention(input.discharge, input.applicabilityContext);
  if (intervention !== null) return intervention;
  const boundary = input.publication ?? input.applicabilityContext;
  if (input.request !== undefined && boundary !== undefined) return composeSingletonRequest(input.request, input.discharge,
    input.statusRoute ?? { kind: "work-unit", workUnitId: boundary.workUnitId }, boundary, input.owedRead);
  return { state: "review-required", detail: input.discharge.detail };
}

function composeSingletonRequest(
  request: SingletonReviewRequest,
  discharge: ReviewDischargeIntervention,
  route: ReviewStatusRoute,
  boundary: ReviewApplicabilityContext | NonNullable<Parameters<typeof composeSingletonReviewObligation>[0]["publication"]>,
  owedRead?: OwedPullRequestRead,
): RoutedReviewObligation {
  const refusal = projectReviewDriverRefusal({ policy: request.admission, route });
  if (refusal !== null) return refusal;
  if (request.admission.state === "approval-required") {
    return RoutedReviewObligationSchema.parse({
      state: "approval-required",
      detail: discharge.detail,
      scope: "singleton",
      consequence: request.admission.payload.consequence,
    });
  }
  if (discharge.requestCoverage !== undefined && discharge.requestCoverage !== request.coverage) {
    return { state: "blocked", detail: "The singleton review coverage differs from the active pass." };
  }
  if (singletonNeedsLocalPrepare(request, discharge.terminalPolicyState)) {
    if (request.standardReview === undefined) return { state: "blocked",
      detail: "The singleton local-prepare action is missing its reserved obligation." };
    return RoutedReviewObligationSchema.parse({ state: "review-required", scope: "singleton", detail: discharge.detail,
      singletonLocalAction: projectSingletonLocalPrepareAction({ target: request.target,
        lineageBoundary: "ownerUid" in boundary ? boundary : { workUnitId: boundary.workUnitId, candidateId: boundary.candidateId },
        standardReview: request.standardReview, judgment: request }) });
  }
  if (request.admission.state !== "ready" || request.admission.nextAction !== "hosted-request"
    || request.admission.payload.sourceId !== request.sourceId) {
    return { state: "blocked", detail: "The standard-review driver did not admit the reserved singleton source." };
  }
  const provider = HostedProviderIdSchema.safeParse(request.sourceId);
  if (request.coverage === "incremental") return projectHostedIncrementalRefusal(route);
  if (!provider.success) {
    return { state: "blocked", detail: "The reserved singleton source cannot preserve the requested coverage." };
  }
  return RoutedReviewObligationSchema.parse({
    state: "review-required",
    detail: discharge.detail,
    scope: "singleton",
    action: singletonHostedAction(request, provider.data, owedRead),
  });
}

/** the singleton's hosted request, run as a follow-up of the launch that owes it where the closure owes the read */
function singletonHostedAction(request: SingletonReviewRequest, provider: HostedProviderId, owedRead?: OwedPullRequestRead) {
  const action = {
    target: request.target,
    provider,
    ceilingOverride: request.ceilingOverride,
    additionalPassAuthorization: request.additionalPassAuthorization,
    ...(request.invocation === undefined ? {} : { invocation: request.invocation }),
  };
  const { launches, wholeTarget, localCodeReaderUnavailable } = request;
  const judgment = { launch: launches, wholeTarget, localCodeReaderUnavailable };
  return (composeOwedHostedReadRequest(owedRead, action, judgment) ?? composeHostedRequest(action, judgment)).stdin;
}

/**
 * Compose the ordered delivery-member conjunction and its next executable hosted request.
 *
 * @param input - Ordered retained targets and each target's independently projected discharge.
 * @returns Settled conjunction, first-outstanding hosted action, or a contained blocked result.
 */
export function composeDeliveryReviewObligation(input: {
  readonly statusRoute?: ReviewStatusRoute;
  readonly passFailure?: z.infer<typeof ReviewDriverRefusalSchema> | null;
  targets: readonly {
    repository: string;
    pullRequest: number;
    headSha: string;
    vehicle: DeliveryReviewMemberVehicle;
    position: number;
    memberCount: number;
    chunkKey: string;
    title: string;
  }[];
  discharges: readonly {
    discharged: boolean;
    detail: string;
    nextSource: string | null;
    terminalPolicyState?: ReviewResolveEnvelope["state"];
    applicability?: z.infer<typeof ReviewContributionApplicabilityResultSchema>;
    equivalentApplicabilities?: readonly z.infer<typeof ReviewContributionApplicabilityResultSchema>[];
    applicabilityAuthority?: "decision-required" | "blocked";
    responsePlan?: z.infer<typeof HostedFindingsResponsePlanSchema>;
    awaitAction?: z.infer<typeof HostedAwaitEnvelopeSchema>;
    localResumeAction?: z.infer<typeof DeliveryLocalResumeActionSchema>;
    coverageSelectionAction?: ReviewCoverageSelectionAction;
    requestAdmission?: ReviewResolveEnvelope;
    requestCeilingOverride?: ReviewCeilingOverride;
    requestAdditionalPassAuthorization?: ReviewAdditionalPassAuthorization;
    requestScopeSelection?: z.infer<typeof DeliveryLocalReviewScopeSelectionSchema>;
    requestCoverage?: HostedReviewCoverage;
    correctionScope?: IncrementalReviewScope;
    completedPasses: number;
    completePasses: number;
    passCeiling: number;
    attemptHistory: readonly z.infer<typeof DeliveryReviewAttemptProgressSchema>[];
  }[];
  applicabilityContext?: {
    workUnitId: string;
    expectedRecordVersion: string;
    candidateId: string;
  };
  requestCoverage?: HostedReviewCoverage;
  requestInvocation?: { readonly mode: "force"; readonly sourceId: string };
  ownerTermini?: readonly ResolvedDeliveryReviewMemberTerminus[];
  ownerTerminusAdvances?: readonly DeliveryReviewOwnerTerminusAdvance[];
}): RoutedReviewObligation {
  if (input.targets.length === 0 || input.targets.length !== input.discharges.length) {
    return {
      state: "blocked",
      detail: "The delivery review conjunction could not be composed from a complete retained target set.",
    };
  }
  const effectiveDischarges = input.discharges.map((discharge, index) => {
    const target = input.targets[index];
    if (target === undefined || !isDeliveryReviewMemberDischargedByOwnerTerminus({
      target,
      discharge,
      ownerTermini: input.ownerTermini,
      ownerTerminusAdvances: input.ownerTerminusAdvances,
    })) return discharge;
    return {
      ...discharge,
      discharged: true,
      detail: "The Design Unit Owner accepted the standard-review terminus for this exact delivery-member head.",
      nextSource: null,
    };
  });
  const members = input.targets.map((target, index) => {
    const discharge = effectiveDischarges[index];
    if (discharge === undefined) throw new Error("delivery review discharge is unavailable");
    return {
      position: target.position,
      memberCount: target.memberCount,
      chunkKey: SlugSchema.parse(target.chunkKey),
      title: target.title,
      target: HostedTargetSchema.parse({
        repository: target.repository,
        pullRequest: target.pullRequest,
        headSha: target.headSha,
      }),
      vehicle: target.vehicle,
      state: discharge.discharged ? "discharged" as const : "outstanding" as const,
      detail: discharge.detail,
      progress: {
        completedPasses: discharge.completedPasses,
        completePasses: discharge.completePasses,
        passCeiling: discharge.passCeiling,
        attempts: [...discharge.attemptHistory],
      },
    };
  });
  const firstOutstandingIndex = effectiveDischarges.findIndex((discharge) => !discharge.discharged);
  if (firstOutstandingIndex < 0) {
    return RoutedReviewObligationSchema.parse({
      state: "settled",
      detail: "Every retained delivery-member review is discharged.",
      conjunction: { kind: "delivery", status: "discharged", members },
    });
  }
  const target = input.targets[firstOutstandingIndex];
  let discharge = effectiveDischarges[firstOutstandingIndex];
  if (input.passFailure != null) return RoutedReviewObligationSchema.parse({ ...input.passFailure,
    conjunction: { kind: "delivery", status: "outstanding", members } });
  const coverageSelection = discharge?.coverageSelectionAction === undefined
    ? null
    : selectReviewCoverageChoice(discharge.coverageSelectionAction, {
        sourceId: input.requestInvocation?.sourceId,
        coverage: input.requestCoverage,
      });
  if (coverageSelection?.state === "refused") return RoutedReviewObligationSchema.parse({
    state: "blocked", reason: "coverage-selection-invalid", detail: coverageSelection.detail,
    conjunction: { kind: "delivery", status: "outstanding", members },
  });
  const selectedCoverage = coverageSelection?.state === "selected" ? coverageSelection.choice : null;
  if (discharge !== undefined && selectedCoverage !== null) {
    discharge = {
      ...discharge,
      coverageSelectionAction: undefined,
      nextSource: selectedCoverage.sourceId,
      requestCoverage: selectedCoverage.coverage,
    };
  }
  if (discharge !== undefined) {
    const intervention = composeReviewDischargeIntervention(
      routeDischargeCoverageOffer(discharge, input.statusRoute),
      input.applicabilityContext,
      { kind: "delivery", status: "outstanding", members },
    );
    if (intervention !== null) return intervention;
  }
  if (discharge?.requestAdmission?.state === "approval-required") {
    return RoutedReviewObligationSchema.parse({
      state: "approval-required",
      detail: discharge.detail,
      conjunction: { kind: "delivery", status: "outstanding", members },
      consequence: discharge.requestAdmission.payload.consequence,
    });
  }
  if (target !== undefined && discharge?.requestAdmission !== undefined) {
    const statusRoute = input.statusRoute ?? { kind: "work-unit" as const, workUnitId: target.vehicle.workUnitId };
    const refusal = projectReviewDriverRefusal({ policy: discharge.requestAdmission, route: statusRoute,
      allowOwnerStop: statusRoute.kind === "work-unit" });
    if (refusal !== null) return RoutedReviewObligationSchema.parse({ ...refusal,
      conjunction: { kind: "delivery", status: "outstanding", members } });
  }
  if (target === undefined || discharge === undefined || discharge.nextSource === null) {
    return {
      state: "blocked",
      detail: "The first outstanding delivery member has no admissible reserved standard-review source.",
    };
  }
  if (discharge.requestAdmission === undefined) {
    return {
      state: "blocked",
      detail: "The first outstanding delivery member has no standard-review driver admission.",
    };
  }
  if (discharge.requestAdmission.state !== "ready") {
    return {
      state: "blocked",
      detail: `The standard-review driver refused a member review request (${discharge.requestAdmission.state}).`,
    };
  }
  if (discharge.requestAdmission.payload.sourceId !== discharge.nextSource) {
    return {
      state: "blocked",
      detail: "The discharge projection and standard-review driver selected different sources.",
    };
  }
  const additionalPassCoversCeiling = discharge.requestAdditionalPassAuthorization !== undefined
    && discharge.completePasses >= discharge.passCeiling;
  const authorizedCeiling = discharge.requestCeilingOverride !== undefined || additionalPassCoversCeiling;
  if (discharge.requestAdmission.payload.ceilingOverrideApplied !== authorizedCeiling) {
    return {
      state: "blocked",
      detail: "The standard-review driver and member review action disagree about ceiling-override admission.",
    };
  }
  if ((discharge.requestAdmission.payload.scope === "chunked")
    !== (discharge.requestScopeSelection !== undefined)) {
    return {
      state: "blocked",
      detail: "The standard-review driver and member review action disagree about chunked-scope admission.",
    };
  }
  if (discharge.requestCoverage !== undefined
    && input.requestCoverage !== undefined
    && discharge.requestCoverage !== input.requestCoverage) {
    return {
      state: "blocked",
      detail: "The requested review coverage does not match the active logical pass.",
    };
  }
  const requestCoverage = discharge.requestCoverage ?? input.requestCoverage ?? "complete";
  if (discharge.requestAdmission.nextAction === "local-prepare") {
    if (discharge.nextSource !== "delegated-agent") {
      return {
        state: "blocked",
        detail: "The standard-review driver selected an unsupported local review source.",
      };
    }
    if (requestCoverage === "incremental" && discharge.correctionScope === undefined) {
      return RoutedReviewObligationSchema.parse({
        state: "blocked",
        reason: "coverage-unsupported",
        detail: "The selected local review carrier cannot preserve explicit incremental coverage.",
        conjunction: { kind: "delivery", status: "outstanding", members },
      });
    }
    return RoutedReviewObligationSchema.parse({
      state: "review-required",
      detail: discharge.detail,
      conjunction: { kind: "delivery", status: "outstanding", members },
      localAction: {
        schemaVersion: 1,
        sourceId: "delegated-agent",
        target: HostedTargetSchema.parse({
          repository: target.repository,
          pullRequest: target.pullRequest,
          headSha: target.headSha,
        }),
        vehicle: target.vehicle,
        pass: discharge.requestAdmission.payload.pass,
        requestedCoverage: requestCoverage,
        ...(discharge.requestCeilingOverride === undefined
          ? {}
          : { ceilingOverride: discharge.requestCeilingOverride }),
        ...(discharge.requestAdditionalPassAuthorization === undefined ? {}
          : { additionalPassAuthorization: discharge.requestAdditionalPassAuthorization }),
        ...(discharge.requestScopeSelection === undefined
          ? {}
          : { scopeSelection: discharge.requestScopeSelection }),
        ...(requestCoverage !== "incremental" || discharge.correctionScope === undefined
          ? {}
          : { correctionScope: discharge.correctionScope }),
      },
    });
  }
  const provider = HostedProviderIdSchema.safeParse(discharge.nextSource);
  if (!provider.success) {
    return {
      state: "blocked",
      detail: `The next reserved source \`${discharge.nextSource}\` is not a hosted request provider.`,
    };
  }
  if (requestCoverage === "incremental") {
    return RoutedReviewObligationSchema.parse({
      ...projectHostedIncrementalRefusal(input.statusRoute ?? { kind: "work-unit", workUnitId: target.vehicle.workUnitId }),
      conjunction: { kind: "delivery", status: "outstanding", members },
    });
  }
  return RoutedReviewObligationSchema.parse({
    state: "review-required",
    detail: discharge.detail,
    conjunction: { kind: "delivery", status: "outstanding", members },
    action: {
      schemaVersion: 1,
      target: HostedTargetSchema.parse({
        repository: target.repository,
        pullRequest: target.pullRequest,
        headSha: target.headSha,
      }),
      provider: provider.data,
      coverage: requestCoverage,
      vehicle: target.vehicle,
      ...(input.requestInvocation === undefined ? {} : { invocation: input.requestInvocation }),
      ...(discharge.requestCeilingOverride === undefined
        ? {}
        : { ceilingOverride: discharge.requestCeilingOverride }),
      ...(discharge.requestAdditionalPassAuthorization === undefined ? {}
        : { additionalPassAuthorization: discharge.requestAdditionalPassAuthorization }),
    },
  });
}

export const RequiredCheckStatusSchema = z.enum(["green", "pending", "failed", "not-required", "unreported", "unavailable"]);
export type RequiredCheckStatus = z.infer<typeof RequiredCheckStatusSchema>;
const ReviewStatusMovementSchema = z.enum(["disjoint", "overlapping", "unknown"]);

const ReviewStatusBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-status"),
  target: ChangeRequestTargetRefSchema,
  requiredChecks: RequiredCheckStatusSchema,
  requiredChecksDetail: z.string().min(1).optional(),
  hostReview: HostReviewStatusSchema,
  routedObligation: RoutedReviewObligationSchema,
  currentBaseOid: GitObjectIdSchema.nullable(),
  movement: ReviewStatusMovementSchema,
  baseMovement: BaseMovementObservationSchema.nullable(),
  baseMovementDetail: z.string().trim().min(1).optional(),
  baseMovementCause: z.enum(["read-failed", "ambiguous", "unrelated"]).optional(),
  deliveryCursor: DeliveryReviewCursorSchema.optional(),
  localReadRequired: z.boolean().optional(),
  obligationLevel: ReviewStatusObligationLevelSchema.optional(),
};

const ReviewStatusSettledSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("settled"),
  nextAction: z.literal("continue-reconcile"),
  /** the checkpoint a design unit outside a delivery plan lands through next */
  continuation: SpineRemedySchema.optional(),
});
const ReviewStatusLocalCurrentSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("local-review-current"),
  nextAction: z.literal("none"),
  localReadRequired: z.literal(false),
});
const ReviewStatusMemberDischargedSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("member-discharged"),
  nextAction: z.literal("continue-reconcile"),
  selectedMember: DeliveryReviewConjunctionMemberSchema,
}).superRefine((result, context) => {
  const selected = "conjunction" in result.routedObligation
    ? selectDischargedDeliveryMember(result.target, result.routedObligation.conjunction)
    : null;
  if (selected === null || result.selectedMember.state !== "discharged"
    || !sameDeliveryReviewMemberVehicle(result.selectedMember.vehicle, selected.vehicle)
    || result.selectedMember.target.pullRequest !== selected.target.pullRequest
    || result.selectedMember.target.repository.toLowerCase() !== selected.target.repository.toLowerCase()
    || result.selectedMember.target.headSha !== selected.target.headSha) {
    context.addIssue({
      code: "custom",
      path: ["selectedMember"],
      message: "selected landing member must match one discharged exact delivery target",
    });
  }
});
const ReviewStatusRunReviewSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("run-review"),
});
const ReviewStatusPrePublicationSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("continue-pre-publication"),
  action: PrePublicationContinuationSchema,
});
const ReviewStatusHostedRequestSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("review-hosted-request"),
  action: HostedRequestCommandInputSchema,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
const ReviewStatusContinuationDecisionSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("decide-review-continuation"),
  decision: ErrandReviewContinuationDecisionSchema,
});
const ReviewStatusHostedAwaitSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("review-hosted-await"),
  action: HostedAwaitEnvelopeSchema,
});
const ReviewStatusLocalPrepareSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("review-local-prepare"),
  action: StandardDeliveryLocalReviewAdmissionSchema,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
const ReviewStatusSingletonLocalPrepareSchema = z.strictObject({
  ...ReviewStatusBaseShape, state: z.literal("review-required"), nextAction: z.literal("review-singleton-local-prepare"),
  action: SingletonLocalPrepareActionSchema,
});
const ReviewStatusLocalResumeSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("review-local-resume"),
  action: DeliveryLocalResumeActionSchema,
});
const ReviewStatusApplicabilitySelectionSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("resolve-review-applicability"),
  selectionAction: ReviewApplicabilitySelectionActionSchema,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
const ReviewStatusFindingsResponseSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("review-required"),
  nextAction: z.literal("respond-to-findings"),
  responsePlan: HostedFindingsResponsePlanSchema,
});
const ReviewStatusCeilingApprovalSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("approval-required"),
  nextAction: z.literal("obtain-ceiling-override"),
  consequence: StandardReviewCeilingOverrideSchema,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
const ReviewStatusApplicabilityRerunSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("applicability-rerun"),
  nextAction: z.literal("rerun-checkpoint"),
  applicability: BlockedReviewApplicabilitySchema,
});
const ReviewStatusApplicabilityUnsupportedSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("applicability-unsupported"),
  nextAction: z.literal("upgrade"),
  applicability: BlockedReviewApplicabilitySchema,
});
const ReviewStatusApplicabilityBlockedSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.enum(["applicability-failed", "applicability-unavailable"]),
  detail: z.string().trim().min(1),
  remedy: SpineRemedySchema,
  applicability: BlockedReviewApplicabilitySchema,
});
const ReviewStatusApplicabilityConflictSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.literal("applicability-selection-conflict"),
  detail: z.string().trim().min(1),
  remedy: SpineRemedySchema,
  applicability: ReviewApplicabilityDecisionProjectionSchema,
});
const ReviewStatusChecksPendingSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("checks-pending"),
  nextAction: z.literal("rerun-checkpoint"),
});
const ReviewStatusCheckpointActionSchema = z.strictObject({
  command: z.literal("rerun-checkpoint"),
  workUnit: SlugSchema,
});
const ReviewStatusBaseMovedShape = {
  ...ReviewStatusBaseShape,
  state: z.literal("base-moved"),
  nextAction: z.literal("rerun-checkpoint"),
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
};
const ReviewStatusBaseMovedSchema = z.union([
  z.strictObject({
    ...ReviewStatusBaseMovedShape,
    checkpointAction: ReviewStatusCheckpointActionSchema,
  }),
  z.strictObject({
    ...ReviewStatusBaseMovedShape,
    terminalExplanation: z.string().trim().min(1),
  }),
]);
const ReviewStatusBlockedSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.enum(["stale-target", "checks-failed", "status-unavailable", "base-unrelated", "review-look-open"]),
  detail: z.string().trim().min(1),
  remedy: ReviewContinuationSchema,
});
const ReviewStatusCoverageRefusalSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  routedObligation: RoutedReviewCoverageRefusalSchema,
  deliveryCursor: DeliveryReviewCursorSchema.refine(
    (cursor) => cursor.status === "outstanding" && cursor.currentMember !== null,
    "a delivery review coverage refusal requires an outstanding delivery cursor",
  ),
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.enum(["coverage-unsupported", "coverage-selection-invalid"]),
  detail: z.string().trim().min(1),
  remedy: SpineRemedySchema,
});
const ReviewStatusCoverageRequiredSchema = z.strictObject({
  ...ReviewStatusBaseShape,
  routedObligation: RoutedReviewCoverageRequiredSchema,
  deliveryCursor: DeliveryReviewCursorSchema.refine(
    (cursor) => cursor.status === "outstanding" && cursor.currentMember !== null,
    "coverage selection requires an outstanding delivery cursor",
  ),
  state: z.literal("coverage-required"),
  nextAction: z.literal("select-coverage"),
  coverageSelectionAction: ReviewCoverageSelectionActionSchema,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
const ReviewStatusDriverRefusalSchema = z.strictObject({
  ...ReviewStatusBaseShape, state: z.literal("blocked"), nextAction: z.literal("stop"),
  reason: ReviewDriverRefusalReasonSchema, detail: z.string().min(1), remedy: SpineRemedySchema,
  applicability: ReviewDriverRefusalSchema.shape.applicability,
  terminusAction: DeliveryReviewTerminusAcceptanceActionSchema.optional(),
});
export type ReviewStatusResult =
  | z.infer<typeof ReviewStatusSettledSchema>
  | z.infer<typeof ReviewStatusLocalCurrentSchema>
  | z.infer<typeof ReviewStatusMemberDischargedSchema>
  | z.infer<typeof ReviewStatusRunReviewSchema>
  | z.infer<typeof ReviewStatusPrePublicationSchema>
  | z.infer<typeof ReviewStatusHostedRequestSchema>
  | z.infer<typeof ReviewStatusContinuationDecisionSchema>
  | z.infer<typeof ReviewStatusHostedAwaitSchema>
  | z.infer<typeof ReviewStatusLocalPrepareSchema>
  | z.infer<typeof ReviewStatusSingletonLocalPrepareSchema>
  | z.infer<typeof ReviewStatusLocalResumeSchema>
  | z.infer<typeof ReviewStatusApplicabilitySelectionSchema>
  | z.infer<typeof ReviewStatusFindingsResponseSchema>
  | z.infer<typeof ReviewStatusCeilingApprovalSchema>
  | z.infer<typeof ReviewStatusApplicabilityRerunSchema>
  | z.infer<typeof ReviewStatusApplicabilityUnsupportedSchema>
  | z.infer<typeof ReviewStatusApplicabilityBlockedSchema>
  | z.infer<typeof ReviewStatusApplicabilityConflictSchema>
  | z.infer<typeof ReviewStatusChecksPendingSchema>
  | z.infer<typeof ReviewStatusBaseMovedSchema>
  | z.infer<typeof ReviewStatusCoverageRefusalSchema>
  | z.infer<typeof ReviewStatusCoverageRequiredSchema>
  | z.infer<typeof ReviewStatusDriverRefusalSchema>
  | z.infer<typeof ReviewStatusBlockedSchema>;
const ReviewStatusResultSchemaInternal: z.ZodType<ReviewStatusResult> = z.union([
  ReviewStatusSettledSchema,
  ReviewStatusLocalCurrentSchema,
  ReviewStatusMemberDischargedSchema,
  ReviewStatusRunReviewSchema,
  ReviewStatusPrePublicationSchema,
  ReviewStatusHostedRequestSchema,
  ReviewStatusContinuationDecisionSchema,
  ReviewStatusHostedAwaitSchema,
  ReviewStatusLocalPrepareSchema,
  ReviewStatusSingletonLocalPrepareSchema,
  ReviewStatusLocalResumeSchema,
  ReviewStatusApplicabilitySelectionSchema,
  ReviewStatusFindingsResponseSchema,
  ReviewStatusCeilingApprovalSchema,
  ReviewStatusApplicabilityRerunSchema,
  ReviewStatusApplicabilityUnsupportedSchema,
  ReviewStatusApplicabilityBlockedSchema,
  ReviewStatusApplicabilityConflictSchema,
  ReviewStatusChecksPendingSchema,
  ReviewStatusBaseMovedSchema,
  ReviewStatusCoverageRefusalSchema,
  ReviewStatusCoverageRequiredSchema,
  ReviewStatusDriverRefusalSchema,
  ReviewStatusBlockedSchema,
]).superRefine(refineObligationLevel);
export const ReviewStatusResultSchema: z.ZodType<ReviewStatusResult> = ReviewStatusResultSchemaInternal;

/** Bind an eligible delivery-member continuation to the exact Owner-terminus mutation offer. */
export function bindDeliveryReviewTerminusOffer(
  result: ReviewStatusResult,
  binding: DeliveryTerminusOfferBinding,
): ReviewStatusResult {
  const terminusAction = projectDeliveryTerminusOffer(result, binding);
  return terminusAction === undefined ? result : ReviewStatusResultSchema.parse({ ...result, terminusAction });
}

const ReviewStatusCommandFailureSchema = z.strictObject({
  schemaVersion: z.literal(1),
  mode: z.literal("review-status"),
  target: ChangeRequestTargetRefSchema.nullable(),
  requiredChecks: z.literal("unavailable"),
  routedObligation: z.strictObject({ state: z.literal("blocked"), detail: z.string().trim().min(1) }),
  currentBaseOid: z.null(),
  state: z.literal("blocked"),
  nextAction: z.literal("stop"),
  reason: z.enum(["invalid-input", "wrong-route", "status-unavailable"]),
  detail: z.string().trim().min(1),
  remedy: SpineRemedySchema,
});
export type ReviewStatusCommandResult = ReviewStatusResult | z.infer<typeof ReviewStatusCommandFailureSchema>;

export const ReviewStatusCommandResultSchema: z.ZodType<ReviewStatusCommandResult> = z.union([
  ReviewStatusResultSchema, ReviewStatusCommandFailureSchema,
]);

/** project the display after any exact terminus offer has bound its authority */
export function projectReviewStatusCommandResult(result: ReviewStatusCommandResult): ReviewStatusCommandResult {
  const display = ReviewStatusCommandResultSchema.parse(result);
  // the exact terminus offer already binds its completed looks before the display is projected
  if ("deliveryCursor" in display) {
    const member = display.deliveryCursor?.currentMember;
    if (member != null) delete member.progress.completedPasses;
  }
  if ("conjunction" in display.routedObligation) {
    for (const member of display.routedObligation.conjunction.members) delete member.progress.completedPasses;
  }
  return display;
}

export interface ReviewStatusObservation {
  actualHeadSha: string;
  /** the checkout head proved current for local review only */
  localRead?: { readonly headSha: string; readonly required: boolean };
  requiredChecksDetail?: string;
  requiredChecks: RequiredCheckStatus;
  hostReview?: HostReviewStatus;
  routedObligation: RoutedReviewObligation | UnreservedReviewObligation;
  /** the level the review terms read for this head set, where they owe review */
  obligationLevel?: BoundObligationLevel;
  currentBaseOid: string | null;
  baseContained: boolean;
  workUnitId?: string;
  /** the design unit whose own branch the target is, where no delivery plan holds it */
  singletonWorkUnitId?: string;
  baseMovement?: BaseMovementObservation | null;
  baseMovementDetail?: string;
}

export interface ReviewStatusPort {
  observe(
    target: z.infer<typeof ChangeRequestTargetRefSchema>,
    ceilingOverride?: ReviewCeilingOverride,
    coverage?: HostedReviewCoverage,
    sourceId?: string,
    additionalPassAuthorization?: ReviewAdditionalPassAuthorization,
    localCodeReaderUnavailable?: true,
  ): Promise<ReviewStatusObservation>;
}

/** check for the supplied choice under the exact owner before letting local status proceed */
async function hasSavedAdditionalPass(input: ReviewInvocationContext,
  owner: ReviewInvocationContext["workItem"], pass: ReviewAdditionalPassAuthorization): Promise<boolean> {
  if (owner === undefined || !input.store.capabilities.stateOffBranch) return false;
  const listing = await createLiveReviewDecisionPort(input.store, owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const basis = additionalPassBasis(pass);
  const repositoryId = await input.projectId();
  return listing.records.some(({ reference, value }) => {
    if (value.lane !== pass.lane || (pass.decisionKey !== undefined && reference.key !== pass.decisionKey)) return false;
    const { choice } = value;
    // a held choice follows its producer or stop across heads and later pass counts
    if (choice.kind === "held-additional-pass") return choice.repositoryId === repositoryId
      && sameAdditionalPassBasis(choice.basis, basis);
    if (choice.kind !== "extra-pass" || choice.precondition.kind !== "additional" || value.subject.headSha !== pass.target.headSha) return false;
    const { precedingProducerId, targetBinding } = choice.precondition;
    return choice.passCount === pass.completedPasses && basis?.kind === "producer" && basis.producerId === precedingProducerId
      && (targetBinding.kind === "call-target" || (targetBinding.repository.toLowerCase() === pass.target.repository.toLowerCase()
        && targetBinding.pullRequest === pass.target.pullRequest));
  });
}

function unsavedAdditionalPass(advance: LocalHeadAdvance, judgment: ReviewStatusPolicyJudgment,
  workUnitId: string | undefined): ReviewStatusObservation {
  const { target, candidate } = advance;
  const detail = "The additional review choice was not saved.";
  const publicationQuestion = candidate === null && workUnitId !== undefined;
  const correction = publicationQuestion ? "Give the choice at the publication question"
    : "Run the same command again once the pull request shows this head";
  const retry = publicationQuestion ? ["arc", "review", "pre-publication", workUnitId]
    : reviewStatusRouteArgv({ kind: "target", target });
  const publicationRemedy = carryReviewStatusRetry(spineRemedy(detail, correction, retry), judgment);
  return { actualHeadSha: target.headSha, requiredChecks: "unavailable", currentBaseOid: null, baseContained: false,
    routedObligation: { state: "blocked", detail, publicationRemedy } };
}

// stated here because importing the selection's type would bring its readers into every module that reaches status
type LocalErrand = { readonly kind: "none" } | { readonly kind: "matched"; readonly workItem?: OwnerIdentity };

/** refuse an unsaved choice when only local status can be read */
export async function observeLocalReviewStatus<Errand extends LocalErrand>(input: ReviewInvocationContext, subject: ReviewSubjectResolution,
  advance: LocalHeadAdvance, judgment: ReviewStatusPolicyJudgment | undefined,
  readLocal: (errand?: Errand) => Promise<ReviewStatusObservation>,
  readErrand?: () => Promise<Errand>): Promise<ReviewStatusObservation> {
  if (judgment?.additionalPassAuthorization === undefined) return readLocal();
  const errand = input.store.capabilities.stateOffBranch ? await readErrand?.() : undefined;
  const owner = errand?.kind === "matched" ? errand.workItem
    : subject.status === "resolved" ? subject.workItem ?? input.workItem : input.workItem;
  const saved = await hasSavedAdditionalPass(input, owner, judgment.additionalPassAuthorization).catch((cause: unknown) => {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    error.message = `The additional review choice could not be confirmed as saved. ${error.message}`;
    throw error;
  });
  if (saved) return readLocal(errand);
  return unsavedAdditionalPass(advance, judgment,
    errand?.kind !== "matched" && subject.status === "resolved" && subject.member === null ? subject.workUnitId : undefined);
}

function projectReviewBaseMovement(observation: ReviewStatusObservation): {
  movement: z.infer<typeof ReviewStatusMovementSchema>;
  baseMovement: BaseMovementObservation | null;
  baseMovementDetail?: string;
  baseMovementCause?: "read-failed" | "ambiguous" | "unrelated";
  carries: boolean;
} {
  if (observation.baseMovement === undefined || observation.baseMovement === null) {
    return {
      movement: "unknown",
      baseMovement: null,
      baseMovementDetail: observation.baseMovementDetail ?? "Base movement evidence is unavailable.",
      carries: false,
    };
  }
  const baseMovement = BaseMovementObservationSchema.parse(observation.baseMovement);
  const delta = composeEvidenceDelta({ cause: "base-movement", observation: baseMovement });
  const applicability = reduceEvidenceApplicability(delta, "review-clearance");
  if (delta.overlap.kind === "not-applicable") {
    throw new Error("Base movement must produce an overlap classification.");
  }
  return {
    movement: delta.overlap.kind,
    baseMovement,
    ...(observation.baseMovementDetail === undefined
      ? {}
      : { baseMovementDetail: observation.baseMovementDetail }),
    ...(delta.overlap.kind === "unknown" ? { baseMovementCause: delta.overlap.cause } : {}),
    carries: applicability.verdict === "carries",
  };
}

/** a plain review-required obligation names its state and detail and no action, comparison or later read */
function namesOnlyItsState(obligation: object): boolean {
  return Object.keys(obligation).every(member => member === "state" || member === "detail");
}

function projectLocalReadStatus(base: z.infer<z.ZodObject<typeof ReviewStatusBaseShape>>, required: boolean,
  workUnitId?: string): ReviewStatusResult {
  const obligation = base.routedObligation;
  const local = { ...base, requiredChecks: "unavailable" as const,
    hostReview: { state: "unavailable" as const, detail: "The local head has no exact hosted review state." } };
  if (!required && obligation.state === "settled" && !("conjunction" in obligation)) {
    return { ...local, state: "local-review-current", nextAction: "none", localReadRequired: false };
  }
  if (obligation.state === "review-required" && "singletonLocalAction" in obligation) {
    return { ...local, state: "review-required", nextAction: "review-singleton-local-prepare", localReadRequired: true,
      action: obligation.singletonLocalAction };
  }
  if (obligation.state === "review-required" && "localResumeAction" in obligation && "scope" in obligation) {
    return { ...local, state: "review-required", nextAction: "review-local-resume", localReadRequired: true,
      action: obligation.localResumeAction };
  }
  if (obligation.state === "review-required" && (namesOnlyItsState(obligation)
    || ("laterRead" in obligation && obligation.laterRead?.kind === "local")) && base.currentBaseOid !== null) {
    return { ...local, state: "review-required", nextAction: "run-review", localReadRequired: true };
  }
  return projectBlockedLocalRead(local, workUnitId);
}

function projectBlockedLocalRead(local: z.infer<z.ZodObject<typeof ReviewStatusBaseShape>>, workUnitId?: string): ReviewStatusResult {
  const obligation = local.routedObligation;
  const detail = obligation.state === "review-required" && "laterRead" in obligation && obligation.laterRead?.kind === "hosted"
    ? "The current checkout head must be published on the pull request first. " + obligation.detail : obligation.detail;
  const remedy = "remedy" in obligation ? obligation.remedy : workUnitId === undefined
    ? reviewStatusRetryRemedy(local.target, detail)
    : spineRemedy(detail, "Get the next review or publication step",
      ["arc", "review", "pre-publication", workUnitId]);
  return { ...local, routedObligation: obligation.state === "blocked" || "laterRead" in obligation
    ? { ...obligation, state: "blocked", detail } : { state: "blocked", detail }, state: "blocked", nextAction: "stop",
    reason: "closureBlocker" in obligation ? "review-look-open" : "status-unavailable", detail, remedy };
}

/** reduce exact or local-only target evidence to one orchestration action, stating the level of any owed review */
export async function resolveReviewStatus(
  input: ReviewStatusTargetInput,
  port: ReviewStatusPort,
): Promise<ReviewStatusResult> {
  const request = ReviewStatusTargetInputSchema.parse(input);
  const observation = await port.observe(
    request.target,
    request.ceilingOverride,
    request.coverage,
    request.sourceId,
    request.additionalPassAuthorization,
    ...(request.localCodeReaderUnavailable === undefined ? [] : [request.localCodeReaderUnavailable] as const),
  );
  return stateObligationLevel(composeObservedReviewStatus(request, observation), observation.obligationLevel);
}

function composeObservedReviewStatus(request: z.output<typeof ReviewStatusTargetInputSchema>,
  observation: ReviewStatusObservation): ReviewStatusResult {
  const actualHeadSha = ObjectIdSchema.parse(observation.actualHeadSha);
  const conjunction = "conjunction" in observation.routedObligation
    ? observation.routedObligation.conjunction
    : undefined;
  const currentMember = conjunction?.members.find((member) => member.state === "outstanding") ?? null;
  const movement = projectReviewBaseMovement(observation);
  const base = {
    schemaVersion: 1 as const,
    mode: "review-status" as const,
    target: request.target,
    requiredChecks: RequiredCheckStatusSchema.parse(observation.requiredChecks),
    ...(observation.requiredChecksDetail === undefined ? {} : { requiredChecksDetail: observation.requiredChecksDetail }),
    hostReview: HostReviewStatusSchema.parse(observation.hostReview ?? {
      state: "unavailable",
      detail: "The host's review state was not read for this target.",
    }),
    routedObligation: RoutedReviewObligationSchema.parse(observation.routedObligation),
    currentBaseOid: observation.currentBaseOid === null
      ? null
      : ObjectIdSchema.parse(observation.currentBaseOid),
    movement: movement.movement,
    baseMovement: movement.baseMovement,
    ...(movement.baseMovementDetail === undefined
      ? {}
      : { baseMovementDetail: movement.baseMovementDetail }),
    ...(movement.baseMovementCause === undefined
      ? {}
      : { baseMovementCause: movement.baseMovementCause }),
    ...(conjunction === undefined
      ? {}
      : {
          deliveryCursor: DeliveryReviewCursorSchema.parse({
            status: conjunction.status,
            completedMemberCount: conjunction.members.filter((member) => member.state === "discharged").length,
            memberCount: conjunction.members.length,
            currentMember,
          }),
        }),
  };
  if (observation.localRead?.headSha === request.target.headSha) {
    return projectLocalReadStatus(base, observation.localRead.required, observation.workUnitId);
  }
  if (actualHeadSha !== request.target.headSha) {
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "stale-target",
      detail: `The target head moved to ${actualHeadSha}.`,
      remedy: spineRemedy(
        "Review status must be recomposed for the current branch head.",
        "Resolve the current change request",
        [
          "arc", "review", "change-request", "resolve",
          "--head-ref", request.target.headRef,
          "--head-sha", actualHeadSha,
        ],
      ),
    };
  }
  const exactMember = conjunction === undefined ? null : selectExactDeliveryMember(request.target, conjunction);
  const selectedMember = conjunction?.status !== "outstanding" || exactMember?.state !== "discharged"
    ? null
    : exactMember;
  const preTerminalMember = exactMember !== null
    && exactMember.position < exactMember.memberCount
    && (exactMember.state === "discharged" || currentMember === exactMember);
  const memberMovementBound = preTerminalMember
    && movement.baseMovement?.overlap.status === "available"
    && movement.baseMovement.coordinates.repository.toLowerCase() === exactMember.target.repository.toLowerCase()
    && movement.baseMovement.coordinates.changeRequest === exactMember.target.pullRequest
    && movement.baseMovement.coordinates.base === base.currentBaseOid
    && movement.baseMovement.coordinates.head === exactMember.target.headSha;
  const reviewComparison = "comparison" in base.routedObligation ? base.routedObligation.comparison : undefined;
  if (!observation.baseContained && base.currentBaseOid !== null && !movement.carries
    && (reviewComparison === undefined || reviewComparison.kind === "reconcile-first")) {
    // Both base-resolution causes are answered ahead of the member-binding guard below. That guard requires an
    // available overlap, which is exactly what neither cause leaves, so it would otherwise fire first and
    // return a rerun of the read that produced the condition — the one remedy neither cause can clear. Whether
    // the pair shares an ancestor, or shares two, is a fact about the pair that no member-binding read changes.
    const baseResolutionDecides = movement.baseMovementCause === "unrelated"
      || movement.baseMovementCause === "ambiguous";
    if (preTerminalMember && !baseResolutionDecides) {
      if (!memberMovementBound) {
        return {
          ...base,
          state: "blocked",
          nextAction: "stop",
          reason: "status-unavailable",
          detail: "Pre-terminal delivery-member base movement is unavailable for the exact selected request.",
          remedy: reviewStatusRetryRemedy(request.target),
        };
      }
    } else if (movement.baseMovementCause === "unrelated") {
      return {
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: "base-unrelated",
        detail: "The observed base and the exact reviewed head share no common ancestor, so no movement "
          + "between them can be proved.",
        remedy: spineRemedy(
          "Base movement can be proved only between revisions with a common ancestor.",
          "Give the branch and the base one common ancestor, then compose review status again",
          ["git", "merge", "--allow-unrelated-histories", base.currentBaseOid],
        ),
      };
    } else {
      const workUnitId = observation.workUnitId ?? conjunction?.members[0]?.vehicle.workUnitId;
      const workUnit = workUnitId === undefined ? undefined : SlugSchema.parse(workUnitId);
      return {
        ...base,
        state: "base-moved",
        nextAction: "rerun-checkpoint",
        ...(workUnit === undefined
          ? {
              terminalExplanation: "The target-only status request cannot identify a design unit for checkpoint rerun.",
            }
          : { checkpointAction: { command: "rerun-checkpoint", workUnit } }),
      };
    }
  }
  if (selectedMember !== null && base.currentBaseOid !== null) {
    if (base.requiredChecks === "pending") {
      return { ...base, state: "checks-pending", nextAction: "rerun-checkpoint" };
    }
    if (base.requiredChecks === "failed" || base.requiredChecks === "unavailable") {
      return {
        ...base,
        state: "blocked",
        nextAction: "stop",
        reason: base.requiredChecks === "failed" ? "checks-failed" : "status-unavailable",
        detail: base.requiredChecks === "failed"
          ? "One or more required checks failed."
          : "Required-check status is unavailable.",
        remedy: reviewStatusRetryRemedy(request.target),
      };
    }
    return ReviewStatusMemberDischargedSchema.parse({
      ...base,
      state: "member-discharged",
      nextAction: "continue-reconcile",
      selectedMember,
    });
  }
  if (base.routedObligation.state === "applicability-blocked") {
    const applicability = base.routedObligation.applicability;
    if (applicability.nextAction === "rerun-checkpoint") {
      return { ...base, state: "applicability-rerun", nextAction: "rerun-checkpoint", applicability };
    }
    if (applicability.nextAction === "upgrade") {
      return { ...base, state: "applicability-unsupported", nextAction: "upgrade", applicability };
    }
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: applicability.state === "classification-failed"
        ? "applicability-failed"
        : "applicability-unavailable",
      detail: base.routedObligation.detail,
      remedy: reviewStatusRetryRemedy(request.target),
      applicability,
    };
  }
  if (base.routedObligation.state === "applicability-conflict") {
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "applicability-selection-conflict",
      detail: base.routedObligation.detail,
      remedy: reviewStatusRetryRemedy(request.target),
      applicability: base.routedObligation.applicability,
    };
  }
  if (base.routedObligation.state === "approval-required") {
    return {
      ...base,
      state: "approval-required",
      nextAction: "obtain-ceiling-override",
      consequence: base.routedObligation.consequence,
    };
  }
  if (base.routedObligation.state === "coverage-required") {
    if (currentMember === null || conjunction === undefined) {
      throw new Error("Review coverage selection requires one exact outstanding delivery member.");
    }
    return ReviewStatusCoverageRequiredSchema.parse({
      ...base,
      deliveryCursor: projectDeliveryReviewCursor(conjunction, currentMember),
      state: "coverage-required",
      nextAction: "select-coverage",
      coverageSelectionAction: base.routedObligation.coverageSelectionAction,
    });
  }
  if (base.routedObligation.state === "blocked" && "remedy" in base.routedObligation) {
    const { reason, detail, remedy, applicability } = base.routedObligation;
    return { ...base, state: "blocked", nextAction: "stop", reason, detail, remedy,
      ...(currentMember === null || conjunction === undefined ? {}
        : { deliveryCursor: projectDeliveryReviewCursor(conjunction, currentMember) }),
      ...(applicability === undefined ? {} : { applicability }) };
  }
  if (base.routedObligation.state === "blocked") {
    if ("reason" in base.routedObligation && currentMember !== null && conjunction !== undefined) {
      return ReviewStatusCoverageRefusalSchema.parse({
        ...base,
        deliveryCursor: projectDeliveryReviewCursor(conjunction, currentMember),
        state: "blocked",
        nextAction: "stop",
        reason: base.routedObligation.reason,
        detail: base.routedObligation.detail,
        remedy: base.routedObligation.reason === "coverage-selection-invalid" ? reviewStatusRetryRemedy(request.target)
          : spineRemedy(
          "The selected review carrier cannot preserve the admitted correction scope.",
          "Re-run with complete coverage",
          [
            "arc", "review", "status", "--work-unit", currentMember.vehicle.workUnitId,
            "--coverage", "complete",
          ],
        ),
      });
    }
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "openLook" in base.routedObligation || "closureBlocker" in base.routedObligation ? "review-look-open" : "status-unavailable",
      detail: base.routedObligation.detail,
      remedy: blockedObligationRemedy(request.target, base.routedObligation, observation.workUnitId),
    };
  }
  if (base.currentBaseOid === null) {
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: "status-unavailable",
      detail: "The current base revision is unavailable.",
      remedy: reviewStatusRetryRemedy(request.target),
    };
  }
  if (base.routedObligation.state === "review-required") {
    if ("prePublicationAction" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "continue-pre-publication",
        action: base.routedObligation.prePublicationAction,
      };
    }
    if ("responsePlan" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "respond-to-findings",
        responsePlan: base.routedObligation.responsePlan,
      };
    }
    if ("selectionAction" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "resolve-review-applicability",
        selectionAction: base.routedObligation.selectionAction,
      };
    }
    if ("awaitAction" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "review-hosted-await",
        action: base.routedObligation.awaitAction,
      };
    }
    if ("continuationDecision" in base.routedObligation) {
      return { ...base, state: "review-required", nextAction: "decide-review-continuation",
        decision: base.routedObligation.continuationDecision };
    }
    if ("action" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "review-hosted-request",
        action: base.routedObligation.action,
      };
    }
    if ("singletonLocalAction" in base.routedObligation) {
      return { ...base, state: "review-required", nextAction: "review-singleton-local-prepare",
        action: base.routedObligation.singletonLocalAction };
    }
    if ("localAction" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "review-local-prepare",
        action: StandardDeliveryLocalReviewAdmissionSchema.parse({
          ...base.routedObligation.localAction,
          statusTarget: request.target,
        }),
      };
    }
    if ("localResumeAction" in base.routedObligation) {
      return {
        ...base,
        state: "review-required",
        nextAction: "review-local-resume",
        action: base.routedObligation.localResumeAction,
      };
    }
    return { ...base, state: "review-required", nextAction: "run-review" };
  }
  if (base.requiredChecks === "pending") {
    return { ...base, state: "checks-pending", nextAction: "rerun-checkpoint" };
  }
  if (base.requiredChecks === "failed" || base.requiredChecks === "unavailable") {
    return {
      ...base,
      state: "blocked",
      nextAction: "stop",
      reason: base.requiredChecks === "failed" ? "checks-failed" : "status-unavailable",
      detail: base.requiredChecks === "failed"
        ? "One or more required checks failed."
        : "Required-check status is unavailable.",
      remedy: reviewStatusRetryRemedy(request.target),
    };
  }
  return { ...base, state: "settled", nextAction: "continue-reconcile",
    ...settledContinuation(observation.singletonWorkUnitId, conjunction !== undefined) };
}

/** the checkpoint a settled design unit lands through next; a delivery member's reconcile names its own */
function settledContinuation(workUnitId: string | undefined, delivery: boolean): { continuation?: SpineRemedy } {
  if (delivery || workUnitId === undefined) return {};
  return { continuation: spineRemedy("Review is settled at this head.", "Check the head for its merge",
    checkpointResumeArgv(SlugSchema.parse(workUnitId))) };
}

/** the command that settles publication or records a finished criteria read, else status again once its condition is met */
function blockedObligationRemedy(target: z.infer<typeof ChangeRequestTargetRefSchema>,
  obligation: Extract<RoutedReviewObligation, { detail: string }>, workUnitId: string | undefined): ReviewContinuation {
  if ("publicationRemedy" in obligation) return obligation.publicationRemedy;
  return workUnitId !== undefined && "closureBlocker" in obligation && obligation.closureBlocker.kind === "criteria-read-unfinished"
    ? criteriaRecordRemedy(workUnitId, obligation.closureBlocker) : reviewStatusRetryRemedy(target, obligation.detail);
}

/** the status command again for one exact target, once its reported condition is met */
function reviewStatusRetryRemedy(target: z.infer<typeof ChangeRequestTargetRefSchema>, condition?: string): SpineRemedy {
  return spineRemedy(
    "Review status must be recomposed from an exact current target.",
    condition === undefined ? "Resolve the reported condition, then re-run" : `${condition} After addressing it, re-run`,
    ["arc", "review", "status", "--target", JSON.stringify(target)],
  );
}

/**
 * block on what status could not read, keeping an extra review the caller chose, and what came with it, in the retry. a
 * choice refused for what it says is left out, since the same command would be refused again
 */
export function blockedStatusRead(cause: unknown, { target, ...judgment }: ReviewStatusPolicyJudgment
  & { target: z.infer<typeof ChangeRequestTargetRefSchema> }): RoutedReviewObligation {
  const detail = cause instanceof Error ? cause.message : String(cause);
  const refused = cause instanceof Error && "code" in cause && cause.code === "invalid-input";
  if (refused || judgment.additionalPassAuthorization === undefined) return { state: "blocked", detail };
  return { state: "blocked", detail, publicationRemedy: carryReviewStatusRetry(reviewStatusRetryRemedy(target, detail), judgment) };
}
