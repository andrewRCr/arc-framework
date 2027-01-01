/** Source-authoritative orchestration for `arc review respond`. */
import { readFixCheckEvidence } from "./fix-check-evidence.js";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { createReviewTarget } from "../core/gate-contract-v2.js";
import { requireResponseErrand, staleErrandResponseEnvelope } from "./respond-errand-context.js";
import { requireNativeReviewDecisionReferences, withoutReviewDecisionReferences } from "../policy/review-grant-references.js";
import { ReviewFixTagsSchema, ReviewReportInputSchema, ReviewWriteUpsSchema } from "../core/review-report-inputs.js";
import { CriteriaResponseProposalSchema, type CriteriaResponseProposal, type EarlierCodePass,
  type ReviewAdversarialRecordEnvelope } from "../core/adversarial-record-schema.js";
import type { ReviewProposalClosure } from "../review-closure-schema.js";
import { requireCauseRestarts, requireCompleteReviewReply, requireCurrentReviewAsk, requireNoReplyWithWriteUps, ReviewAskApprovalReplySchema, ReviewAskEditSchema,
  ReviewAskReplyError, ReviewAskRevisionReplySchema, requirePostPublicationFixAnswers,
  reviewResponseAsk, reviewResponseGroups } from "../core/review-response-ask.js";
import { approveDispositionState } from "../core/dispositions.js";
import { bindResponseStopPreview, proposedCriteriaFixIds } from "./response-look-facts.js";
import { responseStopOfferReference } from "../core/review-stop-offer-reference.js";
import { applyReviewAskEdits } from "./response-ask-edit.js";
import {
  approvalPolicyBindingMismatches,
  type ApprovalPolicyBinding,
} from "../policy/approval-policy-binding.js";
import {
  readApprovedResponseReport,
  readResponsePassAssessment,
  readProposedResponseReport,
  readResponseWriteUps,
  responseAssessmentWithAuthorization,
  withResponseStopDisclosure,
  readProposalCriteria,
  requireConcludedProposalCriteria,
  readEarlierFindingProducers,
  type ResponseApprovalRelease,
  type ResponseHostedFacts,
  type ResponseStopFacts,
} from "./response-report.js";

import { z } from "zod";
import { type ProvisionalStandardPassFacts } from "./provisional-pass-assessment.js";
import type { LaterReviewSource } from "../policy/review-source-eligibility.js";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";

import { canonicalize, type CanonicalDigest } from "../../../lib/kernel/index.js";
import { validateNativeExtraPassReferences, type NativeExtraPassInput } from "./native-extra-pass.js";
import {
  CandidateManagedRecordV1Schema,
  CandidateVerificationApplicabilitySchema,
  candidateReviewResponses,
  type CandidateLineageTarget,
  type CandidateManagedRecordV1,
  type CandidateReviewResponseEvidenceV1,
} from "../../../lib/work-unit/candidate-attestation.js";
import {
  projectEffectiveCandidateCurrentness,
  type CandidateEffectiveCurrentProjection,
  type CandidateEffectiveTargetProjection,
} from "../../../lib/work-unit/candidate-effective-target.js";
import {
  ApprovedDispositionRecordSchema,
  DeliveryMemberReviewFixResponseSchema,
  ErrandReviewFixResponseSchema,
  currentApprovedDispositionNode,
  createPendingResponseDispositionNode,
  pendingHeldPassRemedy,
  isExactDeliveryMemberBindingAdvance,
  type ApprovedDispositionRecord,
  type ErrandReviewBinding,
} from "../core/advisory-records.js";
import {
  DispositionCauseSchema,
  DispositionIssueSchema,
  DispositionTitleSchema,
  StandardApprovedDispositionSetSchema,
  type DispositionSourceContext,
  type ProposedDispositionSet,
  type ApprovedDispositionSet,
} from "../core/disposition-records.js";
import {
  createDispositionSet,
  proposeDispositionSet,
  validateDispositionState,
} from "../core/dispositions.js";
import { checkedFixNotPerformedText, fixCheckCommand, FIX_NOT_PERFORMED_INTERACTION_TEXT } from "../core/fix-not-performed-envelope.js";
import { ReviewFindingIdentitySchema } from "../core/finding-records.js";
import { ReviewSeveritySchema } from "../core/review-primitives.js";
import { SeverityGatingPolicySchema } from "../core/severity-gating-policy.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import {
  computeConditionalPassAuthorizationId,
  type LaneResponsePerformance,
} from "../core/operation-state-schema.js";
import {
  ReviewTargetSchema,
  type ReviewTarget,
} from "../core/gate-contract-v2-schema.js";
import type {
  ApprovedDispositionRecordStore,
  ReviewResultReader,
} from "../core/ports.js";
import { FrontlineReviewWorkError } from "../../../lib/store/kinds/review/stored-frontline.js";
import type { LaunchedReviewPassProgress } from "../core/review-pass-allocation.js";
import type { ReviewResult } from "../core/review-result.js";
import type { DesignExportResult } from "../../../lib/work-unit/design-export.js";
import {
  dispositionSourceContextForResult,
  validateApprovedDispositionRecordForResult,
  validateApprovedDispositionSetForResult,
} from "../core/review-result-disposition.js";
import {
  RespondEnvelopeSchema,
} from "../core/review-command-envelope.js";
import {
  parseReviewSourceReference,
  type BoundReviewSourceReference,
} from "../core/review-source-reference.js";
import { consumeFixAuthorization, createFixAuthorization } from "../core/fix-authorization.js";
import { projectReviewResponse } from "../core/response-plan.js";
import {
  ReviewResponseSettlementRequestSchema,
  ReviewResponseSettlementSourceSchema,
  StandardReviewResponseSettlementSourceSchema,
  type ReviewResponseInput,
} from "../core/response-plan-schema.js";
import type {
  LocalCorrectionTargetConfirmation,
  LocalTargetConfirmation,
} from "../hosts/local/repository-target.js";
import type { HostedTarget } from "../hosted/request.js";
import { laneContinuationOperationId } from "../lane-progress.js";
import {
  projectCandidateDeltaVerification,
  recordCandidateVerifiedResponse,
} from "../policy/pre-publication-procedure.js";
import type { DeliveryLocalReviewAdmission } from
  "../policy/delivery-local-review-admission.js";
import {
  ReviewPolicyCommandRequestSchema,
  StandardReviewPolicyCommandRequestSchema,
  type ReviewPolicyCommandRequest,
  type ReviewResolveEnvelope,
} from "../policy/review-policy-driver.js";
import type { LanePolicyConfig } from "../policy/lane-policy-config.js";
import type { CommitInterlock, PushInterlock } from "../../../lib/config/resolved-settings.js";
import { rethrowNativeRefusal, isNativeTypedRefusal } from "../../../lib/store/native-refusal.js";
import { fixRoundAnswers, LocalCodeReaderUnavailableSchema, parseReviewFixRound, ReviewFixRoundError } from "../core/review-fix-round.js";
import { spineRemedy } from "../../integration/spine-refusal.js";
import { readLateHeldPassRemedy, readUngrantedPassRemedy, settleHoldingPass, type ReadAnsweredPassHold } from "./approved-held-pass.js";
import type { RespondCriteriaEnvelope, RespondWriteUpsEnvelope } from "../review-respond-envelope.js";
import { releaseCriteriaFixes, stampFixRound } from "../core/review-fix-round-release.js";
import { expandFixRound, fixRoundSource, namesFixRound, RespondFixRoundRequestSchema, type RespondFixRoundRequest }
  from "./respond-fix-round.js";

const AuthorDispositionFieldsSchema = z.strictObject({
  findingId: ReviewFindingIdentitySchema,
  verificationRefs: z.array(z.string().trim().min(1)).min(1),
  title: DispositionTitleSchema,
  issue: DispositionIssueSchema,
  rationale: z.string().trim().min(1).max(4096),
  recommendation: z.string().trim().min(1).max(4096),
  openQuestions: z.array(z.string().trim().min(1).max(4096)),
});
const AuthorDispositionSchema = z.union([
  AuthorDispositionFieldsSchema.extend({
    sourceVerification: z.literal("verified"),
    verifiedSeverity: ReviewSeveritySchema,
    verifiedNit: z.literal(true).optional(),
    cause: DispositionCauseSchema.optional(),
    disposition: z.enum(["fix", "defer", "reject"]),
  }),
  AuthorDispositionFieldsSchema.extend({
    sourceVerification: z.literal("not-supported"),
    verifiedSeverity: z.null(),
    disposition: z.literal("reject"),
  }),
]);

const ExpectedFixPathSchema = z.string().trim().min(1).refine((path) => (
  !path.startsWith("/")
  && !path.includes("\\")
  && path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..")
), { message: "expected fix path must be repository-relative and normalized" });
const RespondSupersessionSchema = z.strictObject({
  predecessorDispositionSetId: CanonicalDigestSchema,
  expectedFixPaths: z.array(ExpectedFixPathSchema).refine((paths) => (
    paths.length === new Set(paths).size
  ), { message: "expected fix paths must be unique" }),
});

const RespondConditionalNextPassAuthorizationSchema = z.strictObject({
  authorizedBy: z.string().trim().min(1),
  exhaustedPassCount: z.number().int().nonnegative(),
  nextPass: z.number().int().positive(),
});
const ApproveReviewReplySchema = ReviewAskApprovalReplySchema.extend({
  policyRequest: StandardReviewPolicyCommandRequestSchema,
  conditionalNextPassAuthorization: RespondConditionalNextPassAuthorizationSchema.optional(),
});

const RespondProposalRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  report: ReviewReportInputSchema,
  source: ReviewResponseSettlementSourceSchema,
  criteria: CriteriaResponseProposalSchema.optional(),
  edits: z.array(ReviewAskEditSchema).min(1).optional(),
  reply: z.discriminatedUnion("action", [ReviewAskRevisionReplySchema, ApproveReviewReplySchema]).optional(),
  supersedes: RespondSupersessionSchema.optional(),
  localCodeReaderUnavailable: LocalCodeReaderUnavailableSchema,
  writeUps: ReviewWriteUpsSchema.optional(),
  proposal: z.strictObject({
    proposedVerification: CandidateVerificationApplicabilitySchema.optional(),
    severityGatingPolicy: SeverityGatingPolicySchema,
    findings: z.array(AuthorDispositionSchema).min(1),
  }),
});
export type ReviewProposalRequest = z.infer<typeof RespondProposalRequestSchema>;

/**
 * Confirmation of the verification performed for an approved fix.
 *
 * Its presence distinguishes the post-fix settlement pass from the approval pass. The approved
 * disposition set supplies the minimum scope; this record supplies the actual scope and its evidence.
 */
const ScopedVerifiedFixSchema = z.strictObject({
  applicability: CandidateVerificationApplicabilitySchema,
  verificationEvidenceRefs: z.array(z.string().trim().min(1)).min(1),
});

/** confirmation from a head-bound or scoped response request */
export const RespondVerifiedFixSchema = z.union([
  z.strictObject({ checkResult: z.unknown().optional() }),
  ScopedVerifiedFixSchema,
]);

type VerifiedFixRequest = z.infer<typeof RespondVerifiedFixSchema>;
type ScopedVerifiedFix = z.infer<typeof ScopedVerifiedFixSchema>;
type PerformedFixProof = Omit<ScopedVerifiedFix, "applicability"> & { applicability?: ScopedVerifiedFix["applicability"] };

const VerificationApplicabilityRank = {
  targeted: 0,
  focused: 1,
  full: 2,
} as const;

/**
 * The head an approved set's fixes settled at, supplied when the checkpoint's plan replays it.
 *
 * A settlement replay carries no new judgment — the fix landed and was verified at approval time —
 * so it names the target that must still be current instead of the applicability a fix pass owns.
 */
const RespondSettledFixTargetSchema = ReviewTargetSchema;
const RespondConditionalNextPassWithdrawalRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  source: ReviewResponseSettlementSourceSchema,
  conditionalNextPassWithdrawal: z.strictObject({
    conditionalPassAuthorizationId: CanonicalDigestSchema,
    dispositionSetId: CanonicalDigestSchema,
    withdrawnBy: z.string().trim().min(1),
  }),
});

const RespondApprovedRequestSchema = ReviewResponseSettlementRequestSchema.extend({
  tags: ReviewFixTagsSchema.optional(),
  policyRequest: ReviewPolicyCommandRequestSchema,
  supersedes: RespondSupersessionSchema.optional(),
  conditionalNextPassAuthorization: RespondConditionalNextPassAuthorizationSchema.optional(),
  verifiedFix: RespondVerifiedFixSchema.optional(),
  settledFixTarget: RespondSettledFixTargetSchema.optional(),
}).superRefine((request, context) => {
  if (request.verifiedFix !== undefined && request.settledFixTarget !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["settledFixTarget"],
      message: "a settlement replay cannot also submit a verified fix",
    });
  }
  if (request.verifiedFix !== undefined && "applicability" in request.verifiedFix
    && request.dispositions.dispositionSet.proposedVerification !== undefined
    && VerificationApplicabilityRank[request.verifiedFix.applicability]
      < VerificationApplicabilityRank[request.dispositions.dispositionSet.proposedVerification]) {
    context.addIssue({
      code: "custom",
      path: ["verifiedFix", "applicability"],
      message: "verified fix applicability is narrower than the approved scope",
    });
  }
  const ceilingOverride = request.policyRequest.ceilingOverride;
  const conditional = request.conditionalNextPassAuthorization;
  if (request.settledFixTarget === undefined && ceilingOverride !== undefined && conditional === undefined) {
    context.addIssue({
      code: "custom",
      path: ["conditionalNextPassAuthorization"],
      message: "a ceiling override on an approved response requires explicit conditional next-pass authorization",
    });
  } else if (ceilingOverride !== undefined && conditional !== undefined
    && (ceilingOverride.exhaustedPassCount !== conditional.exhaustedPassCount
      || ceilingOverride.nextPass !== conditional.nextPass)) {
    context.addIssue({
      code: "custom",
      path: ["conditionalNextPassAuthorization"],
      message: "conditional next-pass authorization does not match the carried ceiling override",
    });
  }
  if (request.verifiedFix !== undefined
    && conditional !== undefined
    && ceilingOverride?.conditionalPassAuthorizationId === undefined) {
    context.addIssue({
      code: "custom",
      path: ["policyRequest", "ceilingOverride", "conditionalPassAuthorizationId"],
      message: "verified fix continuation must carry its captured conditional pass authorization",
    });
  }
});

const StandardRespondApprovedRequestSchema = RespondApprovedRequestSchema.safeExtend({
  ...AutonomyGenerationShape,
  source: StandardReviewResponseSettlementSourceSchema,
  policyRequest: StandardReviewPolicyCommandRequestSchema,
  dispositions: StandardApprovedDispositionSetSchema,
});

const RespondRequestVariants = z.union([
  RespondProposalRequestSchema.extend({ source: StandardReviewResponseSettlementSourceSchema }),
  StandardRespondApprovedRequestSchema,
  RespondConditionalNextPassWithdrawalRequestSchema.extend({ source: StandardReviewResponseSettlementSourceSchema }),
]);
export type RespondRequest = z.infer<typeof RespondRequestVariants>;
export const RespondRequestSchema: z.ZodType<RespondRequest> = RespondRequestVariants;

const FrontlineResponseDiscriminatorSchema = z.looseObject({
  source: z.looseObject({ kind: z.literal("frontline") }),
});
const StoredRespondRequestSchema = z.union([
  RespondProposalRequestSchema,
  RespondApprovedRequestSchema,
  RespondConditionalNextPassWithdrawalRequestSchema,
]);

/** Validate a withdrawn lane's response before reporting the refusal for its source. */
export async function parseRespondRequest(
  input: unknown,
  refuseFrontline: (reference: string) => Promise<never>,
): Promise<z.infer<typeof RespondRequestSchema>> {
  if (FrontlineResponseDiscriminatorSchema.safeParse(input).success) {
    const { source } = StoredRespondRequestSchema.parse(input);
    if (source.kind === "frontline") return refuseFrontline(source.outcomeRef);
  }
  return RespondRequestSchema.parse(input);
}

interface ResponseActors {
  approverIdentity: string;
  proposerIdentity: string;
}

/** One repository's Candidate lineage and the subject its current index carries. */
export interface CandidateLineageBinding {
  workUnit: string;
  record: CandidateManagedRecordV1;
  recordVersion: string;
  /** Effective projection of the exact review target that authorizes this response. */
  reviewed: CandidateEffectiveCurrentProjection;
  /** Effective projection of the repository's current committed target. */
  effective: CandidateEffectiveTargetProjection;
  current: CandidateLineageTarget;
  /** Exact current Candidate target retaining the reviewed target's kind and diff base. */
  candidateFixTarget: ReviewTarget;
  /**
   * Reviewable paths the index does not carry, read alongside the subject it does.
   *
   * A lineage advance records the current subject as the approved head, so an unstaged fix would
   * either be explained away as already-current or land a head that omits it.
   */
  unstagedReviewablePaths: readonly string[];
}

/** The tracked file holding a written Candidate record, absent where the record is stored off the branch. */
interface CandidateResponseRecordPath {
  recordPath?: string;
}

interface HostedDispositionFindingBinding {
  readonly findingId: string;
  readonly disposition: "fix" | "defer" | "reject";
  readonly channelAction: "record-only" | "reply-and-resolve";
}

export interface RespondCommandDependencies {
  bindSingletonResponse?(result: ReviewResult): NonNullable<ApprovedDispositionRecord["singleton"]>;
  /** Present when the invocation's store keeps review state off the branch. */
  stateOffBranch?: true;
  /** Off the branch, read the recorded decision a supplied extra-pass reference names. */
  extraPassFacts?: NativeExtraPassInput["facts"];
  /** Decode source coordinates under the invocation's selected storage arm and owner. */
  parseSourceReference?: (reference: string, kind: BoundReviewSourceReference["kind"])
    => BoundReviewSourceReference | Promise<BoundReviewSourceReference>;
  withOperationLock<T>(operationId: string, action: () => Promise<T>): Promise<T>;
  resultReader: ReviewResultReader;
  usesLaunchedAuthority?(result: ReviewResult): Promise<boolean>;
  readAnsweredPassHold?: ReadAnsweredPassHold;
  readLaunchedPassProgress?(result: ReviewResult): Promise<LaunchedReviewPassProgress | undefined>;
  readLaunchConclusion?(result: ReviewResult): Promise<"unlaunched" | "unconfirmed" | "concluded">;
  readProposalCriteriaLaunch?: (result: ReviewResult) => Promise<string | undefined>;
  readPendingCriteriaLaunch?(result: ReviewResult): Promise<string | undefined>;
  readProposalAmendment?(result: ReviewResult, launchId: string): Promise<EarlierCodePass[]>;
  readProposalClosure?(result: ReviewResult, observedHeadSha: string, readHead: () => Promise<string>):
    Promise<ReviewProposalClosure | undefined>;
  readProposalStop?(result: ReviewResult, proposal: ProposedDispositionSet, criteria?: CriteriaResponseProposal,
    stopOfferReference?: string): Promise<ResponseStopFacts>;
  readProposalDisclosure?(result: ReviewResult): Promise<string | null>;
  readProposalHostedFacts?(result: ReviewResult): Promise<ResponseHostedFacts>;
  recordProposalCriteria?(criteria: CriteriaResponseProposal, approval: { approvedBy: string; approvedAt: string }):
    Promise<ReviewAdversarialRecordEnvelope["payload"]>;
  isCodeFixWithdrawn?(result: ReviewResult, set: ApprovedDispositionSet["dispositionSet"]): Promise<boolean>;
  /** whether the result's owner has launched a look at the head */
  readLaunchedAt?(result: ReviewResult, headSha: string): Promise<boolean>;
  dispositionStore: ApprovedDispositionRecordStore;
  confirmTarget(target: ReviewTarget): Promise<LocalTargetConfirmation>;
  confirmCorrectionTarget(
    target: ReviewTarget,
    expectedFixPaths: readonly string[],
  ): Promise<LocalCorrectionTargetConfirmation>;
  /** Re-observe the immutable planned member without requiring its checkout to be current. */
  confirmPinnedDeliveryMemberTarget(result: ReviewResult): Promise<ReviewTarget | null>;
  resolveLocalActors(
    evaluatorIdentity: string,
    admittedAuthorIdentity?: string,
  ): Promise<ResponseActors>;
  resolveHostedActors(): Promise<ResponseActors>;
  /** Exact ordinary Errand occupying the current branch, or null outside an Errand. */
  resolveActiveErrand(): Promise<ErrandReviewBinding | null>;
  /** Current exact coordinates for the originating hosted delivery member, or null when unavailable. */
  resolveDeliveryMemberFixTarget(input: {
    vehicle: NonNullable<ApprovedDispositionRecord["deliveryMember"]>;
    originatingTarget: ReviewTarget;
    hostedTarget: HostedTarget;
  }): Promise<{ currentTarget: ReviewTarget; hostedFixTarget: HostedTarget } | null>;
  /** Active work-unit checkout where a Candidate-bound private-member fix must be authored. */
  now(): string;
  /** Null when the response target identifies no active or archived Candidate lineage. */
  readCandidateLineage(target: ReviewTarget): Promise<CandidateLineageBinding | null>;
  /** Independently collect the complete committed subject at one verified response head. */
  readCandidateResponseTarget(input: {
    workUnit: string;
    revision: string;
  }): Promise<CandidateLineageTarget>;
  appendCandidateResponse(input: {
    workUnit: string;
    record: CandidateManagedRecordV1;
    expectedRecordVersion: string;
  }): Promise<CandidateResponseRecordPath>;
  stageCandidateResponse(workUnit: string): Promise<CandidateResponseRecordPath>;
  /** Re-export a Candidate's changed stored specification after its performed response. */
  exportCandidateDesign?(workUnit: string): Promise<DesignExportResult | null>;
  rebindSingletonPublicationResponse(input: {
    workUnit: string;
    response: CandidateReviewResponseEvidenceV1;
    requirePublished: boolean;
  }): Promise<void>;
  confirmCandidateResponseCommit?(input: {
    workUnit: string;
    response: CandidateReviewResponseEvidenceV1;
    fromHeadSha: string;
    toHeadSha: string;
  }): Promise<boolean>;
  settleLaneFindings(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage?: LaneSubjectLineage;
    attemptId: string;
    dispositionSetId: CanonicalDigest;
    predecessorDispositionSetId?: CanonicalDigest;
    producedHeadSha: string;
  }): Promise<void>;
  recordResponsePerformance(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
    attemptId: string;
    dispositionSetId: CanonicalDigest;
    predecessorDispositionSetId?: CanonicalDigest;
    producedHeadSha: string;
    candidateResponseId?: CanonicalDigest;
  }): Promise<void>;
  readResponsePerformance(result: ReviewResult): Promise<LaneResponsePerformance | null>;
  bindHostedDisposition(input: {
    operationId: string;
    attemptId: string;
    dispositionSetId: CanonicalDigest;
    findingDispositions: readonly HostedDispositionFindingBinding[];
  }): Promise<void>;
  resolvePolicy(
    request: ReviewPolicyCommandRequest,
    confirmedProducerTarget: ReviewTarget,
  ): Promise<ReviewResolveEnvelope>;
  /** Read the lane's effective current config without resolving or spending review policy. */
  readConfiguredLanePolicy(lane: "standard"): Promise<LanePolicyConfig>;
  /** Read the commit and push interlocks that decide what a disposition approval releases. */
  readReleaseInterlocks(): Promise<{ commit: CommitInterlock; push: PushInterlock }>;
  /** whether the result's design unit has yet to publish, so its push belongs to the publication ask and not to this approval */
  awaitsPublication?(result: ReviewResult): Promise<boolean>;
  /** whether a singleton's fix needs the published unit's answers */
  readPublishedSingleton?(result: ReviewResult): Promise<boolean>;
  /** Read the result's own lane and predict incremental eligibility before any proposed fix is performed. */
  readProvisionalPassFacts(input: {
    result: ReviewResult; proposal: ProposedDispositionSet;
    configuredSources: readonly string[]; configuredMaxPasses: number; localCodeReaderUnavailable?: true;
  }): Promise<ProvisionalStandardPassFacts>;
  captureConditionalNextPass(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
    producerId: string;
    dispositionSetId: CanonicalDigest;
    authorizedBy: string;
    exhaustedPassCount: number;
    nextPass: number;
  }): Promise<{ authorizationId: CanonicalDigest }>;
  withdrawConditionalNextPass(input: {
    authorizationId: CanonicalDigest;
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
    producerId: string;
    dispositionSetId: CanonicalDigest;
    withdrawnBy: string;
  }): Promise<
    | {
        state: "withdrawn" | "already-withdrawn";
        authorizationId: CanonicalDigest;
        dispositionSetId: CanonicalDigest;
      }
    | {
        state: "refused";
        reason: "consumed" | "superseded" | "stale-current-set" | "foreign-authority";
        detail: string;
      }
  >;
  invalidateConditionalNextPass(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
    producerId: string;
    dispositionSetId: CanonicalDigest;
    successorDispositionSetId: CanonicalDigest;
  }): Promise<void>;
  preflightConditionalNextPassInvalidation(input: {
    lane: "standard";
    repositoryId: string;
    headSha: string;
    lineage: LaneSubjectLineage;
    producerId: string;
    dispositionSetId: CanonicalDigest;
    successorDispositionSetId: CanonicalDigest;
  }): Promise<
    | { state: "ready" }
    | { state: "refused"; reason: "fix-consumed"; detail: string }
  >;
  preflightHostedDisposition(input: {
    operationId: string;
    attemptId: string;
    predecessorDispositionSetId: CanonicalDigest;
    successorDispositionSetId: CanonicalDigest;
    findingDispositions: readonly HostedDispositionFindingBinding[];
  }): Promise<
    | { state: "ready" }
    | { state: "refused"; reason: "hosted-settlement-conflict"; detail: string }
  >;
  supersedeHostedDisposition(input: {
    operationId: string;
    attemptId: string;
    predecessorDispositionSetId: CanonicalDigest;
    successorDispositionSetId: CanonicalDigest;
    findingDispositions: readonly HostedDispositionFindingBinding[];
  }): Promise<
    | {
        state: "advanced";
        carriedFindingIds: readonly string[];
        reopenedFindingIds: readonly string[];
      }
    | { state: "refused"; reason: "hosted-settlement-conflict"; detail: string }
  >;
}

/** Stable durable-authority failure for response source or replay mismatches. */
export class RespondCommandError extends Error {
  constructor(
    readonly code: "invalid-input" | "corrupt-state",
    message: string,
  ) {
    super(message);
    this.name = "RespondCommandError";
  }
}

/** an approved response whose stored decision is another one, as after a correction */
export class SupersededResponseError extends RespondCommandError {
  constructor() {
    super("corrupt-state", "conflicting approved disposition record");
    this.name = "SupersededResponseError";
  }
}

/** A verified fix submitted while its exact target still reads as the reviewed one. */
export class UnchangedVerifiedFixTargetError extends RespondCommandError {
  constructor() {
    super("invalid-input", "a verified fix requires a changed exact target");
    this.name = "UnchangedVerifiedFixTargetError";
  }
}

interface ResolvedResponseSource {
  /** Producer claim corroborated after acquiring this response's operation lock. */
  errand?: ErrandReviewBinding;
  result: ReviewResult;
  launchedProgress?: LaunchedReviewPassProgress;
  operationId: string;
  repositoryId: string;
  target: ReviewTarget;
  findings: Array<ReviewResult["findings"][number]>;
  sourceIdentity: string;
  source: ApprovedDispositionRecord["source"];
  dispositionContext: DispositionSourceContext;
  actors: ResponseActors;
  laneLineage?: LaneSubjectLineage;
  deliveryAdmission?: DeliveryLocalReviewAdmission;
  hostedAttempt?: {
    operationId: string;
    attemptId: string;
    actorIdentity: string;
    vehicle?: NonNullable<ApprovedDispositionRecord["deliveryMember"]>;
    target: {
      repository: string;
      pullRequest: number;
      headSha: string;
    };
    noHostSettlementFindingIds: readonly string[];
    hostSettlementFindingIds: readonly string[];
    settled: boolean;
  };
}

/** The pull request a findings producer is bound to, with its repository, or none for a pre-PR producer. */
function approvedPolicyVehicle(source: ResolvedResponseSource): Pick<ApprovalPolicyBinding, "pullRequest" | "repository"> {
  if (source.result.kind === "hosted") {
    return { pullRequest: source.result.hostedTarget.pullRequest, repository: source.result.hostedTarget.repository };
  }
  if (source.result.deliveryAdmission !== undefined) {
    const { target } = source.result.deliveryAdmission;
    return { pullRequest: target.pullRequest, repository: target.repository };
  }
  return { pullRequest: null };
}

/** What the approved call's policy request must carry to name this findings producer. */
function approvalPolicyBinding(source: ResolvedResponseSource): ApprovalPolicyBinding {
  return {
    lane: "standard",
    headSha: source.target.headSha,
    ...approvedPolicyVehicle(source),
    scopeMode: source.result.admission.scopeMode,
    completedPasses: source.launchedProgress?.completedPasses ?? source.result.admission.logicalPass,
    finalAttempt: { outcome: "findings", reviewOperationId: source.operationId },
  };
}

function validateApprovedResponsePolicyBinding(
  request: ReviewPolicyCommandRequest,
  source: ResolvedResponseSource,
): void {
  const mismatches = approvalPolicyBindingMismatches(request, approvalPolicyBinding(source));
  if (mismatches.length > 0) {
    throw new RespondCommandError(
      "invalid-input",
      `approved response policy request must name the exact findings producer, lane, pass, scope, and target: `
        + `${mismatches.join("; ")}; set those fields as the proposal's approvalPolicyBinding gives them and retry the `
        + "same approval",
    );
  }
}

/** Refuse a conditional next-pass authorization its capture would refuse, before the approval is recorded. */
async function validateConditionalNextPassAuthorization(request: z.infer<typeof StandardRespondApprovedRequestSchema>,
  source: ResolvedResponseSource, dependencies: RespondCommandDependencies): Promise<void> {
  const { conditionalNextPassAuthorization: authorization, dispositions } = request;
  if (authorization === undefined) return;
  if (!dispositions.dispositionSet.findings.some(({ disposition }) => disposition === "fix")) {
    throw new RespondCommandError(
      "invalid-input",
      "conditional next-pass authorization re-reviews an approved fix, and these dispositions approve none; approve "
        + "a fix, or omit the authorization and its ceiling override, then retry the approval",
    );
  }
  if (authorization.authorizedBy !== source.actors.approverIdentity) {
    throw new RespondCommandError("invalid-input", "conditional next-pass authorizer is not the active local identity");
  }
  const producerPass = source.result.admission.logicalPass;
  const exhausted = source.launchedProgress?.completedPasses ?? producerPass;
  const nextPass = source.launchedProgress?.next ?? producerPass + 1;
  if (authorization.exhaustedPassCount !== exhausted || authorization.nextPass !== nextPass) {
    throw new RespondCommandError(
      "invalid-input",
      `conditional next-pass authorization must exhaust the producer's ${source.launchedProgress === undefined ? "logical pass" : "completed count"} ${exhausted} and name pass `
        + `${nextPass}; set exhaustedPassCount and nextPass to those values in the authorization and the `
        + "ceiling override where it carries one, then retry the same approval",
    );
  }
  const remedy = await readUngrantedPassRemedy(request, source.result, source.launchedProgress?.completePasses ?? producerPass, dependencies)
    ?? await readLateHeldPassRemedy(request, source.result, dependencies);
  if (remedy !== undefined) throw new RespondCommandError("invalid-input", remedy);
}

interface PerformedResponseContinuation {
  policyRequest: ReviewPolicyCommandRequest;
  conditionalPassAuthorizationId?: CanonicalDigest;
}

type RespondSource = z.infer<typeof ReviewResponseSettlementSourceSchema>;

async function parseSourceReference(
  reference: string,
  kind: "attested-local" | "frontline" | "hosted",
  dependencies: RespondCommandDependencies,
): Promise<BoundReviewSourceReference> {
  try {
    return await (dependencies.parseSourceReference ?? parseReviewSourceReference)(reference, kind);
  } catch (error) {
    rethrowNativeRefusal(error);
    throw new RespondCommandError(
      "invalid-input",
      error instanceof Error ? error.message : "malformed review source reference",
    );
  }
}

function actorMismatch(
  dispositions: ApprovedDispositionSet,
  actors: ResponseActors,
): "approver" | "proposer" | null {
  if (dispositions.approval.approvedBy !== actors.approverIdentity) return "approver";
  if (dispositions.dispositionSet.proposedBy !== actors.proposerIdentity) return "proposer";
  return null;
}

function validateActors(dispositions: ApprovedDispositionSet, actors: ResponseActors): void {
  const mismatch = actorMismatch(dispositions, actors);
  if (mismatch === "approver") {
    throw new RespondCommandError("invalid-input", "disposition approver is not the active local identity");
  }
  if (mismatch === "proposer") {
    throw new RespondCommandError("invalid-input", "disposition proposer is not the composing runtime");
  }
}

function validateFindings(
  dispositions: ApprovedDispositionSet,
  source: ResolvedResponseSource,
): void {
  try {
    validateApprovedDispositionSetForResult(dispositions, source.result);
  } catch {
    throw new RespondCommandError("invalid-input", "approved dispositions do not match the selected review source");
  }
}

function prepareDispositionProposal(
  request: z.infer<typeof RespondProposalRequestSchema>,
  source: ResolvedResponseSource,
): ProposedDispositionSet {
  if (request.proposal.findings.length !== source.findings.length) {
    throw new RespondCommandError("invalid-input", "proposal must disposition every selected-source finding");
  }
  const decisions = new Map(request.proposal.findings.map((finding) => [finding.findingId, finding]));
  if (decisions.size !== request.proposal.findings.length) {
    throw new RespondCommandError("invalid-input", "proposal contains duplicate finding identities");
  }
  const findings = source.findings.map((finding) => {
    const decision = decisions.get(finding.findingId);
    if (decision === undefined) {
      throw new RespondCommandError("invalid-input", "proposal must disposition every selected-source finding");
    }
    return {
      ...decision,
      sourceIdentity: source.sourceIdentity,
      locus: finding.locus,
      reportedSeverity: finding.severity,
      ...(finding.nit === true ? { reportedNit: true as const } : {}),
    };
  });
  const { kind: ignored, ...dispositionContext } = source.dispositionContext;
  void ignored;
  try {
    return proposeDispositionSet(createDispositionSet({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: source.target.targetId,
      ...dispositionContext,
      proposedBy: source.actors.proposerIdentity,
      ...(request.proposal.proposedVerification === undefined ? {}
        : { proposedVerification: request.proposal.proposedVerification }),
      findings,
    }, request.proposal.severityGatingPolicy));
  } catch (error) {
    throw new RespondCommandError(
      "invalid-input",
      error instanceof Error ? error.message : "invalid disposition proposal",
    );
  }
}

async function resolveLocalSource(
  request: RespondSource & { kind: "attested-local" },
  dependencies: RespondCommandDependencies,
): Promise<ResolvedResponseSource> {
  const reference = await parseSourceReference(request.receiptRef, "attested-local", dependencies);
  const result = await dependencies.resultReader.readResult(reference.operationId);
  if (result.kind !== "attested-local" || result.receiptRef !== reference.durableRef) {
    throw new RespondCommandError("corrupt-state", "local response source snapshot mismatch");
  }
  if (result.originalOutcome !== "findings") {
    throw new RespondCommandError("invalid-input", "local response requires a findings receipt");
  }
  return {
    result,
    operationId: result.producerId,
    repositoryId: result.repositoryId,
    target: result.target,
    findings: [...result.findings],
    sourceIdentity: result.sourceIdentity,
    source: {
      kind: "attested-local",
      receiptRef: request.receiptRef,
      localSourceRef: result.localSourceRef,
    },
    dispositionContext: dispositionSourceContextForResult(result),
    actors: await dependencies.resolveLocalActors(result.request.evaluatorIdentity, result.request.authorIdentity),
    laneLineage: result.admission.lineage,
    ...(result.deliveryAdmission === undefined ? {} : { deliveryAdmission: result.deliveryAdmission }),
  };
}

async function resolveHostedSource(
  request: RespondSource & { kind: "hosted" },
  dependencies: RespondCommandDependencies,
): Promise<ResolvedResponseSource> {
  const reference = await parseSourceReference(request.attemptRef, "hosted", dependencies);
  const result = await dependencies.resultReader.readResult(reference.durableRef);
  if (result.kind !== "hosted" || result.laneOperationId !== reference.operationId) {
    throw new RespondCommandError("corrupt-state", "hosted response source snapshot mismatch");
  }
  if (result.originalOutcome !== "findings") {
    throw new RespondCommandError("invalid-input", "hosted response requires a findings attempt");
  }
  return {
    result,
    operationId: result.producerId,
    repositoryId: result.repositoryId,
    target: result.target,
    findings: [...result.findings],
    sourceIdentity: result.sourceIdentity,
    source: { kind: "hosted", attemptRef: request.attemptRef, hostedResultId: result.resultDigest },
    dispositionContext: dispositionSourceContextForResult(result),
    actors: await dependencies.resolveHostedActors(),
    hostedAttempt: {
      operationId: result.laneOperationId,
      attemptId: result.producerId,
      actorIdentity: result.actorIdentity,
      ...(result.vehicle === undefined ? {} : { vehicle: result.vehicle }),
      target: result.hostedTarget,
      noHostSettlementFindingIds: result.noHostSettlementFindingIds,
      hostSettlementFindingIds: result.hostSettlementFindingIds,
      settled: result.settled,
    },
  };
}

function projectHostedSettlementPlan(
  source: ResolvedResponseSource,
  dispositions: Pick<ApprovedDispositionSet, "dispositionSet">,
  carriedFindingIds: readonly string[] = [],
) {
  if (source.hostedAttempt === undefined) return undefined;
  const hostSettlementFindingIds = new Set(source.hostedAttempt.hostSettlementFindingIds);
  const carried = new Set(carriedFindingIds);
  const findings = dispositions.dispositionSet.findings.filter(({ findingId }) =>
    hostSettlementFindingIds.has(findingId) && !carried.has(findingId));
  const plan = {
    actorIdentity: source.hostedAttempt.actorIdentity,
    beforeFixFindingIds: findings
      .filter(({ disposition }) => disposition !== "fix")
      .map(({ findingId }) => findingId),
    afterFixFindingIds: findings
      .filter(({ disposition }) => disposition === "fix")
      .map(({ findingId }) => findingId),
  };
  return plan.beforeFixFindingIds.length === 0 && plan.afterFixFindingIds.length === 0
    ? undefined
    : plan;
}

function projectHostedDispositionBindings(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
): readonly HostedDispositionFindingBinding[] {
  const hostSettlementFindingIds = new Set(source.hostedAttempt?.hostSettlementFindingIds ?? []);
  return dispositions.dispositionSet.findings.map(({ findingId, disposition }) => ({
    findingId,
    disposition,
    channelAction: hostSettlementFindingIds.has(findingId)
      ? "reply-and-resolve" as const
      : "record-only" as const,
  }));
}

function projectApprovedResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  verified?: { candidateTarget: ReviewTarget; verificationEvidenceRefs: readonly string[] },
) {
  const response: Omit<
    ReviewResponseInput,
    "currentTarget" | "findings"
  > = {
    routing: {
      schemaVersion: 1,
      authorSelfReview: "required",
      standardReview: "required",
      retrigger: "full-final",
      assuranceMode: "terminal-aggregate",
      reasons: ["sensitive-change-set"],
    },
    dispositionState: dispositions,
    candidateTarget: verified?.candidateTarget ?? null,
    persistedTargetId: null,
    verificationPassed: verified !== undefined,
    verificationRefs: [...verified?.verificationEvidenceRefs ?? []],
    capabilities: {
      approve: false,
      fix: true,
      persist: verified !== undefined,
      close: true,
      reroute: false,
    },
  };
  return projectReviewResponse({ ...response, currentTarget: source.target, findings: source.findings });
}

async function recordPerformedResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  producedHeadSha: string,
  predecessorDispositionSetId: CanonicalDigest | null,
  dependencies: RespondCommandDependencies,
  candidateResponseId?: CanonicalDigest,
): Promise<void> {
  await dependencies.recordResponsePerformance({
    lane: "standard",
    repositoryId: source.repositoryId,
    headSha: source.target.headSha,
    lineage: source.result.admission.lineage,
    attemptId: source.hostedAttempt?.attemptId ?? source.operationId,
    dispositionSetId: dispositions.dispositionSet.dispositionSetId,
    ...(predecessorDispositionSetId === null
      ? {}
      : { predecessorDispositionSetId }),
    producedHeadSha,
    ...(candidateResponseId === undefined || source.result.admission.lineage.kind !== "candidate"
      ? {} : { candidateResponseId }),
  });
}

/** Check every response field before independently binding a verified Candidate replay. */
async function assertCompleteCandidateReplay(input: {
  lineage: CandidateLineageBinding;
  matching: CandidateReviewResponseEvidenceV1;
  candidateTarget: ReviewTarget;
  dispositions: ApprovedDispositionSet;
  verifiedFix: ScopedVerifiedFix;
  source: ResolvedResponseSource;
  dependencies: RespondCommandDependencies;
}): Promise<void> {
  if (input.source.result.admission.lineage.kind !== "candidate") return;
  const { lineage, matching, candidateTarget, dispositions, verifiedFix } = input;
  const responseTarget = await input.dependencies.readCandidateResponseTarget({
    workUnit: lineage.workUnit, revision: matching.newTarget.revision,
  });
  const expected = recordCandidateVerifiedResponse({
    projection: projectCandidateDeltaVerification({ record: lineage.record,
      oldTarget: { ...lineage.reviewed.recognizedTarget, revision: candidateTarget.headSha },
      current: responseTarget }),
    dispositionId: dispositions.dispositionSet.dispositionSetId,
    approvedBy: dispositions.approval.approvedBy, appliedBy: dispositions.dispositionSet.proposedBy,
    approvedVerification: dispositions.dispositionSet.proposedVerification,
    applicability: verifiedFix.applicability, verificationEvidenceRefs: verifiedFix.verificationEvidenceRefs,
  });
  if (canonicalize(matching) !== canonicalize(expected)) {
    throw new RespondCommandError("invalid-input", "Candidate response replay conflicts with the complete verified response");
  }
  const prior = await input.dependencies.readResponsePerformance(input.source.result);
  if (prior?.dispositionSetId === dispositions.dispositionSet.dispositionSetId
    && (prior.producedHeadSha !== matching.newTarget.revision
      || (prior.candidateResponseId !== undefined && prior.candidateResponseId !== expected.responseId))) {
    throw new RespondCommandError("invalid-input", "Candidate response replay conflicts with immutable response performance");
  }
  if (matching.newTarget.revision !== lineage.current.revision
    && !await input.dependencies.confirmCandidateResponseCommit?.({ workUnit: lineage.workUnit,
      response: expected, fromHeadSha: matching.newTarget.revision, toHeadSha: lineage.current.revision })) {
    throw new RespondCommandError("invalid-input", "Candidate response replay requires the clean direct record commit of its verified fix head");
  }
}

/**
 * Append one approved fix's delta-verification evidence to the managed Candidate record.
 *
 * The lineage targets are the repository's own — the recognized head reduced from prior responses and
 * the subject the index currently carries — so the caller supplies only the applicability it selected
 * and the evidence that supports it. An already-explained subject appends nothing, which is what makes
 * a repeated settlement pass a no-op rather than a second empty response.
 */
async function replayCandidateResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  verifiedFix: ScopedVerifiedFix,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  lineage: CandidateLineageBinding,
  candidateTarget: ReviewTarget,
  current: ReturnType<typeof currentApprovedDispositionNode>,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  const currentness = projectEffectiveCandidateCurrentness(lineage.effective);
  const recordedResponses = candidateReviewResponses(lineage.record);
  const matchingResponses = recordedResponses.filter((response) =>
    response.dispositionId === dispositions.dispositionSet.dispositionSetId);
    if (matchingResponses.length !== 1) {
      throw new RespondCommandError("corrupt-state", "disposition response appears more than once");
    }
    if (!("status" in currentness) || currentness.status !== "current") {
      throw new RespondCommandError("invalid-input", "Candidate changed after the recorded disposition response");
    }
    const matching = matchingResponses[0];
    if (matching === undefined
      || matching.candidateId !== lineage.record.attestation.candidateId
      || matching.oldTarget.revision !== candidateTarget.headSha
      || matching.newTarget.revision !== recordedResponses.at(-1)?.newTarget.revision
      || matching.approvedBy !== dispositions.approval.approvedBy
      || matching.appliedBy !== dispositions.dispositionSet.proposedBy
      || matching.applicability !== verifiedFix.applicability
      || canonicalize(matching.verificationEvidenceRefs)
        !== canonicalize(verifiedFix.verificationEvidenceRefs)) {
      throw new RespondCommandError("invalid-input", "Candidate response replay conflicts with the recorded response");
    }
    await assertCompleteCandidateReplay({ lineage, matching, candidateTarget, dispositions, verifiedFix, source, dependencies });
    const { recordPath } = await dependencies.stageCandidateResponse(lineage.workUnit);
    await dependencies.rebindSingletonPublicationResponse({
      workUnit: lineage.workUnit,
      response: matching,
      requirePublished: source.result.kind === "hosted",
    });
    await recordPerformedResponse(
      source,
      dispositions,
      matching.newTarget.revision,
      current.predecessorDispositionSetId,
      dependencies,
      matching.responseId,
    );
    const diagnostics = await exportCandidateResponseDesign(source, lineage.workUnit, dependencies);
    return RespondEnvelopeSchema.parse({
      ...header,
      diagnostics,
      state: "candidate-current",
      nextAction: "continue-review",
      payload: {
        operationId: source.operationId,
        candidateId: currentness.candidateId,
        ...(recordPath === undefined ? {} : { recordPath }),
        implementationChanged: currentness.implementationChanged,
        dispositionReportText,
        ...continuation,
      },
    });
}

async function exportCandidateResponseDesign(source: ResolvedResponseSource, workUnit: string,
  dependencies: RespondCommandDependencies): Promise<Array<{ code: string; message: string }>> {
  if (source.target.kind === "delivery-member"
    || source.hostedAttempt?.vehicle !== undefined || source.deliveryAdmission !== undefined) return [];
  const exported = await dependencies.exportCandidateDesign?.(workUnit);
  if (exported == null) return [];
  return [{ code: "design-exported", message: exported.overwritten
    ? `Re-exported ${exported.path}, replacing the existing copy with the stored specification.`
    : `Exported the stored specification to ${exported.path}.` }];
}

function candidateAuthorityBindingMatches(
  existing: ApprovedDispositionRecord | null,
  lineage: CandidateLineageBinding,
): boolean {
  if (existing === null || existing.candidate === null || existing.errand !== null) return false;
  const candidateMatches = existing.candidate.workUnit === lineage.workUnit
    && existing.candidate.candidateId === lineage.record.attestation.candidateId;
  return candidateMatches && existing.deliveryMember === null;
}

function candidateAuthorityApprovalMatches(
  existing: ApprovedDispositionRecord | null,
  current: ReturnType<typeof currentApprovedDispositionNode> | null,
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  expectedAuthorization: ReturnType<typeof createFixAuthorization> | null,
): boolean {
  return existing !== null && current !== null && expectedAuthorization !== null
    && canonicalize(current.approvedDisposition) === canonicalize(dispositions)
    && canonicalize(existing.source) === canonicalize(source.source)
    && canonicalize(current.fixAuthorization) === canonicalize(expectedAuthorization);
}

async function assertCandidateResponseAuthority(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  lineage: CandidateLineageBinding,
  dependencies: RespondCommandDependencies,
): Promise<ReturnType<typeof currentApprovedDispositionNode>> {
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  const current = existing === null ? null : currentApprovedDispositionNode(existing);
  let expectedAuthorization;
  try {
    expectedAuthorization = createFixAuthorization({
      dispositionState: dispositions,
      oldTarget: source.target,
    });
  } catch {
    expectedAuthorization = null;
  }
  if (!candidateAuthorityBindingMatches(existing, lineage)
    || !candidateAuthorityApprovalMatches(existing, current, source, dispositions, expectedAuthorization)) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified Candidate fix requires its exact approved response record and fix authorization",
    );
  }
  if (current === null) {
    throw new RespondCommandError("corrupt-state", "Candidate response approval node is unavailable");
  }
  return current;
}

async function persistCandidateResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  verifiedFix: ScopedVerifiedFix,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const candidateTarget = source.target;
  const lineage = await dependencies.readCandidateLineage(candidateTarget);
  if (lineage === null) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified fix requires a design unit carrying the reviewed managed Candidate record",
    );
  }
  const current = await assertCandidateResponseAuthority(source, dispositions, lineage, dependencies);
  if (lineage.unstagedReviewablePaths.length > 0) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified fix must be staged before it can advance the Candidate lineage; the index does not "
        + `carry ${lineage.unstagedReviewablePaths.length} reviewable path(s): `
        + lineage.unstagedReviewablePaths.join(", "),
    );
  }
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  const matchingResponses = candidateReviewResponses(lineage.record).filter((response) =>
    response.dispositionId === dispositions.dispositionSet.dispositionSetId);
  if (matchingResponses.length > 0) {
    return replayCandidateResponse(
      source, dispositions, verifiedFix, dispositionReportText, continuation,
      lineage, candidateTarget, current, dependencies,
    );
  }
  if (lineage.reviewed.recognizedTarget.revision !== candidateTarget.headSha) {
    throw new RespondCommandError("invalid-input", "Candidate review authority belongs to a different exact target");
  }
  const projection = projectCandidateDeltaVerification({
    record: lineage.record,
    oldTarget: lineage.reviewed.recognizedTarget,
    current: lineage.current,
  });
  const response = recordCandidateVerifiedResponse({
    projection: {
      ...projection,
      // The prior Candidate subject may have survived ceremony commits after its attestation.
      // Preserve the exact reviewed revision so lineage-wide review authority can find the pass
      // record that belongs to the approved response.
      oldTarget: { ...projection.oldTarget, revision: candidateTarget.headSha },
    },
    dispositionId: dispositions.dispositionSet.dispositionSetId,
    approvedBy: dispositions.approval.approvedBy,
    appliedBy: dispositions.dispositionSet.proposedBy,
    approvedVerification: dispositions.dispositionSet.proposedVerification,
    applicability: verifiedFix.applicability,
    verificationEvidenceRefs: verifiedFix.verificationEvidenceRefs,
  });
  const { recordPath } = await dependencies.appendCandidateResponse({
    workUnit: lineage.workUnit,
    expectedRecordVersion: lineage.recordVersion,
    record: CandidateManagedRecordV1Schema.parse({
      ...lineage.record,
      transitions: [...lineage.record.transitions, response],
    }),
  });
  await dependencies.rebindSingletonPublicationResponse({
    workUnit: lineage.workUnit,
    response,
    requirePublished: source.result.kind === "hosted",
  });
  await recordPerformedResponse(
    source,
    dispositions,
    response.newTarget.revision,
    current.predecessorDispositionSetId,
    dependencies,
    response.responseId,
  );
  const diagnostics = await exportCandidateResponseDesign(source, lineage.workUnit, dependencies);
  return RespondEnvelopeSchema.parse({
    ...header,
    diagnostics,
    state: "candidate-advanced",
    nextAction: "continue-review",
    payload: {
      operationId: source.operationId,
      candidateId: response.candidateId,
      responseId: response.responseId,
      ...(recordPath === undefined ? {} : { recordPath }),
      implementationChanged: response.implementationChanged,
      dispositionReportText,
      ...continuation,
    },
  });
}

function errandResponseMatches(
  existing: z.infer<typeof ErrandReviewFixResponseSchema>,
  input: {
    source: ResolvedResponseSource;
    dispositions: ApprovedDispositionSet;
    newTarget: ReviewTarget;
    verifiedFix: PerformedFixProof;
  },
): boolean {
  const hostedTarget = input.source.hostedAttempt?.target ?? null;
  return existing.oldTarget.targetId === input.source.target.targetId
    && existing.newTarget.targetId === input.newTarget.targetId
    && existing.applicability === input.verifiedFix.applicability
    && canonicalize(existing.fixConsumption.verificationRefs)
      === canonicalize(input.verifiedFix.verificationEvidenceRefs)
    && existing.fixConsumption.appliedBy === input.dispositions.dispositionSet.proposedBy
    && canonicalize(existing.hostedTarget) === canonicalize(hostedTarget);
}

function performedFixReplayConflict(existing: z.infer<typeof ErrandReviewFixResponseSchema>,
  received: PerformedFixProof, legacyMessage: string): RespondCommandError {
  if (received.applicability !== undefined) return new RespondCommandError("invalid-input", legacyMessage);
  return new RespondCommandError("invalid-input", `The replay supplies ${received.verificationEvidenceRefs.join(", ")}. `
    + `The performed response recorded ${existing.fixConsumption.verificationRefs.join(", ")} at ${existing.newTarget.headSha}. `
    + "At that head, replay the approved response with the original check result.");
}

/** Persist one verified fix against an exact active Errand instead of a Work Unit Candidate. */
async function replayErrandResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  newTarget: ReviewTarget,
  verifiedFix: PerformedFixProof,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  existing: ApprovedDispositionRecord,
  current: ReturnType<typeof currentApprovedDispositionNode>,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  if (current.errandFixResponse === null || current.fixAuthorization === null) {
    throw new RespondCommandError("corrupt-state", "Errand response replay lacks its recorded authorization");
  }
    if (!errandResponseMatches(current.errandFixResponse, {
      source,
      dispositions,
      newTarget,
      verifiedFix,
    })) {
      throw performedFixReplayConflict(current.errandFixResponse, verifiedFix, "Errand response replay conflicts with the recorded response");
    }
    const { dispositionRecordRef } = await dependencies.dispositionStore.appendDispositionRecord(existing);
    await recordPerformedResponse(
      source,
      dispositions,
      newTarget.headSha,
      current.predecessorDispositionSetId,
      dependencies,
    );
    return RespondEnvelopeSchema.parse({
      ...header,
      state: "errand-current",
      nextAction: "continue-review",
      payload: {
        operationId: source.operationId,
        dispositionRecordRef,
        fixAuthorizationId: current.fixAuthorization.fixAuthorizationId,
        dispositionReportText,
        fixHeadSha: newTarget.headSha,
        ...continuation,
      },
    });
}

function isSingletonSource(source: ResolvedResponseSource): boolean {
  const lineage = source.result.admission.lineage;
  return lineage.kind === "head-bound" && lineage.vehicleKind === "singleton";
}

function readSourceCandidateLineage(source: ResolvedResponseSource, dependencies: RespondCommandDependencies):
Promise<CandidateLineageBinding | null> {
  const headBound = isSingletonSource(source) || (dependencies.stateOffBranch === true && source.errand !== undefined);
  return headBound ? Promise.resolve(null) : dependencies.readCandidateLineage(source.target);
}

function requireSingletonResponse(source: ResolvedResponseSource, dependencies: RespondCommandDependencies):
NonNullable<ApprovedDispositionRecord["singleton"]> {
  const binding = dependencies.bindSingletonResponse?.(source.result);
  if (binding === undefined) throw new RespondCommandError("invalid-input", "Select the exact design unit for this response.");
  return binding;
}

async function persistSingletonResponse(input: {
  source: ResolvedResponseSource; dispositions: ApprovedDispositionSet; changedTarget: ReviewTarget;
  verifiedFix: PerformedFixProof; dispositionReportText: string;
  continuation: PerformedResponseContinuation; existing: ApprovedDispositionRecord; dependencies: RespondCommandDependencies;
}): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const { source, dispositions, verifiedFix, existing, dependencies } = input;
  const { changedTarget } = input;
  if (changedTarget.headSha === source.target.headSha) {
    throw new RespondCommandError("invalid-input", "Replay the fix at its committed head with the original review base available.");
  }
  const current = currentApprovedDispositionNode(existing);
  const { fixAuthorization } = current;
  if (canonicalize(existing.singleton) !== canonicalize(requireSingletonResponse(source, dependencies))
    || canonicalize(existing.source) !== canonicalize(source.source) || fixAuthorization === null) {
    throw new RespondCommandError("invalid-input", "The verified fix requires its exact approved singleton response.");
  }
  const saved = current.singletonFixResponse;
  if (saved !== undefined && !errandResponseMatches(saved, { source, dispositions, verifiedFix, newTarget: changedTarget })) {
    throw performedFixReplayConflict(saved, verifiedFix, "The singleton fix conflicts with the recorded response.");
  }
  const response = saved ?? {
    oldTarget: source.target, newTarget: changedTarget,
    ...(verifiedFix.applicability === undefined ? {} : { applicability: verifiedFix.applicability }),
    hostedTarget: source.hostedAttempt?.target ?? null,
    fixConsumption: consumeFixAuthorization({ authorization: fixAuthorization, oldTarget: source.target, newTarget: changedTarget,
      appliedBy: dispositions.dispositionSet.proposedBy, consumedAt: dependencies.now(),
      verificationRefs: verifiedFix.verificationEvidenceRefs, priorConsumptions: [] }),
  };
  const record = validateApprovedDispositionRecordForResult(ApprovedDispositionRecordSchema.parse({
    ...existing, approvedDispositionLineage: existing.approvedDispositionLineage.map(node =>
      node.approvedDisposition.dispositionSet.dispositionSetId === existing.currentDispositionSetId
        ? { ...node, singletonFixResponse: response } : node),
  }), source.result);
  const { dispositionRecordRef } = await dependencies.dispositionStore.appendDispositionRecord(record);
  await recordPerformedResponse(source, dispositions, changedTarget.headSha, current.predecessorDispositionSetId, dependencies);
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1, mode: "review-respond", diagnostics: [],
    state: saved === undefined ? "singleton-advanced" : "singleton-current", nextAction: "continue-review",
    payload: { operationId: source.operationId, dispositionRecordRef, dispositionReportText: input.dispositionReportText,
      fixAuthorizationId: fixAuthorization.fixAuthorizationId, fixHeadSha: changedTarget.headSha, ...input.continuation },
  });
}

async function persistErrandResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  newTarget: ReviewTarget,
  verifiedFix: PerformedFixProof,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const [existing, activeErrand] = await Promise.all([
    dependencies.dispositionStore.readDispositionRecord(source.operationId),
    dependencies.resolveActiveErrand(),
  ]);
  const current = existing === null ? null : currentApprovedDispositionNode(existing);
  if (existing === null
    || current === null
    || existing.candidate !== null
    || existing.errand === null
    || activeErrand === null
    || canonicalize(existing.errand) !== canonicalize(activeErrand)
    || canonicalize(current.approvedDisposition) !== canonicalize(dispositions)
    || canonicalize(existing.source) !== canonicalize(source.source)
    || current.fixAuthorization === null) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified fix without Candidate lineage requires the exact approved active Errand response record",
    );
  }
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  if (current.errandFixResponse !== null) {
    return replayErrandResponse(
      source, dispositions, newTarget, verifiedFix, dispositionReportText,
      continuation, existing, current, dependencies,
    );
  }
  const fixConsumption = consumeFixAuthorization({
    authorization: current.fixAuthorization,
    oldTarget: source.target,
    newTarget,
    appliedBy: dispositions.dispositionSet.proposedBy,
    consumedAt: dependencies.now(),
    verificationRefs: verifiedFix.verificationEvidenceRefs,
    priorConsumptions: [],
  });
  const record = validateApprovedDispositionRecordForResult(ApprovedDispositionRecordSchema.parse({
    ...existing,
    approvedDispositionLineage: existing.approvedDispositionLineage.map((node) => (
      node.approvedDisposition.dispositionSet.dispositionSetId === existing.currentDispositionSetId
        ? {
            ...node,
            errandFixResponse: {
              oldTarget: source.target,
              newTarget,
              ...(verifiedFix.applicability === undefined ? {} : { applicability: verifiedFix.applicability }),
              fixConsumption,
              hostedTarget: source.hostedAttempt?.target ?? null,
            },
          }
        : node
    )),
  }), source.result);
  const { dispositionRecordRef } = await dependencies.dispositionStore.appendDispositionRecord(record);
  await recordPerformedResponse(
    source,
    dispositions,
    newTarget.headSha,
    current.predecessorDispositionSetId,
    dependencies,
  );
  return RespondEnvelopeSchema.parse({
    ...header,
    state: "errand-advanced",
    nextAction: "continue-review",
    payload: {
      operationId: source.operationId,
      dispositionRecordRef,
      fixAuthorizationId: fixConsumption.fixAuthorizationId,
      dispositionReportText,
      fixHeadSha: newTarget.headSha,
      ...continuation,
    },
  });
}

function deliveryMemberResponseMatches(
  existing: z.infer<typeof DeliveryMemberReviewFixResponseSchema>,
  input: {
    source: ResolvedResponseSource;
    currentTarget: ReviewTarget;
    hostedFixTarget: HostedTarget;
    dispositions: ApprovedDispositionSet;
    verifiedFix: ScopedVerifiedFix;
  },
): boolean {
  const hosted = input.source.result.kind === "hosted";
  return existing.oldTarget.targetId === input.source.target.targetId
    && existing.newTarget.targetId === input.currentTarget.targetId
    && existing.applicability === input.verifiedFix.applicability
    && canonicalize(existing.fixConsumption.verificationRefs)
      === canonicalize(input.verifiedFix.verificationEvidenceRefs)
    && existing.fixConsumption.appliedBy === input.dispositions.dispositionSet.proposedBy
    && canonicalize(existing.hostedTarget)
      === canonicalize(hosted ? input.source.hostedAttempt?.target : null)
    && canonicalize(existing.hostedFixTarget)
      === canonicalize(hosted ? input.hostedFixTarget : null);
}

/** Replay one verified fix against the current coordinates of its exact delivery member. */
async function replayDeliveryMemberResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  currentTarget: ReviewTarget,
  hostedFixTarget: HostedTarget,
  verifiedFix: ScopedVerifiedFix,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  existing: ApprovedDispositionRecord,
  current: ReturnType<typeof currentApprovedDispositionNode>,
  hostedAttempt: ResolvedResponseSource["hostedAttempt"],
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  const hostedSettlementPlan = projectHostedSettlementPlan(source, dispositions);
  if (current.deliveryMemberFixResponse === null || current.fixAuthorization === null) {
    throw new RespondCommandError("corrupt-state", "delivery-member replay lacks its recorded authorization");
  }
    if (!deliveryMemberResponseMatches(current.deliveryMemberFixResponse, {
      source,
      currentTarget,
      hostedFixTarget,
      dispositions,
      verifiedFix,
    })) {
      throw new RespondCommandError(
        "invalid-input",
        "delivery-member response replay conflicts with the recorded response",
      );
    }
    const { dispositionRecordRef } = await dependencies.dispositionStore.appendDispositionRecord(existing);
    await recordPerformedResponse(
      source,
      dispositions,
      currentTarget.headSha,
      current.predecessorDispositionSetId,
      dependencies,
    );
    if (hostedAttempt !== undefined && !hostedAttempt.settled) {
      await dependencies.bindHostedDisposition({
        operationId: hostedAttempt.operationId,
        attemptId: hostedAttempt.attemptId,
        dispositionSetId: dispositions.dispositionSet.dispositionSetId,
        findingDispositions: projectHostedDispositionBindings(source, dispositions),
      });
    }
    return RespondEnvelopeSchema.parse({
      ...header,
      state: "delivery-member-current",
      nextAction: "continue-review",
      payload: {
        operationId: source.operationId,
        dispositionRecordRef,
        fixAuthorizationId: current.fixAuthorization.fixAuthorizationId,
        currentTarget,
        hostedFixTarget,
        dispositionReportText,
        ...continuation,
        ...(hostedSettlementPlan === undefined ? {} : { hostedSettlementPlan }),
      },
    });
}

function approvedMemberFixRecordMatches(
  existing: ApprovedDispositionRecord,
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  vehicle: NonNullable<ApprovedDispositionRecord["deliveryMember"]>,
): boolean {
  const current = currentApprovedDispositionNode(existing);
  return existing.candidate === null
    && existing.errand === null
    && existing.deliveryMember !== null
    && canonicalize(existing.deliveryMember) === canonicalize(vehicle)
    && canonicalize(current.approvedDisposition) === canonicalize(dispositions)
    && canonicalize(existing.source) === canonicalize(source.source)
    && current.fixAuthorization !== null;
}

async function persistDeliveryMemberResponse(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  currentTarget: ReviewTarget,
  hostedFixTarget: HostedTarget,
  verifiedFix: ScopedVerifiedFix,
  dispositionReportText: string,
  continuation: PerformedResponseContinuation,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  const hostedAttempt = source.hostedAttempt;
  const vehicle = hostedAttempt?.vehicle ?? source.deliveryAdmission?.vehicle;
  const hostedTarget = hostedAttempt?.target ?? source.deliveryAdmission?.target;
  if (vehicle === undefined || hostedTarget === undefined) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified delivery-member fix requires its exact approved response record",
    );
  }
  if (existing === null || !approvedMemberFixRecordMatches(existing, source, dispositions, vehicle)) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified delivery-member fix requires its exact approved response record",
    );
  }
  const current = currentApprovedDispositionNode(existing);
  if (current.fixAuthorization === null) throw new Error("approved member fix authorization disappeared");
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;
  const hostedSettlementPlan = projectHostedSettlementPlan(source, dispositions);
  if (current.deliveryMemberFixResponse !== null) {
    return replayDeliveryMemberResponse(
      source, dispositions, currentTarget, hostedFixTarget, verifiedFix,
      dispositionReportText, continuation, existing, current, hostedAttempt, dependencies,
    );
  }
  const fixConsumption = consumeFixAuthorization({
    authorization: current.fixAuthorization,
    oldTarget: source.target,
    newTarget: currentTarget,
    appliedBy: dispositions.dispositionSet.proposedBy,
    consumedAt: dependencies.now(),
    verificationRefs: verifiedFix.verificationEvidenceRefs,
    priorConsumptions: [],
  });
  const record = ApprovedDispositionRecordSchema.parse({
    ...existing,
    approvedDispositionLineage: existing.approvedDispositionLineage.map((node) => (
      node.approvedDisposition.dispositionSet.dispositionSetId === existing.currentDispositionSetId
        ? {
            ...node,
            deliveryMemberFixResponse: {
              oldTarget: source.target,
              newTarget: currentTarget,
              applicability: verifiedFix.applicability,
              fixConsumption,
              hostedTarget: source.result.kind === "hosted" ? hostedTarget : null,
              hostedFixTarget: source.result.kind === "hosted" ? hostedFixTarget : null,
            },
          }
        : node
    )),
  });
  const { dispositionRecordRef } = await dependencies.dispositionStore.appendDispositionRecord(record);
  await recordPerformedResponse(
    source,
    dispositions,
    currentTarget.headSha,
    current.predecessorDispositionSetId,
    dependencies,
  );
  return RespondEnvelopeSchema.parse({
    ...header,
    state: "delivery-member-advanced",
    nextAction: "continue-review",
    payload: {
      operationId: source.operationId,
      dispositionRecordRef,
      fixAuthorizationId: fixConsumption.fixAuthorizationId,
      currentTarget,
      hostedFixTarget,
      dispositionReportText,
      ...continuation,
      ...(hostedSettlementPlan === undefined ? {} : { hostedSettlementPlan }),
    },
  });
}

function staleTargetEnvelope(
  operationId: string,
  attemptedTarget: ReviewTarget,
  currentTarget: ReviewTarget,
): z.infer<typeof RespondEnvelopeSchema> {
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-respond",
    diagnostics: [],
    state: "stale-target",
    nextAction: "prepare-current-target",
    payload: { operationId, attemptedTarget, currentTarget },
  });
}

function supersessionRefusalEnvelope(input: {
  operationId: string;
  predecessorDispositionSetId: CanonicalDigest;
  reason:
    | "head-moved"
    | "unexpected-dirty-paths"
    | "predecessor-unavailable"
    | "predecessor-not-current"
    | "fix-consumed"
    | "dirty-paths-without-fix-authorization"
    | "successor-conflict"
    | "hosted-settlement-conflict";
  detail: string;
  attemptedTarget?: ReviewTarget;
  currentHeadSha?: string;
  unexpectedPaths?: readonly string[];
  currentDispositionSetId?: string;
}): z.infer<typeof RespondEnvelopeSchema> {
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-respond",
    diagnostics: [],
    state: "supersession-refused",
    nextAction: "stop",
    payload: input,
  });
}

async function candidatePerformedFixHead(
  source: ResolvedResponseSource,
  existing: ApprovedDispositionRecord,
  dispositions: ApprovedDispositionSet,
  dependencies: RespondCommandDependencies,
): Promise<string | null> {
  if (existing.candidate === null) return null;
  const lineage = await readSourceCandidateLineage(source, dependencies);
  const responses = lineage === null ? [] : candidateReviewResponses(lineage.record).filter((response) =>
    response.dispositionId === dispositions.dispositionSet.dispositionSetId
    && response.candidateId === existing.candidate?.candidateId
    && response.approvedBy === dispositions.approval.approvedBy
    && response.appliedBy === dispositions.dispositionSet.proposedBy);
  return responses.length === 1 ? responses[0]?.newTarget.revision ?? null : null;
}

function recordedNonCandidateFixHead(
  source: ResolvedResponseSource,
  existing: ApprovedDispositionRecord,
  dispositions: ApprovedDispositionSet,
): string | null {
  const current = currentApprovedDispositionNode(existing);
  const response = current.deliveryMemberFixResponse ?? current.singletonFixResponse ?? current.errandFixResponse;
  if (current.fixAuthorization === null || response === null
    || response.oldTarget.targetId !== source.target.targetId
    || response.fixConsumption.fixAuthorizationId !== current.fixAuthorization.fixAuthorizationId
    || response.fixConsumption.dispositionSetId !== dispositions.dispositionSet.dispositionSetId) {
    return null;
  }
  return response.newTarget.headSha;
}

async function approvedFixPerformedForReplay(
  source: ResolvedResponseSource,
  existing: ApprovedDispositionRecord,
  dispositions: ApprovedDispositionSet,
  dependencies: RespondCommandDependencies,
): Promise<boolean> {
  if (currentApprovedDispositionNode(existing).fixAuthorization === null) return false;
  const performedHead = existing.candidate === null
    ? recordedNonCandidateFixHead(source, existing, dispositions)
    : await candidatePerformedFixHead(source, existing, dispositions, dependencies);
  if (performedHead === null) return false;
  const performance = await dependencies.readResponsePerformance(source.result);
  return performance !== null
    && performance.producerId === source.result.producerId
    && performance.dispositionSetId === dispositions.dispositionSet.dispositionSetId
    && performance.originatingHeadSha === source.target.headSha
    && performance.producedHeadSha === performedHead;
}

/**
 * A local review leaves a durable operation to reduce once its response settles; a hosted attempt
 * leaves none, so its lane continues through the policy continuation or the change request's review status.
 */
function settledNextAction(source: ResolvedResponseSource): "reduce" | "continue-review" {
  return source.hostedAttempt === undefined ? "reduce" : "continue-review";
}

/** Replay only a durable, already performed approved response. */
async function settleApprovedReplay(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  dispositionReportText: string,
  dependencies: RespondCommandDependencies,
  launched: boolean,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  if (existing === null) {
    return RespondEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-respond",
      diagnostics: [],
      state: "missing-record",
      nextAction: "respond-again",
      payload: { operationId: source.operationId },
    });
  }
  if (canonicalize(currentApprovedDispositionNode(existing).approvedDisposition)
    !== canonicalize(dispositions)) {
    throw new SupersededResponseError();
  }
  if (dispositions.dispositionSet.findings.some(({ disposition }) => disposition === "fix")) {
    if (!await approvedFixPerformedForReplay(source, existing, dispositions, dependencies)) {
      return RespondEnvelopeSchema.parse({
        schemaVersion: 1,
        mode: "review-respond",
        diagnostics: [],
        state: "fix-not-performed",
        nextAction: "complete-verified-fix",
        payload: {
          operationId: source.operationId,
          dispositionSetId: dispositions.dispositionSet.dispositionSetId,
          ...(launched ? { interactionText: checkedFixNotPerformedText(source.target.headSha) }
            : { approvedVerification: dispositions.dispositionSet.proposedVerification,
              interactionText: FIX_NOT_PERFORMED_INTERACTION_TEXT }),
        },
      });
    }
  }
  const appended = await dependencies.dispositionStore.appendDispositionRecord(existing);
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-respond",
    diagnostics: [],
    state: "already-settled",
    nextAction: settledNextAction(source),
    payload: {
      operationId: source.operationId,
      dispositionRecordRef: appended.dispositionRecordRef,
      dispositionReportText,
    },
  });
}

type CodeResponse = z.infer<typeof RespondEnvelopeSchema>;
type JointCriteriaRelease = Extract<RespondCriteriaEnvelope, { state: "ready-to-fix" }>;
type ResponseResult = CodeResponse | JointCriteriaRelease | RespondWriteUpsEnvelope;

/**
 * Validate one approved set, append its advisory record, and compose the response-first continuation.
 *
 * @param requestInput - Untrusted public response request.
 * @param dependencies - Durable source, policy, lane-progress, and response boundaries.
 * @returns The typed proposal, response, correction, or refusal envelope.
 */
export async function respondToReviewCommand(
  requestInput: unknown,
  dependencies: RespondCommandDependencies,
): Promise<ResponseResult> {
  // the reference form names its approval, whose record holds the rest of the request
  const input: { request: RespondRequest; fixRound?: never } | { request?: never; fixRound: RespondFixRoundRequest } =
    namesFixRound(requestInput) ? { fixRound: RespondFixRoundRequestSchema.parse(requestInput) }
      : { request: await parseRespondRequest(requestInput, async reference => {
        await parseSourceReference(reference, "frontline", dependencies);
        throw new FrontlineReviewWorkError();
      }) };
  const { request, fixRound } = input;
  if (request !== undefined && "policyRequest" in request) {
    requireNativeReviewDecisionReferences(dependencies.stateOffBranch === true, request.policyRequest);
  }
  const sourceRequest = input.request === undefined ? fixRoundSource(input.fixRound) : input.request.source;
  let source: ResolvedResponseSource;
  try {
    source = sourceRequest.kind === "attested-local"
      ? await resolveLocalSource(sourceRequest, dependencies)
      : await resolveHostedSource(sourceRequest, dependencies);
  } catch (error) {
    if (error instanceof RespondCommandError || isNativeTypedRefusal(error)
      || (typeof error === "object" && error !== null && "code" in error
        && (error.code === "invalid-input" || error.code === "corrupt-state"))) {
      throw error;
    }
    throw new RespondCommandError(
      "corrupt-state",
      error instanceof Error ? error.message : "review response source cannot be validated",
    );
  }
  return dependencies.withOperationLock(
    laneContinuationOperationId({
      lane: "standard",
      repositoryId: source.repositoryId,
      headSha: source.target.headSha,
      lineage: source.result.admission.lineage,
    }),
    async () => {
      source.launchedProgress = await dependencies.readLaunchedPassProgress?.(source.result);
      if (request !== undefined && "verifiedFix" in request && request.verifiedFix !== undefined
        && isSingletonSource(source) && await dependencies.readPublishedSingleton?.(source.result) === true) {
        const { dispositionSetId } = request.dispositions.dispositionSet;
        const condition = `The verified fix for approved set ${dispositionSetId} needs its published fix round's answers.`;
        throw new ReviewFixRoundError(`${condition} Retry with the fixRound printed for that approval and the same verifiedFix.`,
          spineRemedy(condition, "Add the fixRound printed for that approval and retry", ["arc", "review", "respond", "-"],
            { schemaVersion: 1, verifiedFix: request.verifiedFix }));
      }
      const explicit = input.request ?? RespondRequestSchema.parse(await expandFixRound(input.fixRound, source, dependencies));
      const unreferenced = await withoutResponseDecisionReferences(explicit, source, dependencies);
      const result = await respondToResolvedReviewCommand(unreferenced, source, dependencies,
        fixRound === undefined ? undefined : { approvalForm: "fix-round" });
      if (result.state === "ready-to-fix" && !("fixAuthorization" in result.payload)) return result;
      return stampFixRound(result, {
        request: unreferenced, repositoryId: source.repositoryId, owner: source.result.workItem,
        lineage: source.result.admission.lineage, ...readerJudgment(explicit),
        ...(fixRound === undefined ? {} : { carried: parseReviewFixRound(fixRound.fixRound) }) });
    },
  );
}

/** the caller's judgment that the local reader cannot run, from a proposal's own member or an approved form's lane request */
function readerJudgment(request: RespondRequest | ReviewProposalRequest): { localCodeReaderUnavailable?: true } {
  const { localCodeReaderUnavailable } = "proposal" in request ? request : "policyRequest" in request ? request.policyRequest : {};
  return localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable };
}

/** an approval stands on the reader its ask showed, so a reply that finds that reader gone goes back to the ask */
function requireAskedReader(reader: LaterReviewSource | undefined, reply: z.infer<typeof ApproveReviewReplySchema>): void {
  if (reply.policyRequest.localCodeReaderUnavailable === undefined || reader?.kind !== "local") return;
  throw new ReviewAskReplyError("The reply's policyRequest says the local reader cannot run, and the ask showed that reader for the "
    + "fixes' read. Reissue the proposal with localCodeReaderUnavailable and without reply, then answer the returned revision.");
}

/**
 * Off the branch, require each supplied decision reference to name the live grant of its kind within the response's
 * reach — its lane, producer lineage and head, completed count, and policy target — then drop it, since a stored
 * response keeps none. The repository arm has already refused any reference.
 */
async function withoutResponseDecisionReferences(request: z.infer<typeof RespondRequestSchema>, source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies): Promise<z.infer<typeof RespondRequestSchema>> {
  if (!("policyRequest" in request)) return request;
  const policy = request.policyRequest;
  const ceiling = policy.ceilingOverride?.decisionKey === undefined ? undefined : policy.ceilingOverride;
  const additional = policy.additionalPassAuthorization?.decisionKey === undefined ? undefined : policy.additionalPassAuthorization;
  if (ceiling !== undefined || additional !== undefined) {
    if (dependencies.extraPassFacts === undefined) throw new Error("Restore the selected native review decisions, then retry the response.");
    await validateNativeExtraPassReferences({ facts: dependencies.extraPassFacts, repositoryId: source.repositoryId,
      launchedOnly: await dependencies.usesLaunchedAuthority?.(source.result),
      subject: { lineage: source.result.admission.lineage, headSha: source.target.headSha, subjectDigest: null },
      lane: policy.lane, completedPasses: source.launchedProgress?.completedPasses ?? policy.completedPasses,
      nextLogicalPass: source.launchedProgress?.next, terminalLogicalPass: source.launchedProgress?.terminal,
      refusedAfter: source.launchedProgress?.refusedAfter,
      policyTarget: policy.target,
      ...(ceiling === undefined ? {} : { ceilingOverride: ceiling }),
      ...(additional === undefined ? {} : { additionalPassAuthorization: additional }) });
  }
  // the stored response keeps the lane's request alone; the fix round carries the judgment about the reader
  const { localCodeReaderUnavailable, ...lane } = policy;
  void localCodeReaderUnavailable;
  return { ...request, policyRequest: withoutReviewDecisionReferences(lane) };
}

async function withdrawConditionalResponseAuthority(
  withdrawal: {
    withdrawnBy: string;
    conditionalPassAuthorizationId: CanonicalDigest;
    dispositionSetId: CanonicalDigest;
  },
  source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
    if (withdrawal.withdrawnBy !== source.actors.approverIdentity) {
      return RespondEnvelopeSchema.parse({
        schemaVersion: 1,
        mode: "review-respond",
        diagnostics: [],
        state: "conditional-authority-withdrawal-refused",
        nextAction: "stop",
        payload: {
          operationId: source.operationId,
          authorizationId: withdrawal.conditionalPassAuthorizationId,
          dispositionSetId: withdrawal.dispositionSetId,
          reason: "foreign-authority",
          detail: "conditional pass withdrawal actor is not the active approval authority",
        },
      });
    }
    const result = await dependencies.withdrawConditionalNextPass({
      authorizationId: withdrawal.conditionalPassAuthorizationId,
      lane: "standard",
      repositoryId: source.repositoryId,
      headSha: source.target.headSha,
      lineage: source.result.admission.lineage,
      producerId: source.operationId,
      dispositionSetId: withdrawal.dispositionSetId,
      withdrawnBy: withdrawal.withdrawnBy,
    });
    if (result.state === "refused") {
      return RespondEnvelopeSchema.parse({
        schemaVersion: 1,
        mode: "review-respond",
        diagnostics: [],
        state: "conditional-authority-withdrawal-refused",
        nextAction: "stop",
        payload: {
          operationId: source.operationId,
          authorizationId: withdrawal.conditionalPassAuthorizationId,
          dispositionSetId: withdrawal.dispositionSetId,
          reason: result.reason,
          detail: result.detail,
        },
      });
    }
    return RespondEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-respond",
      diagnostics: [],
      state: "conditional-authority-withdrawn",
      nextAction: "stop",
      payload: {
        operationId: source.operationId,
        authorizationId: result.authorizationId,
        dispositionSetId: result.dispositionSetId,
        replayed: result.state === "already-withdrawn",
      },
    });
}

/**
 * what approving the proposal releases: commit and push under the configured interlocks, except a delivery member's
 * correction, which its driver publishes, and the push of a design unit not yet published, which its publication ask
 * releases; and the hosted threads it settles, unknown under supersession until the approved set advances it.
 */
async function proposedApprovalRelease(
  source: ResolvedResponseSource,
  proposal: ProposedDispositionSet,
  supersession: z.infer<typeof RespondSupersessionSchema> | undefined,
  dependencies: RespondCommandDependencies,
): Promise<ResponseApprovalRelease> {
  const deliveryMember = source.hostedAttempt?.vehicle
    ?? source.deliveryAdmission?.vehicle;
  const interlocks = deliveryMember === undefined
    ? await dependencies.readReleaseInterlocks()
    : { commit: "on-workflow", push: "on-workflow" } as const;
  const commit = interlocks.commit !== "manual";
  const push = commit && interlocks.push === "on-workflow" && await dependencies.awaitsPublication?.(source.result) !== true;
  const plan = source.hostedAttempt === undefined || source.hostedAttempt.settled
    ? undefined
    : projectHostedSettlementPlan(source, proposal);
  return {
    commit,
    push,
    threads: supersession !== undefined && source.hostedAttempt !== undefined ? null : {
      beforeFix: plan?.beforeFixFindingIds.length ?? 0,
      afterFix: plan?.afterFixFindingIds.length ?? 0,
    },
  };
}

async function checkProposalSupersession(source: ResolvedResponseSource,
  supersession: z.infer<typeof RespondSupersessionSchema>, dependencies: RespondCommandDependencies, request: ReviewProposalRequest, launched: boolean) {
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  if (existing === null) {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: "predecessor-unavailable",
      detail: "disposition successor predecessor is unavailable",
    });
  }
  validateApprovedDispositionRecordForResult(existing, source.result);
  const current = currentApprovedDispositionNode(existing);
  if (existing.currentDispositionSetId !== supersession.predecessorDispositionSetId) {
    if ((isSingletonSource(source) || (launched && source.errand !== undefined)) && current.predecessorDispositionSetId === supersession.predecessorDispositionSetId
      && existing.currentDispositionSetId === prepareDispositionProposal(request, source).dispositionSet.dispositionSetId) return undefined;
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: "predecessor-not-current",
      detail: "disposition successor predecessor is not current",
      currentDispositionSetId: existing.currentDispositionSetId,
    });
  }
  if (current.errandFixResponse !== null || current.singletonFixResponse !== undefined || current.deliveryMemberFixResponse !== null) {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: "fix-consumed",
      detail: "disposition successor predecessor fix was already consumed",
    });
  }
  const lineage = await readSourceCandidateLineage(source, dependencies);
  if (lineage !== null && candidateReviewResponses(lineage.record).some((response) =>
    response.dispositionId === supersession.predecessorDispositionSetId)) {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: "fix-consumed",
      detail: "disposition successor predecessor fix was already consumed",
    });
  }
  if (supersession.expectedFixPaths.length > 0 && current.fixAuthorization === null) {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: "dirty-paths-without-fix-authorization",
      detail: "record-only predecessor cannot authorize dirty fix paths",
    });
  }
  return undefined;
}

async function prepareResponseProposal(
  request: z.infer<typeof RespondProposalRequestSchema>,
  source: ResolvedResponseSource,
  supersession: z.infer<typeof RespondSupersessionSchema> | undefined,
  dependencies: RespondCommandDependencies,
  launched: boolean,
  currentHeadSha: string,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  if (supersession !== undefined) {
    const refusal = await checkProposalSupersession(source, supersession, dependencies, request, launched);
    if (refusal !== undefined) return refusal;
  }
  const criteriaFacts = await readProposalCriteria(source.result, request.criteria, dependencies);
  const earlierProducers = await readEarlierFindingProducers(request.report.earlierFindings, source.result, dependencies.resultReader);
  const proposal = prepareDispositionProposal(request, source);
  const { assessment: provisionalPassAssessment, standardFacts } = await readResponsePassAssessment(source.result, proposal, dependencies,
    { launched, ...readerJudgment(request), hasCriteriaFixes: proposedCriteriaFixIds(criteriaFacts.criteria).length > 0 });
  const release = await proposedApprovalRelease(source, proposal, supersession, dependencies);
  const readHead = () => readProposalCheckoutHead(source.target, supersession, dependencies);
  const closure = launched ? await dependencies.readProposalClosure?.(source.result, currentHeadSha, readHead) : undefined;
  const disclosure = source.result.kind === "attested-local" ? await dependencies.readProposalDisclosure?.(source.result) : undefined;
  const hosted = source.result.kind === "hosted" ? await dependencies.readProposalHostedFacts?.(source.result) : undefined;
  const stop = provisionalPassAssessment.laneOffer?.acceptedStop === true
    ? withResponseStopDisclosure(await dependencies.readProposalStop?.(
      source.result, proposal, criteriaFacts.criteria, request.reply?.stopOfferReference)) : undefined;
  const report = readProposedResponseReport({ proposal, release, producerFindings: source.findings,
    assessment: provisionalPassAssessment, report: request.report, earlierProducers, standardFacts, closure, disclosure,
    result: source.result, ...hosted, ...criteriaFacts, ...stop });
  const { earlierRejections } = standardFacts;
  const payload = {
    operationId: source.operationId, proposal, ...criteriaFacts,
    ...(earlierRejections === undefined || earlierRejections.length === 0 ? {} : { earlierRejections }),
    ...(closure === undefined ? {} : { closure }),
    ...stop,
    ...hosted,
    ...(supersession === undefined ? {} : { supersession }),
    ...report, provisionalPassAssessment: responseAssessmentWithAuthorization(provisionalPassAssessment, proposal,
      source.result, standardFacts, hosted?.refusedHostedCompletion), approvalPolicyBinding: approvalPolicyBinding(source),
  };
  const ask = launched || request.criteria !== undefined || request.report.groups !== undefined
    ? reviewResponseAsk(source.result, criteriaFacts.criteria,
      reviewResponseGroups(source.result, criteriaFacts.criteria, request.report.groups), payload, request.edits)
    : undefined;
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-respond",
    diagnostics: [],
    state: "awaiting-approval",
    nextAction: "obtain-approval",
    payload: ask === undefined ? payload : { ...payload, ask },
  });
}

async function readProposalCheckoutHead(
  target: ReviewTarget, supersession: z.infer<typeof RespondSupersessionSchema> | undefined,
  dependencies: RespondCommandDependencies,
): Promise<string> {
  if (supersession === undefined) return confirmedCheckoutTarget(await dependencies.confirmTarget(target)).headSha;
  const correction = await dependencies.confirmCorrectionTarget(target, supersession.expectedFixPaths);
  return correction.state === "stale-head" ? correction.currentHeadSha : correction.target.headSha;
}

/** print a proposal's named write-ups without composing its ask */
async function renderProposalWriteUps(request: ReviewProposalRequest, names: readonly string[], source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies, launched: boolean): Promise<RespondWriteUpsEnvelope> {
  const { criteria, report } = request;
  const proposal = prepareDispositionProposal(request, source);
  const earlierProducers = await readEarlierFindingProducers(report.earlierFindings, source.result, dependencies.resultReader);
  const { standardFacts } = await readResponsePassAssessment(source.result, proposal, dependencies,
    { launched, ...readerJudgment(request), hasCriteriaFixes: proposedCriteriaFixIds(criteria).length > 0 });
  return { schemaVersion: 1, mode: "review-respond", diagnostics: [], state: "write-ups-rendered", nextAction: "none", payload: {
    writeUpText: readResponseWriteUps({ proposal, producerFindings: source.findings, report, earlierProducers, standardFacts, criteria }, names),
  } };
}

async function respondToProposal(request: ReviewProposalRequest, source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies, launched: boolean, currentHeadSha: string): Promise<ResponseResult> {
  if (request.writeUps !== undefined) {
    requireNoReplyWithWriteUps(request.reply);
    return renderProposalWriteUps(applyReviewAskEdits(request), request.writeUps, source, dependencies, launched);
  }
  const prepare = (input: ReviewProposalRequest) =>
    prepareResponseProposal(applyReviewAskEdits(input), source, input.supersedes, dependencies, launched, currentHeadSha);
  const offer = await prepare(request);
  if (request.reply === undefined || offer.state !== "awaiting-approval") return offer;
  requireCurrentReviewAsk(offer.payload.ask, request.reply, responseStopOfferReference(offer.payload));
  if (request.reply.action === "approve") {
    requireCompleteReviewReply(offer.payload.ask, request.reply.groupIds);
    requirePostPublicationFixAnswers(offer.payload.postPublicationFixQuestions, request.reply.postPublicationFixAnswers);
    requireAskedReader(offer.payload.provisionalPassAssessment.fixReader, request.reply);
    return approveResponseOffer({ request: applyReviewAskEdits(request), offer, source, dependencies, reply: request.reply });
  }
  return prepare({ ...request, reply: undefined, edits: [...request.edits ?? [], request.reply.change] });
}

async function approveResponseOffer(input: {
  request: ReviewProposalRequest;
  offer: Extract<z.infer<typeof RespondEnvelopeSchema>, { state: "awaiting-approval" }>;
  source: ResolvedResponseSource;
  dependencies: RespondCommandDependencies;
  reply: z.infer<typeof ApproveReviewReplySchema>;
}): Promise<ResponseResult> {
  const { request, offer, source, dependencies, reply } = input;
  const { proposal, criteria, stopPreview } = offer.payload;
  if (reply.approval.approvedBy !== source.actors.approverIdentity) {
    throw new ReviewAskReplyError(`The reply names approver ${reply.approval.approvedBy}. Reissue it with the active Owner's approval.`);
  }
  requireCauseRestarts(proposal, offer.payload.provisionalPassAssessment.recurrenceStops, reply.approval.restartCauses);
  const answers = fixRoundAnswers(reply.postPublicationFixAnswers);
  const dispositions = approveDispositionState({ proposed: proposal, ...reply.approval });
  const approved = StandardRespondApprovedRequestSchema.parse({ schemaVersion: 1, source: request.source,
    dispositions, policyRequest: reply.policyRequest, tags: request.report.tags, supersedes: request.supersedes,
    conditionalNextPassAuthorization: reply.conditionalNextPassAuthorization });
  requireNativeReviewDecisionReferences(dependencies.stateOffBranch === true, approved.policyRequest);
  const bound = await withoutResponseDecisionReferences(approved, source, dependencies);
  validateApprovedResponsePolicyBinding(approved.policyRequest, source);
  await validateConditionalNextPassAuthorization(approved, source, dependencies);
  if (criteria !== undefined && dependencies.recordProposalCriteria === undefined) {
    throw new ReviewAskReplyError("The selected checkout cannot record this criteria read. Run the same response in the owning design unit's checkout.");
  }
  const criteriaRecord = criteria === undefined ? undefined : await dependencies.recordProposalCriteria?.(criteria, reply.approval);
  const response = await respondToResolvedReviewCommand(bound, source, dependencies,
    { approvalForm: "reply", criteriaRecorded: criteriaRecord !== undefined });
  if (!("dispositionRecordRef" in response.payload)) return response;
  const criteriaFixFindingIds = criteria?.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
  const stopOffer = stopPreview === undefined || criteriaRecord === undefined ? offer.payload.stopOffer
    : bindResponseStopPreview(stopPreview, criteriaRecord.key.number);
  const owner = source.result.workItem;
  if ((response.state === "settled" || response.state === "already-settled") && isSingletonSource(source)
    && owner?.type === "work-item" && owner.uid !== undefined && criteriaRecord !== undefined
    && criteriaFixFindingIds !== undefined && criteriaFixFindingIds.length > 0 && offer.payload.ask !== undefined) {
    return { schemaVersion: 1, mode: "review-respond", diagnostics: [], state: "ready-to-fix", nextAction: "apply-fix", payload: {
      ask: offer.payload.ask, criteriaRecord, criteriaFixFindingIds, stopOffer,
      postPublicationFixAnswers: reply.postPublicationFixAnswers,
      ...releaseCriteriaFixes({ repositoryId: source.repositoryId, owner, answers, ...readerJudgment(request),
        criteria: { pass: criteriaRecord.key.number, findingIds: criteriaFixFindingIds } }),
    } };
  }
  return RespondEnvelopeSchema.parse({ ...response, payload: { ...response.payload, dispositions,
    ...(stopOffer === undefined ? {} : { stopOffer }),
    ...(criteriaRecord === undefined ? {} : { criteriaRecord }),
    ...(reply.postPublicationFixAnswers === undefined ? {} : { postPublicationFixAnswers: reply.postPublicationFixAnswers }),
    ...(criteriaFixFindingIds?.length ? { criteriaFixFindingIds } : {}) } });
}

function retainApprovedDiffBase(oldTarget: ReviewTarget, currentTarget: ReviewTarget): ReviewTarget {
  const { targetId: ignored, ...fields } = oldTarget;
  void ignored;
  return createReviewTarget({ ...fields, headSha: currentTarget.headSha, headTree: currentTarget.headTree });
}

function verifiedFixProof(verifiedFix: VerifiedFixRequest, oldTarget: ReviewTarget, changedTarget: ReviewTarget,
  launched: boolean): PerformedFixProof {
  if (!launched && "applicability" in verifiedFix) return verifiedFix;
  if (!launched) {
    throw new RespondCommandError("invalid-input", "This response carries checkResult. Supply the approved applicability and verificationEvidenceRefs and retry.");
  }
  const evidence = "applicability" in verifiedFix ? { condition: "The verified fix supplies applicability and evidence references." }
    : readFixCheckEvidence(verifiedFix.checkResult, changedTarget.headTree, oldTarget.headSha);
  if ("condition" in evidence) {
    throw new RespondCommandError("invalid-input", `${evidence.condition} At the committed fix head, run ${fixCheckCommand(oldTarget.headSha)} `
      + "and retry the approved response with that JSON as verifiedFix.checkResult.");
  }
  return { verificationEvidenceRefs: [evidence.reference] };
}

async function persistVerifiedReviewFix(
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  submittedFix: VerifiedFixRequest,
  changedTarget: ReviewTarget,
  deliveryMemberFixTarget: { currentTarget: ReviewTarget; hostedFixTarget: HostedTarget } | null,
  recordedFix: ApprovedDispositionRecord | null,
  dispositionReportText: string,
  dependencies: RespondCommandDependencies,
  launched: boolean,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
    if (recordedFix === null) {
      throw new RespondCommandError("invalid-input", "a verified fix requires its exact approved response record");
    }
    const approvedNode = currentApprovedDispositionNode(recordedFix);
    if (canonicalize(approvedNode.approvedDisposition) !== canonicalize(dispositions)) {
      throw new RespondCommandError("invalid-input", "a verified fix requires its exact approved response record");
    }
    if (approvedNode.policyProjectionPending === true) {
      throw new RespondCommandError(
        "invalid-input",
        "approved response policy projection is pending; replay the approved response before submitting its verified fix",
      );
    }
    const verifiedFix = verifiedFixProof(submittedFix, source.target, changedTarget, launched);
    const responseTarget = launched ? retainApprovedDiffBase(source.target, changedTarget) : changedTarget;
    const policyRequest = approvedNode.responsePolicyRequest;
    const conditionalPassAuthorizationId = policyRequest.ceilingOverride
      ?.conditionalPassAuthorizationId;
    const performedResponseContinuation: PerformedResponseContinuation = {
      policyRequest,
      ...(conditionalPassAuthorizationId === undefined
        ? {}
        : { conditionalPassAuthorizationId }),
    };
    const settlement = projectApprovedResponse(source, dispositions, {
      candidateTarget: responseTarget,
      verificationEvidenceRefs: verifiedFix.verificationEvidenceRefs,
    });
    if (settlement.state !== "ready-to-persist") {
      throw new RespondCommandError(
        "invalid-input",
        `a verified fix produced unsupported state '${settlement.state}'`,
      );
    }
    if (deliveryMemberFixTarget !== null && "applicability" in submittedFix) {
      return persistDeliveryMemberResponse(
        source,
        dispositions,
        deliveryMemberFixTarget.currentTarget,
        deliveryMemberFixTarget.hostedFixTarget,
        submittedFix,
        dispositionReportText,
        performedResponseContinuation,
        dependencies,
      );
    }
    if (recordedFix.singleton !== undefined) {
      return persistSingletonResponse({ source, dispositions, changedTarget: responseTarget, verifiedFix,
        dispositionReportText, continuation: performedResponseContinuation, existing: recordedFix, dependencies });
    }
    if (recordedFix.candidate === null) {
      return persistErrandResponse(
        source,
        dispositions,
        responseTarget,
        verifiedFix,
        dispositionReportText,
        performedResponseContinuation,
        dependencies,
      );
    }
    if (!("applicability" in submittedFix)) throw new Error("Candidate fix proof lost its applicability");
    return persistCandidateResponse(
      source,
      dispositions,
      submittedFix,
      dispositionReportText,
      performedResponseContinuation,
      dependencies,
    );
}

async function confirmResponseTarget(
  source: ResolvedResponseSource,
  supersession: z.infer<typeof RespondSupersessionSchema> | undefined,
  dependencies: RespondCommandDependencies,
): Promise<
  | { kind: "confirmed"; confirmation: LocalTargetConfirmation }
  | { kind: "refused"; envelope: z.infer<typeof RespondEnvelopeSchema> }
> {
  if (supersession === undefined) {
    return { kind: "confirmed" as const, confirmation: await dependencies.confirmTarget(source.target) };
  } else {
    if (source.target.kind === "delivery-member" && supersession.expectedFixPaths.length === 0) {
      const pinned = await dependencies.confirmPinnedDeliveryMemberTarget(source.result);
      if (pinned === null || pinned.targetId !== source.target.targetId) {
        return { kind: "refused" as const, envelope: supersessionRefusalEnvelope({
          operationId: source.operationId,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
          reason: "head-moved",
          detail: "disposition successor requires the exact planned delivery-member target",
          attemptedTarget: source.target,
          currentHeadSha: pinned?.headSha ?? source.target.headSha,
        }) };
      }
      return { kind: "confirmed" as const, confirmation: { state: "current", target: pinned } };
    }
    const correctionConfirmation = await dependencies.confirmCorrectionTarget(
      source.target,
      supersession.expectedFixPaths,
    );
    if (correctionConfirmation.state === "stale-head") {
      return { kind: "refused" as const, envelope: supersessionRefusalEnvelope({
        operationId: source.operationId,
        predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        reason: "head-moved",
        detail: "disposition successor requires the unchanged reviewed head",
        attemptedTarget: correctionConfirmation.attemptedTarget,
        currentHeadSha: correctionConfirmation.currentHeadSha,
      }) };
    }
    if (correctionConfirmation.state === "unexpected-dirty-paths") {
      return { kind: "refused" as const, envelope: supersessionRefusalEnvelope({
        operationId: source.operationId,
        predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        reason: "unexpected-dirty-paths",
        detail: `disposition successor found unrelated dirty paths: ${correctionConfirmation.unexpectedPaths.join(", ")}`,
        unexpectedPaths: correctionConfirmation.unexpectedPaths,
      }) };
    }
    return { kind: "confirmed" as const, confirmation: { state: "current" as const, target: correctionConfirmation.target } };
  }
}

async function resolveBoundMemberFixTarget(
  source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies,
): Promise<{ currentTarget: ReviewTarget; hostedFixTarget: HostedTarget } | null> {
  const vehicle = source.hostedAttempt?.vehicle ?? source.deliveryAdmission?.vehicle;
  const hostedTarget = source.hostedAttempt?.target ?? source.deliveryAdmission?.target;
  if (vehicle === undefined || hostedTarget === undefined) return null;
  const target = await dependencies.resolveDeliveryMemberFixTarget({
    vehicle,
    originatingTarget: source.target,
    hostedTarget,
  });
  if (target === null) {
    throw new RespondCommandError(
      "invalid-input",
      "the authoritative current delivery-member target is unavailable or no longer matches the hosted request",
    );
  }
  return target;
}

async function resolveCandidateBoundFix(
  source: ResolvedResponseSource,
  recordedFix: ApprovedDispositionRecord | null,
  verifiedFix: VerifiedFixRequest | undefined,
  dependencies: RespondCommandDependencies,
): Promise<CandidateLineageBinding | null> {
  if (verifiedFix === undefined || recordedFix?.candidate === null || recordedFix?.candidate === undefined
    || source.hostedAttempt?.vehicle !== undefined || source.deliveryAdmission?.vehicle !== undefined) return null;
  return readSourceCandidateLineage(source, dependencies);
}

async function resolveVerifiedFixTarget(
  source: ResolvedResponseSource,
  confirmation: LocalTargetConfirmation,
  verifiedFix: VerifiedFixRequest | undefined,
  dependencies: RespondCommandDependencies,
): Promise<{
  recordedFix: ApprovedDispositionRecord | null;
  currentTarget: ReviewTarget;
  changedTarget: ReviewTarget | null;
  deliveryMemberFixTarget: { currentTarget: ReviewTarget; hostedFixTarget: HostedTarget } | null;
}> {
  const recordedFix = verifiedFix === undefined
    ? null
    : await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  if (verifiedFix !== undefined && recordedFix === null) {
    throw new RespondCommandError(
      "invalid-input",
      "a verified fix requires its exact approved response record",
    );
  }
  const currentTarget = confirmedCheckoutTarget(confirmation);
  // A landed fix moves the head, so the settlement pass expects the stale reading its approval pass
  // treats as a dead end. An unchanged head means no fix landed and there is nothing to attest.
  let changedTarget = confirmation.state === "stale-target" ? confirmation.currentTarget : null;
  const deliveryMemberFixTarget = verifiedFix === undefined
    ? null
    : await resolveBoundMemberFixTarget(source, dependencies);
  if (deliveryMemberFixTarget !== null) {
    changedTarget = deliveryMemberFixTarget.currentTarget.targetId === source.target.targetId
      ? null : deliveryMemberFixTarget.currentTarget;
  }
  const candidateBoundFix = await resolveCandidateBoundFix(source, recordedFix, verifiedFix, dependencies);
  if (candidateBoundFix !== null) {
    const reviewedCandidateTarget = source.target;
    changedTarget = candidateBoundFix.candidateFixTarget.targetId === reviewedCandidateTarget.targetId
      ? null : candidateBoundFix.candidateFixTarget;
  }
  if (verifiedFix !== undefined && changedTarget === null) throw new UnchangedVerifiedFixTargetError();
  return { recordedFix, currentTarget, changedTarget, deliveryMemberFixTarget };
}

function confirmedCheckoutTarget(confirmation: LocalTargetConfirmation): ReviewTarget {
  return confirmation.state === "stale-target" ? confirmation.currentTarget : confirmation.target;
}

async function movedApprovalPosition(
  source: ResolvedResponseSource,
  confirmation: Extract<LocalTargetConfirmation, { state: "stale-target" }>,
  dependencies: RespondCommandDependencies,
  launched: boolean,
): Promise<{ kind: "refused"; envelope: z.infer<typeof RespondEnvelopeSchema> }
  | { kind: "ready"; lineage: CandidateLineageBinding | null }> {
  const { attemptedTarget, currentTarget } = confirmation;
  const lineage = await readSourceCandidateLineage(source, dependencies);
  const currentness = lineage === null ? null : projectEffectiveCandidateCurrentness(lineage.effective);
  const historical = await dependencies.readLaunchConclusion?.(source.result) === "concluded";
  const currentCandidate = currentness !== null && "status" in currentness && currentness.status === "current";
  if (source.errand === undefined) return historical || currentCandidate ? { kind: "ready", lineage }
    : { kind: "refused", envelope: staleTargetEnvelope(source.operationId, attemptedTarget, currentTarget) };
  if (currentCandidate) return { kind: "ready", lineage };
  const record = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  const node = record === null ? undefined : currentApprovedDispositionNode(record);
  const recoveredFix = launched && currentTarget.headSha !== attemptedTarget.headSha && node?.fixAuthorization != null
    && node.errandFixResponse === null;
  return historical && !recoveredFix ? { kind: "ready", lineage }
    : { kind: "refused", envelope: staleErrandResponseEnvelope({ operationId: source.operationId,
      attemptedTarget, currentTarget, errand: source.errand, result: source.result, record, checkedFix: launched }) };
}

async function resolveResponsePosition(
  source: ResolvedResponseSource,
  confirmation: LocalTargetConfirmation,
  verifiedFix: VerifiedFixRequest | undefined,
  settledFixTarget: ReviewTarget | undefined,
  dependencies: RespondCommandDependencies,
  launched: boolean,
): Promise<
  | { kind: "refused"; envelope: z.infer<typeof RespondEnvelopeSchema> }
  | {
      kind: "resolved";
      recordedFix: ApprovedDispositionRecord | null;
      currentTarget: ReviewTarget;
      changedTarget: ReviewTarget | null;
      deliveryMemberFixTarget: { currentTarget: ReviewTarget; hostedFixTarget: HostedTarget } | null;
      unchangedCandidateLineage: CandidateLineageBinding | null;
    }
> {
  const { recordedFix, currentTarget, changedTarget, deliveryMemberFixTarget } = await resolveVerifiedFixTarget(
    source, confirmation, verifiedFix, dependencies,
  );
  let unchangedCandidateLineage: CandidateLineageBinding | null = null;
  // A replay pins the head the response settled at, not the originating review target, which later
  // ceremony writes may have left stale even when the response authorized no fix.
  if (settledFixTarget !== undefined && currentTarget.targetId !== settledFixTarget.targetId) {
    return { kind: "refused" as const, envelope: staleTargetEnvelope(source.operationId, settledFixTarget, currentTarget) };
  }
  if (confirmation.state === "stale-target" && verifiedFix === undefined && settledFixTarget === undefined) {
    const moved = await movedApprovalPosition(source, confirmation, dependencies, launched);
    if (moved.kind === "refused") return moved;
    // Lifecycle ceremony may commit around an unchanged Candidate after its review target was minted.
    // The managed Candidate subject, not the stale whole-repository target, is authoritative for whether
    // that operational-only head move invalidates the approved response.
    unchangedCandidateLineage = moved.lineage;
  }
  return { kind: "resolved", recordedFix, currentTarget, changedTarget, deliveryMemberFixTarget, unchangedCandidateLineage };
}

async function appendAndResolveApprovedPolicy(
  record: ApprovedDispositionRecord,
  policyRequestToResolve: ReviewPolicyCommandRequest,
  recordedPolicyRequest: ReviewPolicyCommandRequest,
  target: ReviewTarget,
  dependencies: Pick<RespondCommandDependencies, "dispositionStore" | "resolvePolicy">,
  hold?: () => Promise<void>,
) {
  const current = currentApprovedDispositionNode(record);
  if (current.heldPassPending === true && hold === undefined) {
    throw new RespondCommandError("invalid-input", pendingHeldPassRemedy);
  }
  let appended = await dependencies.dispositionStore.appendDispositionRecord(record);
  const policy = await dependencies.resolvePolicy(policyRequestToResolve, target);
  // keep fixes blocked until the pass taken with them is durable
  await hold?.();
  if (current.policyProjectionPending === true) {
    const resolved = ApprovedDispositionRecordSchema.parse({
      ...record,
      approvedDispositionLineage: record.approvedDispositionLineage.map((node) => {
        if (node.approvedDisposition.dispositionSet.dispositionSetId
          !== record.currentDispositionSetId) return node;
        const settled = { ...node, responsePolicyRequest: {
          ...recordedPolicyRequest, frontlineActive: node.responsePolicyRequest.frontlineActive,
        } };
        delete settled.policyProjectionPending;
        delete settled.heldPassPending;
        return settled;
      }),
    });
    appended = await dependencies.dispositionStore.appendDispositionRecord(resolved, hold === undefined ? undefined : true);
  }
  return { appended, policy };
}

function canonicalReplayPolicyRequest({ frontlineActive, ...request }: ReviewPolicyCommandRequest): string {
  void frontlineActive;
  return canonicalize(request);
}

async function settleNewApprovedResponse(
  request: z.infer<typeof StandardRespondApprovedRequestSchema>,
  source: ResolvedResponseSource,
  dispositions: ApprovedDispositionSet,
  dispositionReportText: string,
  unchangedCandidateLineage: CandidateLineageBinding | null,
  dependencies: RespondCommandDependencies,
  hold?: () => Promise<void>,
): Promise<z.infer<typeof RespondEnvelopeSchema>> {
  validateApprovedResponsePolicyBinding(request.policyRequest, source);
  const supersession = request.supersedes;
  const conditionalAuthorization = request.conditionalNextPassAuthorization;
  const plan = projectApprovedResponse(source, dispositions);
  if (plan.state !== "ready-to-fix" && plan.state !== "ready-to-close") {
    throw new RespondCommandError("corrupt-state", `approved response produced unsupported state '${plan.state}'`);
  }
  const deliveryMember = source.hostedAttempt?.vehicle ?? source.deliveryAdmission?.vehicle ?? null;
  const lineage = deliveryMember !== null ? null
    : unchangedCandidateLineage ?? await readSourceCandidateLineage(source, dependencies);
  const deliveryCorrection = deliveryMember !== null && lineage === null;
  const holdPass = plan.state === "ready-to-fix" && !deliveryCorrection ? hold : undefined;
  const singleton = isSingletonSource(source) ? requireSingletonResponse(source, dependencies) : undefined;
  const errand = singleton === undefined && lineage === null && deliveryMember === null
    ? source.errand ?? await dependencies.resolveActiveErrand()
    : null;
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  const expectedConditionalAuthorizationId = conditionalAuthorization === undefined
    ? undefined
    : computeConditionalPassAuthorizationId({
        authorizedBy: conditionalAuthorization.authorizedBy,
        repositoryId: source.repositoryId,
        lane: request.policyRequest.lane,
        lineage: source.result.admission.lineage,
        producerId: source.operationId,
        dispositionSetId: dispositions.dispositionSet.dispositionSetId,
        originatingHeadSha: source.target.headSha,
        exhaustedPassCount: conditionalAuthorization.exhaustedPassCount,
        nextPass: conditionalAuthorization.exhaustedPassCount + 1,
      });
  const responsePolicyRequest = expectedConditionalAuthorizationId === undefined
    ? request.policyRequest
    : ReviewPolicyCommandRequestSchema.parse({
        ...request.policyRequest,
        ceilingOverride: request.policyRequest.ceilingOverride === undefined
          ? undefined
          : {
              ...request.policyRequest.ceilingOverride,
              conditionalPassAuthorizationId: expectedConditionalAuthorizationId,
            },
      });
  const initialNode = createPendingResponseDispositionNode({ approvedDisposition: dispositions, responsePolicyRequest,
    fixAuthorization: plan.fixAuthorization, advisoryFixTags: request.tags, heldPassPending: holdPass === undefined ? undefined : true });
  let record: ApprovedDispositionRecord;
  let supersessionReplay = false;
  if (supersession === undefined) {
    if (existing !== null
      && canonicalize(currentApprovedDispositionNode(existing).approvedDisposition)
        !== canonicalize(dispositions)) {
      throw new SupersededResponseError();
    }
    if (existing !== null) {
      const current = currentApprovedDispositionNode(existing);
      if (current.policyProjectionPending !== true
        && canonicalReplayPolicyRequest(current.responsePolicyRequest) !== canonicalReplayPolicyRequest(responsePolicyRequest)) {
        throw new RespondCommandError(
          "invalid-input",
          "approved response already resolved a different policy request; replay its exact policy request",
        );
      }
    }
    record = ApprovedDispositionRecordSchema.parse({
      schemaVersion: 1,
      semanticsVersion: "review-advisory/v1",
      repositoryId: source.repositoryId,
      operationId: source.operationId,
      candidate: lineage === null
        ? null
        : {
            workUnit: lineage.workUnit,
            candidateId: lineage.record.attestation.candidateId,
          },
      errand,
      ...(singleton === undefined ? {} : { singleton }),
      deliveryMember,
      source: source.source,
      currentDispositionSetId: dispositions.dispositionSet.dispositionSetId,
      approvedDispositionLineage: existing?.approvedDispositionLineage ?? [initialNode],
    });
    if (existing !== null && canonicalize(existing) !== canonicalize(record)
      && !isExactDeliveryMemberBindingAdvance(existing, record)) {
      throw new RespondCommandError("corrupt-state", "conflicting approved disposition record");
    }
  } else {
    if (existing === null) {
      return supersessionRefusalEnvelope({
        operationId: source.operationId,
        predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        reason: "predecessor-unavailable",
        detail: "disposition successor predecessor is unavailable",
      });
    }
    validateApprovedDispositionRecordForResult(existing, source.result);
    const successorDispositionSetId = dispositions.dispositionSet.dispositionSetId;
    const existingCurrent = currentApprovedDispositionNode(existing);
    if (existingCurrent.policyProjectionPending === true
      && existing.currentDispositionSetId !== dispositions.dispositionSet.dispositionSetId) {
      throw new RespondCommandError(
        "invalid-input",
        "approved predecessor policy projection is pending; replay its approved response before superseding it",
      );
    }
    if (existing.currentDispositionSetId === successorDispositionSetId) {
      if (existingCurrent.predecessorDispositionSetId !== supersession.predecessorDispositionSetId
        || canonicalize(existingCurrent.approvedDisposition) !== canonicalize(dispositions)) {
        return supersessionRefusalEnvelope({
          operationId: source.operationId,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
          reason: "successor-conflict",
          detail: "disposition successor replay conflicts with current state",
          currentDispositionSetId: existing.currentDispositionSetId,
        });
      }
      if (existingCurrent.policyProjectionPending !== true
        && canonicalReplayPolicyRequest(existingCurrent.responsePolicyRequest) !== canonicalReplayPolicyRequest(responsePolicyRequest)) {
        throw new RespondCommandError(
          "invalid-input",
          "approved successor already resolved a different policy request; replay its exact policy request",
        );
      }
      record = existing;
      supersessionReplay = true;
    } else {
      if (existing.currentDispositionSetId !== supersession.predecessorDispositionSetId) {
        return supersessionRefusalEnvelope({
          operationId: source.operationId,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
          reason: "predecessor-not-current",
          detail: "disposition successor predecessor is not current",
          currentDispositionSetId: existing.currentDispositionSetId,
        });
      }
      if (existingCurrent.errandFixResponse !== null || existingCurrent.deliveryMemberFixResponse !== null) {
        return supersessionRefusalEnvelope({
          operationId: source.operationId,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
          reason: "fix-consumed",
          detail: "disposition successor predecessor fix was already consumed",
        });
      }
      if (lineage !== null && candidateReviewResponses(lineage.record).some((response) =>
        response.dispositionId === supersession.predecessorDispositionSetId)) {
        return supersessionRefusalEnvelope({
          operationId: source.operationId,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
          reason: "fix-consumed",
          detail: "disposition successor predecessor fix was already consumed",
        });
      }
      const historical = existing.approvedDispositionLineage.map((node) => (
        node.approvedDisposition.dispositionSet.dispositionSetId === supersession.predecessorDispositionSetId
          ? { ...node, successorDispositionSetId }
          : node
      ));
      record = ApprovedDispositionRecordSchema.parse({
        ...existing,
        currentDispositionSetId: successorDispositionSetId,
        approvedDispositionLineage: [...historical, {
          ...initialNode,
          predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        }],
      });
    }
  }
  const hostedSupersessionInput = supersession === undefined || source.hostedAttempt === undefined
    ? undefined
    : {
        operationId: source.hostedAttempt.operationId,
        attemptId: source.hostedAttempt.attemptId,
        predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        successorDispositionSetId: dispositions.dispositionSet.dispositionSetId,
        findingDispositions: projectHostedDispositionBindings(source, dispositions),
      };
  const conditionalSupersessionInput = supersession === undefined
    ? undefined
    : {
        lane: request.policyRequest.lane,
        repositoryId: source.repositoryId,
        headSha: source.target.headSha,
        lineage: source.result.admission.lineage,
        producerId: source.operationId,
        dispositionSetId: supersession.predecessorDispositionSetId,
        successorDispositionSetId: dispositions.dispositionSet.dispositionSetId,
      };
  const conditionalPreflight = conditionalSupersessionInput === undefined
    ? undefined
    : await dependencies.preflightConditionalNextPassInvalidation(conditionalSupersessionInput);
  if (supersession !== undefined && conditionalPreflight?.state === "refused") {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: conditionalPreflight.reason,
      detail: conditionalPreflight.detail,
    });
  }
  const hostedPreflight = hostedSupersessionInput === undefined
    ? undefined
    : await dependencies.preflightHostedDisposition(hostedSupersessionInput);
  if (supersession !== undefined && hostedPreflight?.state === "refused") {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: hostedPreflight.reason,
      detail: hostedPreflight.detail,
    });
  }
  const { appended, policy } = await appendAndResolveApprovedPolicy(
    record, request.policyRequest, responsePolicyRequest, source.target, dependencies,
    holdPass,
  );
  if (conditionalSupersessionInput !== undefined) {
    await dependencies.invalidateConditionalNextPass(conditionalSupersessionInput);
  }
  const capturedConditionalAuthorization = conditionalAuthorization === undefined
    ? undefined
    : await dependencies.captureConditionalNextPass({
        lane: request.policyRequest.lane,
        repositoryId: source.repositoryId,
        headSha: source.target.headSha,
        lineage: source.result.admission.lineage,
        producerId: source.operationId,
        dispositionSetId: dispositions.dispositionSet.dispositionSetId,
        authorizedBy: conditionalAuthorization.authorizedBy,
        exhaustedPassCount: conditionalAuthorization.exhaustedPassCount,
        nextPass: conditionalAuthorization.nextPass,
      });
  if (capturedConditionalAuthorization !== undefined
    && capturedConditionalAuthorization.authorizationId !== expectedConditionalAuthorizationId) {
    throw new RespondCommandError(
      "corrupt-state",
      "captured conditional pass authorization does not match the durable response continuation",
    );
  }
  const policyRequest = responsePolicyRequest;
  const policyContinuation = { policyRequest, policy };
  const hostedSupersessionResolution = hostedSupersessionInput === undefined
    ? undefined
    : await dependencies.supersedeHostedDisposition(hostedSupersessionInput);
  if (supersession !== undefined && hostedSupersessionResolution?.state === "refused") {
    return supersessionRefusalEnvelope({
      operationId: source.operationId,
      predecessorDispositionSetId: supersession.predecessorDispositionSetId,
      reason: hostedSupersessionResolution.reason,
      detail: hostedSupersessionResolution.detail,
    });
  }
  const hostedSupersession = hostedSupersessionResolution?.state === "advanced"
    ? hostedSupersessionResolution
    : undefined;
  if (supersession === undefined && source.hostedAttempt !== undefined && !source.hostedAttempt.settled) {
    await dependencies.bindHostedDisposition({
      operationId: source.hostedAttempt.operationId,
      attemptId: source.hostedAttempt.attemptId,
      dispositionSetId: dispositions.dispositionSet.dispositionSetId,
      findingDispositions: projectHostedDispositionBindings(source, dispositions),
    });
  }
  const supersessionResult = supersession === undefined
    ? undefined
    : {
        status: supersessionReplay ? "replayed" as const : "published" as const,
        predecessorDispositionSetId: supersession.predecessorDispositionSetId,
        successorDispositionSetId: dispositions.dispositionSet.dispositionSetId,
        carriedFindingIds: [...hostedSupersession?.carriedFindingIds ?? []],
        reopenedFindingIds: [...hostedSupersession?.reopenedFindingIds ?? []],
      };
  if (source.hostedAttempt === undefined && plan.state === "ready-to-close") {
    await dependencies.settleLaneFindings({
      lane: "standard",
      repositoryId: source.repositoryId,
      headSha: source.target.headSha,
      ...(source.laneLineage === undefined ? {} : { lineage: source.laneLineage }),
      attemptId: source.operationId,
      dispositionSetId: dispositions.dispositionSet.dispositionSetId,
      ...(supersession === undefined
        ? {}
        : { predecessorDispositionSetId: supersession.predecessorDispositionSetId }),
      producedHeadSha: source.target.headSha,
    });
  }
  const alreadySettled = supersession === undefined ? existing !== null : supersessionReplay;
  const hostedSettlementPlan = projectHostedSettlementPlan(
    source,
    dispositions,
    hostedSupersession?.carriedFindingIds,
  );
  if (plan.state === "ready-to-fix" && deliveryCorrection) {
    const repository = source.hostedAttempt?.target.repository ?? source.deliveryAdmission?.target.repository;
    if (repository === undefined || plan.fixAuthorization === null) {
      throw new RespondCommandError(
        "corrupt-state",
        "delivery-member fix response is missing its repository target or fix authorization",
      );
    }
    return RespondEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-respond",
      diagnostics: [],
      state: "delivery-correction-required",
      nextAction: "continue-delivery-correction",
      payload: {
        operationId: source.operationId,
        dispositionRecordRef: appended.dispositionRecordRef,
        fixAuthorization: plan.fixAuthorization,
        deliveryMember,
        dispositionReportText,
        ...policyContinuation,
        ...(supersessionResult === undefined ? {} : { supersession: supersessionResult }),
        ...(capturedConditionalAuthorization === undefined
          ? {}
          : { conditionalPassAuthorizationId: capturedConditionalAuthorization.authorizationId }),
        correctionAction: {
          argv: ["arc", "delivery", "review-fix", "continue", "-"],
          input: { repository, remote: "origin" },
        },
        ...(hostedSettlementPlan === undefined ? {} : { hostedSettlementPlan }),
      },
    });
  }
  if (plan.state === "ready-to-close"
    && source.hostedAttempt !== undefined
    && (!source.hostedAttempt.settled || (hostedSupersession?.reopenedFindingIds.length ?? 0) > 0)
    && hostedSettlementPlan !== undefined
    && hostedSettlementPlan.beforeFixFindingIds.length > 0) {
    return RespondEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-respond",
      diagnostics: [],
      state: "ready-to-settle",
      nextAction: "settle-hosted",
      payload: {
        operationId: source.operationId,
        dispositionRecordRef: appended.dispositionRecordRef,
        dispositionReportText,
        ...policyContinuation,
        ...(supersessionResult === undefined ? {} : { supersession: supersessionResult }),
        ...(capturedConditionalAuthorization === undefined
          ? {}
          : { conditionalPassAuthorizationId: capturedConditionalAuthorization.authorizationId }),
        hostedSettlementPlan,
      },
    });
  }
  return RespondEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-respond",
    diagnostics: [],
    state: plan.state === "ready-to-fix" ? "ready-to-fix" : alreadySettled ? "already-settled" : "settled",
    nextAction: plan.state === "ready-to-fix" ? "apply-fix" : settledNextAction(source),
    payload: {
      operationId: source.operationId,
      dispositionRecordRef: appended.dispositionRecordRef,
      dispositionReportText,
      ...policyContinuation,
      ...(supersessionResult === undefined ? {} : { supersession: supersessionResult }),
      ...(capturedConditionalAuthorization === undefined
        ? {}
        : { conditionalPassAuthorizationId: capturedConditionalAuthorization.authorizationId }),
      ...(plan.fixAuthorization === null ? {} : { fixAuthorization: plan.fixAuthorization }),
      ...(plan.fixAuthorization === null
        ? {}
        : {
            reentryCommand: "respond-verified-fix",
          }),
      ...(hostedSettlementPlan === undefined ? {} : { hostedSettlementPlan }),
    },
  });
}

async function validateResponseScope(request: z.infer<typeof RespondRequestSchema>, source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies, launched: boolean): Promise<void> {
  if ("conditionalNextPassWithdrawal" in request) return;
  const proposal = "proposal" in request;
  const scope = proposal ? request.proposal.proposedVerification : request.dispositions.dispositionSet.proposedVerification;
  if (launched && proposal && scope !== undefined) {
    throw new RespondCommandError("invalid-input", `The proposal supplies proposedVerification '${scope}'. Remove it and retry the proposal.`);
  }
  if (!launched && scope === undefined) {
    throw new RespondCommandError("invalid-input", "This response supplies no verification scope. "
      + "Supply proposedVerification on the proposal, then submit the exact approved set.");
  }
  if (!launched || proposal || scope === undefined) return;
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  const setId = request.dispositions.dispositionSet.dispositionSetId;
  if (existing?.currentDispositionSetId !== setId) {
    throw new RespondCommandError("invalid-input", `The submitted approval names verification scope '${scope}' without a matching saved approval. `
      + "Propose the dispositions without proposedVerification and submit the resulting approved set.");
  }
}

async function requirePublishedFixReply(dispositions: ApprovedDispositionSet, source: ResolvedResponseSource,
  supersession: z.infer<typeof RespondSupersessionSchema> | undefined, dependencies: RespondCommandDependencies): Promise<void> {
  if (!isSingletonSource(source) || !dispositions.dispositionSet.findings.some(finding => finding.disposition === "fix")) return;
  if (await dependencies.readPublishedSingleton?.(source.result) !== true) return;
  const existing = await dependencies.dispositionStore.readDispositionRecord(source.operationId);
  if (existing !== null) {
    const current = currentApprovedDispositionNode(existing);
    if (canonicalize(current.approvedDisposition) === canonicalize(dispositions)
      && current.predecessorDispositionSetId === (supersession?.predecessorDispositionSetId ?? null)) {
      const remedy = spineRemedy("This published fix already has a saved approval.",
        "Resend the same short approval reply printed for the proposal, with the Owner's original answers, to recover its fix round",
        ["arc", "review", "respond", "-"]);
      throw new ReviewFixRoundError(remedy.text, remedy);
    }
  }
  throw new RespondCommandError("invalid-input", "A fix after publication needs the Owner's answers. Run arc review respond with "
    + "the proposal, keeping supersedes for a corrected set, then reply to its ask with the approval and postPublicationFixAnswers.");
}

async function respondToResolvedReviewCommand(
  request: z.infer<typeof RespondRequestSchema>,
  source: ResolvedResponseSource,
  dependencies: RespondCommandDependencies,
  { approvalForm, criteriaRecorded }: { approvalForm?: "reply" | "fix-round"; criteriaRecorded?: boolean } = {},
): Promise<ResponseResult> {
  const errand = await requireResponseErrand(source.result, () => dependencies.resolveActiveErrand());
  if (errand !== null) source.errand = errand;
  const launched = await dependencies.usesLaunchedAuthority?.(source.result) ?? isSingletonSource(source);
  if (await dependencies.readLaunchConclusion?.(source.result) === "unconfirmed") {
    throw new RespondCommandError("invalid-input", "The launched local result is unconfirmed. Resume the exact local operation at its reviewed head before responding.");
  }
  await validateResponseScope(request, source, dependencies, launched);
  const verifiedFix = "verifiedFix" in request ? request.verifiedFix : undefined;
  const settledFixTarget = "settledFixTarget" in request ? request.settledFixTarget : undefined;
  const supersession = "supersedes" in request ? request.supersedes : undefined;
  if ("conditionalNextPassWithdrawal" in request) {
    return withdrawConditionalResponseAuthority(request.conditionalNextPassWithdrawal, source, dependencies);
  }
  if ("proposal" in request && supersession === undefined && source.hostedAttempt?.settled === true) {
    throw new RespondCommandError("invalid-input", "hosted response proposal requires an unsettled findings attempt");
  }
  const targetConfirmation = await confirmResponseTarget(source, supersession, dependencies);
  if (targetConfirmation.kind === "refused") return targetConfirmation.envelope;
  const confirmation = targetConfirmation.confirmation;
  const position = await resolveResponsePosition(
    source, confirmation, verifiedFix, settledFixTarget, dependencies, launched,
  );
  if (position.kind === "refused") return position.envelope;
  const { recordedFix, changedTarget, deliveryMemberFixTarget, unchangedCandidateLineage } = position;
  if ("proposal" in request) {
    return respondToProposal(request, source, dependencies, launched, position.currentTarget.headSha);
  }
  if (criteriaRecorded !== true && verifiedFix === undefined && settledFixTarget === undefined) {
    await requireConcludedProposalCriteria(source.result, dependencies);
  }
  let dispositions: ApprovedDispositionSet;
  try {
    const validated = validateDispositionState(request.dispositions);
    if (validated.state !== "approved") throw new Error("respond requires approved dispositions");
    dispositions = validated;
  } catch (error) {
    throw new RespondCommandError(
      "invalid-input",
      error instanceof Error ? error.message : "invalid approved dispositions",
    );
  }
  if (settledFixTarget !== undefined) {
    // The replay's own refusals return typed state: it runs unattended behind the merge verb, where
    // a thrown refusal reaches the operator only as a generic operation failure.
    const mismatch = actorMismatch(dispositions, source.actors);
    if (mismatch !== null) {
      return RespondEnvelopeSchema.parse({
        schemaVersion: 1,
        mode: "review-respond",
        diagnostics: [],
        state: "actor-mismatch",
        nextAction: "respond-again",
        payload: { operationId: source.operationId, actor: mismatch },
      });
    }
    validateFindings(dispositions, source);
    const dispositionReportText = await readApprovedResponseReport({ dispositions, producerFindings: source.findings,
      producerId: source.operationId, incomingTags: request.tags, settlementReplay: true, launched,
      readRecord: dependencies.dispositionStore.readDispositionRecord.bind(dependencies.dispositionStore) });
    return settleApprovedReplay(source, dispositions, dispositionReportText, dependencies, launched);
  }
  validateActors(dispositions, source.actors);
  validateFindings(dispositions, source);
  if (approvalForm !== "reply") await validateConditionalNextPassAuthorization(request, source, dependencies);
  const dispositionReportText = await readApprovedResponseReport({ dispositions, producerFindings: source.findings,
    producerId: source.operationId, incomingTags: request.tags, settlementReplay: false, launched,
    readRecord: dependencies.dispositionStore.readDispositionRecord.bind(dependencies.dispositionStore) });
  if (verifiedFix !== undefined && changedTarget !== null) {
    if (await dependencies.isCodeFixWithdrawn?.(source.result, dispositions.dispositionSet) === true) {
      throw new RespondCommandError("invalid-input", "The approved fix set was withdrawn by the Owner's accepted stop. "
        + "Restore the reviewed head and use arc review respond to obtain approval of an exact successor before performing the fixes.");
    }
    return persistVerifiedReviewFix(
      source, dispositions, verifiedFix, changedTarget,
      deliveryMemberFixTarget, recordedFix, dispositionReportText, dependencies, launched,
    );
  }
  if (launched && approvalForm === undefined) {
    await requirePublishedFixReply(dispositions, source, supersession, dependencies);
  }
  return settleHoldingPass(request, source.result, dependencies.readAnsweredPassHold, (approval, hold) => settleNewApprovedResponse(
    approval, source, dispositions, dispositionReportText, unchangedCandidateLineage, dependencies, hold));
}
