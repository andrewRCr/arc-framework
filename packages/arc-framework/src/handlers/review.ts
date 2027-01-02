/** Machine-readable review workflow handlers. */
import { projectVerificationTask, readNamedVerificationTask } from "../lib/work-unit/verification-task.js";
import { requireReviewWorkItem } from "../lib/store/kinds/review/access-shared.js";
import { reviewSingletonPrePublication } from "./review-pre-publication-singleton.js";
import { ReturnedCriteriaResultSchema, type ReturnedCriteriaResult } from "../scripts/review-gate/core/adversarial-record-schema.js";
import { reviewChangeRequestOpenInputRegistration } from "./review-change-request-open.js";
export { handleReviewChangeRequestOpen, type ReviewChangeRequestOpenOptions } from "./review-change-request-open.js";
import { readSingletonPublicationOwner, refuseOlderSingletonBoundary, requireCandidateReviewVehicle, requireCurrentReviewPublication, singletonPublicationLineage, type SingletonPublicationLineage } from "../scripts/review-gate/runtime/singleton-publication.js";
import { readMarkedDeliveryWorkItem } from "../lib/store/delivery-review-fix-input.js";
import { persistPrePublicationOutcome, type PrePublicationPersistenceAccess } from "./review-pre-publication-persistence.js";
import { readReviewReadinessBinding } from "../scripts/review-gate/runtime/readiness-binding.js";
import { readPrePublicationProgress, bindPrePublicationProgress, readAdvancedPrePublicationReentry,
  type PrePublicationProgress } from "./review-pre-publication-progress.js";
import { defaultReviewHandlerBoundary, executeReviewHandler, requireReviewRepository, ReviewCommandInputSchema, reviewCommandInputSchema, type ReviewHandlerBoundary } from "./review-handler.js";
import { reviewCommandError, type ReviewHandlerErrorPhase } from "./review-handler-errors.js";
import { nativeRefusalReport, rethrowNativeRefusal } from "../lib/store/native-refusal.js";
export { ReviewCommandInputSchema } from "./review-handler.js";
import { ProjectIdentityError } from "../lib/store/project-identity.js";
import { requireNativeReviewDecisionReferences } from "../scripts/review-gate/policy/review-grant-references.js";
import { projectIdentitySpineRemedy, reviewFailureRequestRemedy } from "../scripts/review-gate/runtime/project-identity-remedy.js";
import { encodePrePublicationReplay, replayTokenFromAction } from "../scripts/review-gate/policy/pre-publication-replay.js";
import { ReviewLaneReadRequestSchema, ReviewLaneReadEnvelopeSchema, type ReviewLaneReadRequest } from "../scripts/review-gate/lane-read-schema.js";
import { ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { createReviewInvocationResolver, resolveReviewInvocation, type ReviewInvocationOptions, type ReviewInvocationContext, type ReviewInvocationInput } from "../scripts/review-gate/runtime/invocation.js";
import { resolveHostedAwaitInvocation, resolveHostedRequestInvocation, retainHostedRequestReference, retainHostedAwaitReference,
  authorizeLaterHostedCapacity, hostedRequestIndexWorkItem, hostedVehicleUnresolved, readHostedLaterClosure,
  readSingletonHostedTerms } from "../scripts/review-gate/runtime/hosted-invocation.js";
import { resolveReviewSourceInvocation } from "../scripts/review-gate/runtime/source-invocation.js";
import { completeFrontlineReviewVehicle, completingFrontlineReviewVehicle } from "../lib/store/review-refusal-vehicle.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { isFrontlineAction } from "../lib/store/attest-publication.js";
import { resolveReviewOperationInvocation, retainReviewOperationReference, reviewContinuationRequestError, ReviewContinuationReferenceError } from "../scripts/review-gate/runtime/continuation-invocation.js";
import { resolveNativeOwnerlessReviewPolicy } from "../scripts/review-gate/runtime/review-policy-context.js";
import { resolveLocalReviewInvocation, resolveLocalReviewResumeInvocation, resolveLocalReviewAttestInvocation, resolveLocalReviewCancelInvocation, resolveReviewPolicyInvocation } from "../scripts/review-gate/runtime/local-review-invocation.js";
import { resolveReduceInvocation } from "../scripts/review-gate/runtime/reduce-invocation.js";
import { createReviewCompositionContext, type ReviewCompositionContext } from "../scripts/review-gate/runtime/composition-context.js";
import { readReviewLane } from "../scripts/review-gate/runtime/lane-read-composition.js";
import {
  advancedPrePublicationReplayRefusal, buildPrePublicationResumeCommand, decodePrePublicationContinuation,
  missingAdvancedPrePublicationJudgment, postAttestJudgmentMismatch, prePublicationCompositionInput,
  prePublicationReplayJudgment, prepareSavedPrePublicationJudgment, readPrePublicationCall,
  rebindAdvancedPrePublicationReplay, scopeJudgmentTargetExamined, type ReviewPrePublicationJudgment,
} from "./review-pre-publication-replay.js";
import { reviewDiscoverableCommandInputSchema } from "./review-request-schema.js";
import { confirmReviewCorrectionLeg } from "../scripts/review-gate/policy/review-next-pass.js";

import { readOwedReviewSources } from "../scripts/review-gate/runtime/review-launch-routing.js";
import { laterCodeReadBasis, readActReviewClosure, readReviewClosure } from "../scripts/review-gate/runtime/review-closure.js";
import { readOwedCompletePass } from "../scripts/review-gate/runtime/owed-complete-pass.js";
import { readHeldAdditionalPass } from "../lib/store/kinds/review/decision/held-additional-pass.js";
import { compareSingletonReviewProducer } from "../scripts/review-gate/runtime/standing-review-comparison.js";
import { hasDeliveryReviewPlan, olderReviewProducer, readAcceptedStopComparison, readAcceptedStopFailure, usesLaunchedReviewAuthority } from "../scripts/review-gate/runtime/accepted-stop-policy.js";
import type { ReviewIntegrationBoundary } from "../lib/store/kinds/review/integration-boundary/schema.js";
import { launchOwedReadAt, type ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { projectReviewResolveCommandResult, projectReviewTerms } from "../scripts/review-gate/review-resolve-envelope.js";
import { resolveErrandMergeAct, resolveErrandPushAct } from "../scripts/review-gate/runtime/errand-act-closure.js";
import { createErrandMergeActReads, errandMergeActFacts } from "./errand-merge-act.js";
import { logWaitEnd } from "../scripts/integration/errand-run.js";
import { allocateFreshReviewPass } from "../scripts/review-gate/core/review-pass-allocation.js";
import { readResolveNextPassContext, readHostedErrandNextPassContext } from "./review-next-pass-context.js";
import { createNativeMemberTerminusBindings } from "../scripts/review-gate/runtime/native-member-terminus.js";
import { persistNativeTerminusBoundary, persistNativeTerminusDecision } from "../scripts/review-gate/runtime/native-terminus-persistence.js";
import { composeNativePolicyGrants } from "../scripts/review-gate/runtime/native-policy-grants.js";
import { resolveEvidenceBoundReviewPolicyContinuation } from "../scripts/review-gate/policy/review-policy-evidence.js";
import type { ApprovedDispositionRecordReader, ReviewInFlightPort, ReviewOperationStateStore, ReviewFactPut } from "../scripts/review-gate/core/ports.js";
import type { EvidenceBoundReviewPolicyDependencies } from "../scripts/review-gate/policy/review-policy-evidence.js";

import { createCandidateResponseHeadContinuationReader } from
  "../scripts/review-gate/runtime/candidate-response-head-continuation.js";
import { deriveReviewChunkingSubject } from "../scripts/review-gate/policy/review-chunking-subject.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z, type ZodType } from "zod";

import {
  declareCliOptionSite,
  declareInteractionSite,
  type CommandInputDeclaration,
} from "../lib/command-input/declaration.js";
import {
  resolveProcessInteractionContext,
  type InteractionContext,
} from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { createHostedSettlementHeadRegistration } from "../scripts/review-gate/hosted/settlement-head.js";
import {
  createGitExec,
  createRawGitExec,
} from "../lib/io-context.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { carryReviewStatusRetry, reviewStatusRouteArgv } from "../scripts/review-gate/status-route.js";
import type { ConfigSettings } from "../lib/config/schema.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../lib/delivery/local-stores.js";
import { sameDeliveryReviewMemberVehicle } from "../lib/delivery/review-vehicle.js";
import { DeliveryPlanV1Codec } from "../lib/delivery/plan.js";
import { RepositoryGitCommonStatePublisher } from "../lib/git-common-state.js";
import type { GitExec, RawGitExec } from "../lib/git/exec.js";
import { canonicalDigest, canonicalize, type CanonicalDigest } from "../lib/kernel/index.js";
import { SlugSchema } from "../lib/kernel/schema/slug.js";
import {
  readCandidateRecord,
} from "../lib/store/kinds/review/candidate/access.js";
import type { Store } from "../lib/store/contract.js";
import { sameOwner } from "../lib/store/identity.js";
import { readAncestry } from "../lib/work-unit/git-decomposition-object-readers.js";
import { resolveArcRoot } from "../lib/paths.js";
import {
  readCompletedReviewTerminusOwner,
  readIndexedHostedReviewErrand,
  resolveCurrentHostedReviewErrand,
} from "./review-locus-context.js";
import { prePublicationPendingReviewRefusal } from "../scripts/review-gate/core/pre-publication-remedy.js";
import type { SpineRemedy } from "../scripts/integration/spine-refusal.js";

import { resolveReviewActiveWu, resolveNamedReviewWorkUnitInvocation } from "../scripts/review-gate/runtime/review-work-unit.js";
import {
  ReviewChunkingResolveEnvelopeSchema,
  ReviewCommandErrorEnvelopeSchema,
  prePublicationCandidateRefusal,
  prePublicationRemedy,
  prePublicationRoutingMismatchRemedy,
  prePublicationTargetRemedy,
  type PrePublicationCandidateContinuation,
  type ReviewCommandErrorCode,
  type ReviewPrePublicationRefusalCode,
} from "../scripts/review-gate/core/review-command-envelope.js";
import {
  ReviewChunkingResolveCommandRequestSchema,
  ReviewChunkingResolveRequestSchema,
  type ReviewChunkingResolveCommandRequest,
  type ReviewChunkingResolveRequest,
} from "../scripts/review-gate/core/review-chunking-command-schema.js";
import type { DeliveryMemberBinding } from "../scripts/review-gate/core/delivery-member-lookup.js";
import { DeliveryBindingLookup } from "../scripts/review-gate/core/delivery-binding-lookup.js";
import { resolveConfiguredLanePolicy } from "../scripts/review-gate/policy/lane-policy-config.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../scripts/review-gate/policy/standard-review.js";
import { routingInputDiagnostics } from "../scripts/review-gate/policy/routing-reason-facts.js";
import {
  createPrePublicationCompositionDependencies,
} from "../scripts/review-gate/policy/pre-publication-composition.js";
import {
  applyCarriedOwnerAcceptedTerminus,
  applyCarriedStandardReviewReservation,
  consumeOwnerAcceptedTerminus,
  composePrePublicationReviewRequest,
  PrePublicationLaneJudgmentsSchema,
  type CandidateRead,
  type PrePublicationComposition,
} from "../scripts/review-gate/policy/pre-publication-request.js";
import {
  PrePublicationReviewEnvelopeSchema,
  projectPrePublicationReview,
  type PrePublicationReviewEnvelope,
  type PrePublicationReviewRequest,
} from "../scripts/review-gate/policy/pre-publication-procedure.js";
import { CandidateReviewResumeBoundaryV2Schema } from "../scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { bindPrePublicationCarriedTerminus } from "../scripts/review-gate/policy/pre-publication-carried-terminus.js";
import { handComposedReviewStopError, OwnerAcceptedReviewTerminusSchema } from "../scripts/review-gate/policy/review-terminus.js";
import {
  CandidateReviewResumeBoundarySchema,
  IntegrationBoundaryLocusV2Schema,
  parseIntegrationBoundaryLocus,
  type IntegrationBoundaryLocus,
  type PostAttestContinuation,
} from "../scripts/review-gate/policy/integration-boundary-locus.js";
import {
  readSubmissionBoundaryVersioned,
  readStoredSubmissionBoundaryVersioned,
  SubmissionBoundaryVersionConflictError,
  writeSubmissionBoundary,
} from "../lib/store/kinds/review/integration-boundary/access.js";
import { resolveSubmissionBoundaryPath } from "../lib/store/kinds/review/paths.js";
import type { VersionedSubmissionBoundary } from "../lib/store/kinds/review/integration-boundary/schema.js";
import { createReviewRequirement } from "../scripts/review-gate/core/gate-contract-v2.js";
import { GitObjectIdSchema } from "../scripts/review-gate/core/gate-contract-v2-schema.js";
import type { ReviewResult } from "../scripts/review-gate/core/review-result.js";
import {
  candidateExpectsEarlierReviewAttempt,
  earlierAttemptRetainsReservationPosition,
  projectComparedEarlierReview, projectEarlierReviewApplicability,
} from
  "../scripts/review-gate/policy/earlier-review-applicability.js";
import {
  bindReviewSourceReference,
} from "../scripts/review-gate/core/review-source-reference.js";
import {
  LaneSubjectLineageSchema,
  type LaneSubjectLineage,
} from "../scripts/review-gate/core/lane-admission.js";
import {
  confirmErrandFixResponseApplicability,
  confirmNonDeliveryIncrementalApplicability,
} from
  "../scripts/review-gate/policy/local-review-coverage-selection.js";
import { readLiveErrandClaimId } from
  "../scripts/review-gate/hosts/local/live-context.js";
import { createHostedPassJudgmentContext } from "../scripts/review-gate/runtime/native-hosted-pass-judgments.js";
import {
  projectReviewPolicyAttempt,
  StandardReviewPolicyCommandRequestSchema,
  ReviewResolveEnvelopeSchema,
  type ReviewPolicyCommandRequest,
} from "../scripts/review-gate/policy/review-policy-driver.js";
import {
  assertEvidenceBoundReviewExecutionAdmission,
  resolveEvidenceBoundReviewPolicy,
} from
  "../scripts/review-gate/policy/review-policy-evidence.js";
import { writeCommandResult, type ReadingFacts } from "./command-result-reading.js";
import {
  evaluateReviewReadiness,
  ReviewReadinessEnvelopeSchema,
  ReviewReadinessRequestSchema,
  type ReviewReadinessEnvelope,
  type ReviewReadinessRequest,
} from "../scripts/review-gate/readiness.js";
import {
  MergeLockCommandErrorEnvelopeSchema,
  MergeLockHoldEnvelopeSchema,
  MergeLockReleaseEnvelopeSchema,
  MergeLockResolveEnvelopeSchema,
  type MergeLockCommandMode,
} from "../scripts/review-gate/merge-lock-command-envelope.js";
import {
  MergeLockResolveRequestSchema,
  MergeLockTransitionRequestSchema,
  holdMergeLock,
  releaseMergeLock,
  resolveMergeLock,
  type MergeLockPort,
  type MergeLockResolveRequest,
  type MergeLockTransitionRequest,
} from "../scripts/review-gate/merge-lock.js";
import { GhMergeLockPort } from "../scripts/review-gate/hosts/github/merge-lock.js";
import { GhDeliveryHostPort } from "../scripts/delivery/hosts/github.js";
import { RepositoryDeliveryMemberLookup } from "../scripts/review-gate/hosts/local/delivery-member-lookup.js";
import { resolveAcceptableDeliveryBaseRefs } from
  "../scripts/review-gate/core/delivery-member-lookup.js";
import { resolveReviewHeadRef } from "../scripts/review-gate/core/review-subject.js";
import { readMergeLockSetting } from "../scripts/review-gate/hosts/local/merge-lock-config.js";
import { resolveReviewChunkingCommand } from "../scripts/review-gate/policy/review-chunking-command.js";
import { deriveReviewLaunchSizingSubject } from "../scripts/review-gate/runtime/review-launch-sizing.js";
import { readCommittedReviewDifference } from "../scripts/review-gate/runtime/local-ordered-read.js";
import { HostedPendingLocalReviewError } from "../scripts/review-gate/core/hosted-request-refusal.js";
import { HostedRequestInputSchema, type HostedLaunchInput } from "../scripts/review-gate/runtime/hosted-request-input.js";
import { stampSteps, withGeneration, withoutGeneration } from "../scripts/review-gate/core/run-fields.js";
import { createReviewAct, type ReviewActPort } from "../scripts/review-gate/runtime/review-act.js";
import { readCommandRun, readLanePolicy, readReviewRun } from "../scripts/review-gate/runtime/review-run.js";
import { breakOutOfPrepare, breakOutOfRefusal, breakOutOfResolve, breakOutOfResponse } from "../scripts/review-gate/runtime/run-break-out.js";
import { reviewAttemptLaunchRequestId } from "../lib/store/kinds/review/launch/request-id.js";
import { assertHostedLaunchObservation, assertHostedLaunchPass, bindFreshHostedLaunch, findHostedLaunchId, hostedLaunchWriter, requireHeldHostedLaunch,
  readHostedLaunch, readHostedLaunchRequestIds, selectHostedLaunchPolicyProgress, type HostedLaunchRead }
  from "../scripts/review-gate/runtime/hosted-launch-admission.js";
import { checkHostedEarlierCoverage, hostedChangeRequestObservationError, HostedRequestObservationError,
  hostedAdmissionBaseReader, observeHostedRequestBase, projectHostedRequestRefusal, requireHostedRequestObservation }
  from "../scripts/review-gate/runtime/hosted-request-observation.js";
import {
  HostedRequestResultSchema,
  hostedAdmissionMatchesRequest,
  hostedAwaitAction,
  projectHostedRequestAdmissionResolution,
  requestHostedReview,
  HostedErrandProgressBindingSchema,
  type HostedRequestAdmissionResolution,
  type HostedRequestEnvelope,
  type HostedReviewAdapter,
  type HostedErrandProgressBinding,
  type HostedRequestVehicle,
  type HostedReviewCoverage,
  type HostedProviderId,
  type HostedTarget,
} from "../scripts/review-gate/hosted/request.js";
import {
  HostedAwaitEnvelopeSchema,
  awaitHostedReview,
  type HostedAwaitEnvelope,
  type HostedReviewObserver,
} from "../scripts/review-gate/hosted/await.js";
import { resolveHostedAwaitTiming } from "../scripts/review-gate/hosted/await-config.js";
import { observeAwaitedHead, type HostedAwaitHead } from "../scripts/review-gate/hosted/await-checks.js";
import { observeHostedCompletion } from "../scripts/review-gate/runtime/hosted-completion-observation.js";
import { AwaitTimingError, resolveAwaitTiming, type AwaitTimingDiagnostic, type ResolvedAwaitTiming }
  from "../scripts/review-gate/await-timing.js";
import {
  acknowledgeHostedRequest,
  hostedLaneAttemptId,
  laneContinuationOperationId,
  readLaneProgressOwnerVersioned,
  readLaneResponsePerformance,
  readLaneProgress,
  recordHostedRequestAdmission,
  recordHostedRequestConclusion,
  resolveHostedAwaitResult,
  HostedAwaitEndedError,
  settleHostedAttemptFinding,
} from "../scripts/review-gate/lane-progress.js";
import { laneSubjectOwnerMatches } from "../scripts/review-gate/core/lane-admission.js";
import type {
  LaneProgressState,
  LaneResponsePerformance,
} from "../scripts/review-gate/core/operation-state-schema.js";
import {
  assertEvidenceBoundCandidateHostedReservationPolicyAdmission,
  assertHostedErrandAdmission,
  assertHostedErrandBindingAuthority,
  assertHostedReservationAdmission,
  assertHostedReservationBindingAuthority,
  assertEvidenceBoundHostedReservationPolicyAdmission,
  configuredSourceSuffix,
  hostedReservationAttemptsForTarget,
} from
  "../scripts/review-gate/policy/hosted-reservation-admission.js";
import { createHostedReservationDischargeReader } from
  "../scripts/review-gate/policy/hosted-reservation-discharge.js";
import { HostedRequestOwnerIndex, type HostedRequestOwnerIndexRecord } from
  "../scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import {
  resolveRepositoryIdentity,
  withRepositoryReviewOperationLock,
} from "../scripts/review-gate/hosts/local/git-common-state.js";
import {
  confirmCurrentDispositionSet,
} from "../scripts/review-gate/hosts/local/disposition-record-store.js";
import { currentApprovedDispositionNode } from "../scripts/review-gate/core/advisory-records.js";
import { createRepositoryReviewResultReader } from
  "../scripts/review-gate/hosts/local/review-result-reader-composition.js";
import {
  HostedSettleCommandRequestSchema,
  HostedSettleEnvelopeSchema,
  hostedFixNotPerformedResult,
  settleHostedFinding,
  withVerifiedFixHeadRetry,
} from "../scripts/review-gate/hosted/settle.js";
import { explainHostedSettlementBindingMismatch } from
  "../scripts/review-gate/hosted/settlement-binding.js";
import {
  HostedDismissEnvelopeSchema,
  HostedDismissResultSchema,
  dismissHostedReview,
} from "../scripts/review-gate/hosted/dismiss.js";
import {
  GhHostedReviewPort,
  hostedGhRunner,
  type HostedProcessRunner,
} from "../scripts/review-gate/hosted/gh-process.js";
import { CodeRabbitHostedAdapter } from "../scripts/review-gate/hosted/coderabbit.js";
import { CodexHostedAdapter } from "../scripts/review-gate/hosted/codex.js";
import { createLocalPrepareDependencies } from "../scripts/review-gate/runtime/local-prepare-composition.js";
import {
  LocalPrepareRequestSchema,
  prepareLocalReview,
} from "../scripts/review-gate/runtime/local-prepare.js";
import { fixRoundMergesMember, requestedHostedLook, withLocalFixRoundMerges } from "../scripts/review-gate/runtime/fix-round-base-merges.js";
import { continueAfterRespond, ReviewRespondPrintedEnvelopeSchema } from "../scripts/review-gate/review-respond-continuations.js";
import {
  closureStepWithReturn, continueAfterResolve, ReviewResolvePrintedEnvelopeSchema, unreadableLaterRead, withChangeRequestContinuation,
  withHostedRequest,
} from "../scripts/review-gate/review-resolve-continuations.js";
import { projectSingletonPrePublicationResult } from "../scripts/review-gate/policy/singleton-pre-publication-result.js";
import {
  ChangeRequestResolvePrintedResultSchema, ChecksAwaitPrintedResultSchema, checksAwaitRemedy, continueChangeRequestResolve,
  continueChecksAwait, type ChecksAwaitChoices,
} from "../scripts/review-gate/change-request-continuations.js";
import {
  withLocalReaderJudgment, continueAfterHostedAwait, continueAfterHostedRequest, continueAfterHostedSettle, HostedAwaitPrintedResultSchema,
  HostedRequestCommandResultSchema, HostedSettleCommandResultSchema,
} from "../scripts/review-gate/hosted/hosted-continuations.js";
import { recordedHostedScope } from "../scripts/review-gate/runtime/hosted-request-input.js";
import {
  continueAfterAttest, continueAfterCancel, continueAfterPrepare, continueAfterReduce, continueAfterResume, joinPendingCriteria, withCancelledHoldContinuation,
  LocalAttestCommandEnvelopeSchema, LocalCancelCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema,
  LocalResumeCommandEnvelopeSchema, ReduceCommandEnvelopeSchema,
} from "../scripts/review-gate/core/review-local-continuations.js";
import { readCancelledHeldRetry } from "../scripts/review-gate/runtime/local-launch-admission.js";
import { cancelLocalReviewCommand, LocalCancelRequestSchema } from "../scripts/review-gate/runtime/local-cancel-command.js";
import { createLocalAttestDependencies } from "../scripts/review-gate/runtime/local-attest-composition.js";
import {
  LocalAttestRequestSchema,
  attestLocalReviewCommand,
} from "../scripts/review-gate/runtime/local-attest-command.js";
import { createLocalResumeDependencies } from "../scripts/review-gate/runtime/local-resume-composition.js";
import {
  LocalResumeRequestSchema,
  resumeLocalReviewCommand,
} from "../scripts/review-gate/runtime/local-resume-command.js";
import { createRespondDependencies } from "../scripts/review-gate/runtime/respond-composition.js";
import { namesFixRound, RespondFixRoundRequestSchema, selectFixRoundInvocation }
  from "../scripts/review-gate/runtime/respond-fix-round.js";
import { continueToNextLook } from "../scripts/review-gate/review-fix-round-continuations.js";
import { readFixHeadMarks } from "../scripts/review-gate/runtime/review-launch-marks.js";
import { withApprovalRequest } from "../scripts/review-gate/runtime/approval-policy-request.js";
import {
  parseRespondRequest,
  respondToReviewCommand,
} from "../scripts/review-gate/runtime/respond-command.js";
import { reviewRespondRemedy } from "../scripts/review-gate/runtime/respond-remedy.js";
import { executeCriteriaResponse, namesCriteriaResponse, RespondCriteriaRequestSchema } from "../scripts/review-gate/runtime/criteria-response.js";
import { ReviewRespondCommandRequestSchema, RespondSeparationRequestSchema,
  executeResponseSeparation } from "../scripts/review-gate/runtime/response-separation.js";
import {
  HostedReviewAdmissionError,
  HostedIncrementalCoverageError,
  StaleLaneAttemptsError,
  StaleReviewTargetError,
  hostedAwaitAdmissionRemedy,
  hostedRequestAdmissionRemedy,
  localPrepareAdmissionRemedy,
  reviewResolveError,
  reviewResolveRemedy,
  requireReviewSourceSelection,
  staleReviewTargetResult,
} from "../scripts/review-gate/runtime/review-policy-remedy.js";
import { ReviewDriverAdmissionError } from "../scripts/review-gate/policy/review-execution-admission.js";
import { createReduceDependencies } from "../scripts/review-gate/runtime/reduce-composition.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../scripts/review-gate/policy/review-source-eligibility.js";
import { readCriteriaCompanion } from "../scripts/review-gate/runtime/response-look-facts.js";
import {
  ReduceCommandError,
  ReduceRequestSchema,
  reduceReviewCommand,
} from "../scripts/review-gate/runtime/reduce-command.js";
import {
  ChangeRequestResolveCliInputSchema,
  ChangeRequestResolveInputSchema,
  ChangeRequestResolveResultSchema,
  resolveChangeRequest,
  type ChangeRequestResolveInput,
  type ChangeRequestResolveResult,
} from "../scripts/review-gate/change-request.js";
import { createGhChangeRequestResolutionPort } from "../scripts/review-gate/hosts/github/change-request.js";
import {
  composeDeliveryMemberTarget,
  confirmLocalReviewTarget,
  deriveHostedCheckoutTarget,
  deriveLocalReviewTarget,
  deriveLocalReviewTargetFromCoordinates,
  readLocalReviewBaseTip,
} from "../scripts/review-gate/hosts/local/repository-target.js";
import {
  MergeMethodSchema,
  MergeMethodStackPositionSchema,
  MergeMethodResolveResultSchema,
  mergeMethodResolveArgv,
  resolveMergeMethod,
  type MergeMethodResolveResult,
  type MergeMethodStackPosition,
} from "../scripts/review-gate/merge-method.js";
import { createGhMergeMethodPolicyPort } from "../scripts/review-gate/hosts/github/merge-method.js";
import {
  ChecksAwaitCommandResultSchema,
  ChecksAwaitInputSchema,
  awaitRequiredChecks,
  composeChecksAwaitFailureLogs,
  type ChecksAwaitResult,
} from "../scripts/review-gate/checks-await.js";
import { createGhRequiredChecksPort } from "../scripts/review-gate/hosts/github/checks-await.js";
import { createGhHostHoldPorts } from "../scripts/review-gate/hosts/github/host-hold-ports.js";
import type { BoundedWaitClock } from "../scripts/review-gate/bounded-wait.js";
import { awaitHostMerge } from "../scripts/review-gate/host-merge-await.js";
import {
  retrieveFailedCheckLogs,
  type FailedCheckLogsInput,
  type FailedCheckLogsResult,
} from "../scripts/review-gate/failed-check-logs.js";
import { createGhFailedCheckLogsPort } from
  "../scripts/review-gate/hosts/github/failed-check-logs.js";
import { createLocalFailedCheckLogStore } from
  "../scripts/review-gate/hosts/local/failed-check-logs.js";
import {
  createReviewStatusPort,
  readRoutedObligation,
  ReviewStatusWrongRouteError,
  resolveReviewStatusForWorkUnit,
} from "../scripts/review-gate/status-composition.js";
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import {
  ReviewStatusCommandResultSchema,
  projectReviewStatusCommandResult,
  resolveReviewStatus,
  ReviewStatusSourceIdSchema,
  ReviewStatusTargetInputSchema,
  ReviewStatusWorkUnitInputSchema,
  type ReviewStatusResult,
  type ReviewStatusWorkUnitInput,
} from "../scripts/review-gate/status.js";
import {
  DeliveryReviewTerminusAcceptanceInputSchema,
  DeliveryReviewTerminusAcceptanceResultSchema,
  resolveDeliveryReviewTerminusAcceptance,
  type DeliveryReviewTerminusAcceptanceInput,
  type DeliveryReviewTerminusAcceptanceResult,
} from "../scripts/review-gate/policy/delivery-review-terminus.js";

/**
 * Canonical paths of the review commands sharing the JSON request-source operand without schema
 * discovery. Empty while every review request root is registered; a new verb lands here until its
 * request schema is registered and its path moves to the discoverable list below.
 */
const REVIEW_JSON_COMMAND_PATHS = [] as const;

/** Schema-discoverable request boundaries; every review request root is registered. */
export const REVIEW_PUBLIC_REQUEST_SCHEMA_PATHS = [
  "review changeset resolve",
  "review launch",
  "review stop",
  "review resolve",
  "review hosted await",
  "review reduce",
  "review respond",
  "review report",
  "review hosted request",
  "review readiness",
  "review lane read",
  "review adversarial record",
  "review hosted settle",
  "review hosted dismiss",
  "review local prepare",
  "review local attest",
  "review local cancel",
  "review local resume",
  "review terminus accept",
] as const;

/** Canonical paths of the merge-lock commands sharing the same JSON request-source operand. */
const MERGE_LOCK_JSON_COMMAND_PATHS = [
  "merge lock resolve",
  "merge lock hold",
  "merge lock release",
] as const;

const reviewChangeRequestInputRegistration: CommandInputRegistration = {
  commandPath: "review change-request resolve",
  schema: ChangeRequestResolveCliInputSchema,
  schemaFields: {
    "option.head-ref": "headRef",
    "option.head-sha": "headSha",
    "option.require-remote": "requireRemote",
  },
};

const reviewChecksAwaitInputRegistration: CommandInputRegistration = {
  commandPath: "review checks await",
  schema: ChecksAwaitInputSchema,
  schemaFields: {
    "option.repository": "repository",
    "option.pull-request": "pullRequest",
    "option.head-sha": "headSha",
    "option.timeout-ms": "timeoutMs",
    "option.poll-interval-ms": "pollIntervalMs",
    "option.for-merge": "forMerge",
  },
};

export const ReviewStatusCliInputSchema = z.strictObject({
  target: z.string().trim().min(1).optional(),
  workUnit: SlugSchema.optional(),
  ceilingOverride: z.string().trim().min(1).optional(),
  additionalPass: z.string().trim().min(1).optional(),
  coverage: z.enum(["complete", "incremental"]).optional(),
  source: ReviewStatusSourceIdSchema.optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
}).superRefine((input, context) => {
  if ((input.target === undefined) === (input.workUnit === undefined)) {
    context.addIssue({
      code: "custom",
      message: "exactly one of --target or --work-unit is required",
    });
  }
});

/** Syntax-owned input for the pre-publication review procedure. */
export const ReviewPrePublicationInputSchema = z.strictObject({
  name: SlugSchema,
  selfReview: z.literal("settled").optional(),
  changeSet: z.string().trim().min(1, "A JSON change-set file path, or - for stdin, is required.")
    .optional(),
  lanes: z.string().trim().min(1, "A JSON lane-judgment file path, or - for stdin, is required.")
    .optional(),
  resume: z.string().regex(/^[A-Za-z0-9_-]+$/u).optional(),
  criteriaResult: z.string().trim().min(1, "A JSON criteria-result file path, or - for stdin, is required.").optional(),
}).superRefine((input, context) => {
  if ([input.changeSet, input.lanes, input.criteriaResult].filter(source => source === "-").length > 1) {
    context.addIssue({ code: "custom", message: "Only one of --change-set, --lanes and --criteria-result may read stdin." });
  }
  if (input.resume !== undefined
    && (input.selfReview !== undefined || input.changeSet !== undefined || input.lanes !== undefined)) {
    context.addIssue({ code: "custom", path: ["resume"], message: "--resume cannot be combined with judgment options." });
  }
});

const reviewPrePublicationInputRegistration: CommandInputRegistration = {
  commandPath: "review pre-publication",
  schema: ReviewPrePublicationInputSchema,
  schemaFields: {
    "operand.name": "name",
    "option.self-review": "selfReview",
    "option.change-set": "changeSet",
    "option.lanes": "lanes",
    "option.resume": "resume",
    "option.criteria-result": "criteriaResult",
  },
};

const reviewStatusInputRegistration: CommandInputRegistration = {
  commandPath: "review status",
  schema: ReviewStatusCliInputSchema,
  schemaFields: {
    "option.target": "target",
    "option.work-unit": "workUnit",
    "option.ceiling-override": "ceilingOverride",
    "option.additional-pass": "additionalPass",
    "option.coverage": "coverage",
    "option.source": "source",
    "option.local-code-reader-unavailable": "localCodeReaderUnavailable",
  },
};

/** the target branch and stack position for merge-method resolution */
export const ReviewMergeMethodResolveInputSchema = z.strictObject({
  base: z.string().min(1).optional(),
  stackPosition: MergeMethodStackPositionSchema.default("non-delivery"),
});

const reviewMergeMethodResolveInputRegistration: CommandInputRegistration = {
  commandPath: "review merge-method resolve",
  schema: ReviewMergeMethodResolveInputSchema,
  schemaFields: { "option.base": "base", "option.stack-position": "stackPosition" },
};

/** Registry contributions owned by the review and merge-lock command adapters. */
export const reviewCommandInputRegistrations = [
  ...[...REVIEW_JSON_COMMAND_PATHS, ...MERGE_LOCK_JSON_COMMAND_PATHS].map((commandPath) => ({
    commandPath,
    schema: reviewCommandInputSchema(),
    schemaFields: { "operand.input": "input" },
  })),
  ...REVIEW_PUBLIC_REQUEST_SCHEMA_PATHS.map((commandPath) => ({
    commandPath,
    schema: reviewDiscoverableCommandInputSchema(),
    schemaFields: { "operand.input": "input", "option.schema": "schema" },
  })),
  reviewChangeRequestInputRegistration,
  reviewChangeRequestOpenInputRegistration,
  reviewChecksAwaitInputRegistration,
  reviewStatusInputRegistration,
  reviewMergeMethodResolveInputRegistration,
  reviewPrePublicationInputRegistration,
] satisfies readonly CommandInputRegistration[];

export interface ReviewChangeRequestResolveOptions {
  headRef: string;
  headSha: string;
  requireRemote?: boolean;
}

export interface ReviewChangeRequestResolveHandlerDependencies {
  resolve(input: ChangeRequestResolveInput, cwd: string): Promise<ChangeRequestResolveResult>;
  resolveRoot(cwd: string): string | null;
  readBaseRef(cwd: string): Promise<string>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/** Resolve one exact head's host-anchored change-request disposition. */
export async function handleReviewChangeRequestResolve(
  options: ReviewChangeRequestResolveOptions,
  interaction?: InteractionContext,
  overrides: Partial<ReviewChangeRequestResolveHandlerDependencies> = {},
): Promise<void> {
  const exec = createGitExec(interaction?.subprocess);
  const dependencies: ReviewChangeRequestResolveHandlerDependencies = {
    resolve: async (input, cwd) => {
      const reads = interaction?.reviewReads?.forCheckout(cwd);
      const git = reads?.exec ?? exec;
      return resolveChangeRequest({ ...input, acceptableBaseRefs: await resolveAcceptableDeliveryBaseRefs(
        new RepositoryDeliveryMemberLookup({ exec: git, cwd, reads }), input.headSha,
      ) }, createGhChangeRequestResolutionPort(git, cwd));
    },
    resolveRoot: (cwd) => resolveArcRoot(cwd),
    readBaseRef: async (cwd) => {
      await requireReviewRepository(exec, cwd);
      const config = await readConfigSettings(cwd);
      if (config.warnings.length > 0) throw new Error(config.warnings.join("; "));
      return config.settings["branch.base"];
    },
    write: (text) => { writeCommandResult(text); },
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const parsed = ChangeRequestResolveCliInputSchema.safeParse({
    headRef: options.headRef,
    headSha: options.headSha,
    ...(options.requireRemote === true ? { requireRemote: true } : {}),
  });
  if (!parsed.success) {
    dependencies.write(`${JSON.stringify(ChangeRequestResolveResultSchema.parse({
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      targetRef: null,
      state: "blocked",
      nextAction: "stop",
      reason: "invalid-input",
      detail: parsed.error.issues.map((issue) => issue.message).join("; "),
      remedy: spineRemedy(
        "Change-request resolution requires an exact branch and head.",
        "Review command usage",
        ["arc", "review", "change-request", "resolve", "--help"],
      ),
    }))}\n`);
    dependencies.setExitCode(64);
    return;
  }
  const cwd = dependencies.resolveRoot(process.cwd());
  if (cwd === null) {
    dependencies.write(`${JSON.stringify(ChangeRequestResolveResultSchema.parse({
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      targetRef: null,
      state: "blocked",
      nextAction: "stop",
      reason: "host-failure",
      detail: "Change-request resolution must run inside an ARC project.",
    }))}\n`);
    dependencies.setExitCode(1);
    return;
  }
  let result: ChangeRequestResolveResult;
  try {
    result = await dependencies.resolve(ChangeRequestResolveInputSchema.parse({
      ...parsed.data,
      baseRef: await dependencies.readBaseRef(cwd),
    }), cwd);
  } catch (error) {
    result = ChangeRequestResolveResultSchema.parse({
      schemaVersion: 1,
      mode: "review-change-request-resolve",
      targetRef: null,
      state: "blocked",
      nextAction: "stop",
      reason: "host-failure",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
  dependencies.write(`${JSON.stringify(ChangeRequestResolvePrintedResultSchema.parse(
    continueChangeRequestResolve(ChangeRequestResolveResultSchema.parse(result))))}\n`);
}

/** options supplied with the merge-method resolver command */
export interface ReviewMergeMethodResolveOptions {
  base?: string;
  stackPosition?: string;
}

/** dependencies that read and report configured merge-method policy */
export interface ReviewMergeMethodResolveHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readConfiguredMethod(cwd: string): Promise<"merge" | "rebase" | "squash">;
  resolve(
    method: "merge" | "rebase" | "squash",
    stackPosition: MergeMethodStackPosition,
    baseRef?: string,
  ): Promise<MergeMethodResolveResult>;
  write(text: string): void;
  setExitCode(code: number): void;
}

async function readConfiguredMergeMethod(cwd: string): Promise<z.infer<typeof MergeMethodSchema>> {
  const config = await readConfigSettings(cwd);
  if (config.warnings.length > 0) throw new Error(config.warnings.join("; "));
  return MergeMethodSchema.parse(config.settings["merge.strategy"]);
}

/** validate the configured merge method against live host policy */
export async function handleReviewMergeMethodResolve(
  options: ReviewMergeMethodResolveOptions,
  overrides: Partial<ReviewMergeMethodResolveHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
): Promise<void> {
  const dependencies: ReviewMergeMethodResolveHandlerDependencies = {
    resolveRoot: (cwd) => resolveArcRoot(cwd),
    readConfiguredMethod: async (cwd) => {
      await requireReviewRepository(createGitExec(suppliedContext?.subprocess), cwd);
      return readConfiguredMergeMethod(cwd);
    },
    resolve: (method, stackPosition, baseRef) => resolveMergeMethod(
      method, createGhMergeMethodPolicyPort(hostedGhRunner, stackPosition), undefined, stackPosition, baseRef,
    ),
    write: (text) => process.stdout.write(text),
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const parsedStackPosition = MergeMethodStackPositionSchema.safeParse(options.stackPosition ?? "non-delivery");
  const stackPosition = parsedStackPosition.success ? parsedStackPosition.data : "non-delivery";
  if (!parsedStackPosition.success || options.base === "") {
    dependencies.write(`${JSON.stringify(MergeMethodResolveResultSchema.parse({
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: null,
      stackPosition,
      state: "blocked",
      nextAction: "stop",
      reason: "invalid-input",
      configuredMethod: null,
      allowedMethods: [],
      detail: parsedStackPosition.success ? "Supply a branch with --base." : "Stack position must be non-delivery, intermediate, or top.",
      remedy: spineRemedy(
        parsedStackPosition.success ? "Merge-method resolution requires a branch name with --base."
          : "Merge-method resolution requires a known stack position.",
        "Review command usage",
        ["arc", "review", "merge-method", "resolve", "--help"],
      ),
    }))}\n`);
    dependencies.setExitCode(1);
    return;
  }
  try {
    const root = dependencies.resolveRoot(process.cwd());
    if (root === null) throw new Error("Merge-method resolution must run inside an ARC project.");
    const configuredMethod = await dependencies.readConfiguredMethod(root);
    dependencies.write(`${JSON.stringify(MergeMethodResolveResultSchema.parse(
      await dependencies.resolve(configuredMethod, stackPosition, options.base),
    ))}\n`);
  } catch (error) {
    dependencies.write(`${JSON.stringify(MergeMethodResolveResultSchema.parse({
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository: null,
      stackPosition,
      state: "blocked",
      nextAction: "stop",
      reason: "policy-unreadable",
      configuredMethod: null,
      allowedMethods: [],
      detail: error instanceof Error ? error.message : String(error),
      remedy: spineRemedy(
        "The configured merge method must come from readable project and repository policy.",
        "Run from the target ARC project after repairing its configuration, then re-run",
        mergeMethodResolveArgv(stackPosition, options.base),
      ),
    }))}\n`);
    dependencies.setExitCode(1);
  }
}

/** options supplied with the command that waits on checks or on a merge */
export interface ReviewChecksAwaitOptions extends ChecksAwaitChoices {
  repository: string;
  pullRequest: string;
  headSha: string;
}

export interface ReviewStatusOptions {
  target?: string;
  workUnit?: string;
  ceilingOverride?: string;
  additionalPass?: string;
  coverage?: HostedReviewCoverage;
  source?: string;
  localCodeReaderUnavailable?: true;
}

export interface ReviewStatusHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  resolve(cwd: string, input: z.infer<typeof ReviewStatusTargetInputSchema>): Promise<ReviewStatusResult>;
  resolveWorkUnit(cwd: string, input: ReviewStatusWorkUnitInput): Promise<ReviewStatusResult>;
  write(text: string): void;
  setExitCode(code: number): void;
}

type ParsedReviewStatusInput = z.infer<typeof ReviewStatusTargetInputSchema>
  | z.infer<typeof ReviewStatusWorkUnitInputSchema>;

function emitReviewStatusProjectFailure(
  dependencies: ReviewStatusHandlerDependencies,
  input: ParsedReviewStatusInput,
): void {
  const detail = "Review status must run inside an ARC project.";
  dependencies.write(`${JSON.stringify(ReviewStatusCommandResultSchema.parse({
    schemaVersion: 1,
    mode: "review-status",
    target: "target" in input ? input.target : null,
    requiredChecks: "unavailable",
    routedObligation: { state: "blocked", detail },
    currentBaseOid: null,
    state: "blocked",
    nextAction: "stop",
    reason: "status-unavailable",
    detail,
    remedy: carryReviewStatusRetry(spineRemedy(
      "Review status requires repository-local ARC state.",
      "Change to the target ARC project, then re-run",
      reviewStatusRouteArgv("target" in input ? { kind: "target", target: input.target }
        : { kind: "work-unit", workUnitId: input.workUnitId }),
    ), input),
  }))}\n`);
  dependencies.setExitCode(1);
}

/** The remedy for a status read that could not resolve, keyed on what stopped it. */
function reviewStatusFailureRemedy(error: unknown, retryArgv: string[]) {
  if (error instanceof ProjectIdentityError) return projectIdentitySpineRemedy(error, retryArgv);
  if (error instanceof FrontlineReviewWorkError) return { invariant: error.message, text: error.remedy.text, argv: retryArgv };
  const native = nativeRefusalReport(error);
  if (native?.remedy.argv !== undefined) return spineRemedy(native.condition, native.remedy.text, native.remedy.argv);
  return error instanceof ReviewStatusWrongRouteError
    ? spineRemedy(
      "The --work-unit route requires a current delivery status action.",
      "For singleton review, use --target with the JSON targetRef from "
        + "arc review change-request resolve; inspect its syntax with",
      ["arc", "review", "status", "--help"],
    )
    : spineRemedy(
      "Review status could not read its repository or host evidence.",
      "Resolve the operational failure, then re-run",
      retryArgv,
    );
}

function emitReviewStatusResolutionFailure(
  dependencies: ReviewStatusHandlerDependencies,
  input: ParsedReviewStatusInput,
  error: unknown,
): void {
  const wrongRoute = error instanceof ReviewStatusWrongRouteError;
  const detail = error instanceof ProjectIdentityError ? `project-identity-unavailable: ${error.message}`
    : error instanceof Error ? error.message : String(error);
  const retryArgv = reviewStatusRouteArgv("target" in input ? { kind: "target", target: input.target }
    : { kind: "work-unit", workUnitId: input.workUnitId });
  dependencies.write(`${JSON.stringify(ReviewStatusCommandResultSchema.parse({
    schemaVersion: 1,
    mode: "review-status",
    target: "target" in input ? input.target : null,
    requiredChecks: "unavailable",
    routedObligation: { state: "blocked", detail },
    currentBaseOid: null,
    state: "blocked",
    nextAction: "stop",
    reason: wrongRoute ? "wrong-route" : "status-unavailable",
    detail,
    remedy: carryReviewStatusRetry(reviewStatusFailureRemedy(error, retryArgv), input),
  }))}\n`);
  dependencies.setExitCode(wrongRoute ? 64 : 1);
}

/** Preserve malformed JSON as invalid input for the status schema. */
function parseReviewStatusOption(value: string | undefined): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function emitReviewStatusInvalidInput(dependencies: Pick<ReviewStatusHandlerDependencies, "write" | "setExitCode">,
  detail: string, remedy: SpineRemedy): void {
  dependencies.write(`${JSON.stringify(ReviewStatusCommandResultSchema.parse({
    schemaVersion: 1,
    mode: "review-status",
    target: null,
    requiredChecks: "unavailable",
    routedObligation: { state: "blocked", detail },
    currentBaseOid: null,
    state: "blocked",
    nextAction: "stop",
    reason: "invalid-input",
    detail,
    remedy,
  }))}\n`);
  dependencies.setExitCode(64);
}

/** Resolve review, check, and base state for one opaque exact-target reference. */
export async function handleReviewStatus(
  options: ReviewStatusOptions,
  interaction?: InteractionContext,
  overrides: Partial<ReviewStatusHandlerDependencies> = {},
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const exec = createGitExec(interaction?.subprocess);
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(exec);
  const invocationFor = createReviewInvocationResolver(exec, { ...invocation, commandReads });
  const dependencies: ReviewStatusHandlerDependencies = {
    resolveRoot: (cwd) => resolveArcRoot(cwd),
    resolve: async (root, request) => {
      await requireReviewRepository(exec, root);
      return resolveReviewStatus(request, createReviewStatusPort({ ...invocationFor(root), cwd: root }));
    },
    resolveWorkUnit: async (root, request) => {
      await requireReviewRepository(exec, root);
      return resolveReviewStatusForWorkUnit({ ...invocationFor(root), cwd: root, ...request });
    },
    write: (text) => { writeCommandResult(text, settledStatusFacts); },
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const decoded = parseReviewStatusOption(options.target);
  const decodedCeilingOverride = parseReviewStatusOption(options.ceilingOverride);
  const decodedAdditionalPass = parseReviewStatusOption(options.additionalPass);
  const availability = options.localCodeReaderUnavailable === true ? { localCodeReaderUnavailable: true as const } : {};
  const parsedCli = ReviewStatusCliInputSchema.safeParse({
    ...(options.target === undefined ? {} : { target: options.target }),
    ...(options.workUnit === undefined ? {} : { workUnit: options.workUnit }),
    ...(options.ceilingOverride === undefined ? {} : { ceilingOverride: options.ceilingOverride }),
    ...(options.additionalPass === undefined ? {} : { additionalPass: options.additionalPass }),
    ...(options.coverage === undefined ? {} : { coverage: options.coverage }),
    ...(options.source === undefined ? {} : { source: options.source }),
    ...availability,
  });
  const parsed = options.workUnit === undefined
    ? ReviewStatusTargetInputSchema.safeParse({
        target: decoded,
        ...(options.ceilingOverride === undefined ? {} : { ceilingOverride: decodedCeilingOverride }),
        ...(options.additionalPass === undefined ? {}
          : { additionalPassAuthorization: decodedAdditionalPass }),
        ...(options.coverage === undefined ? {} : { coverage: options.coverage }),
        ...(options.source === undefined ? {} : { sourceId: options.source }),
        ...availability,
      })
    : ReviewStatusWorkUnitInputSchema.safeParse({
        workUnitId: options.workUnit,
        ...(options.ceilingOverride === undefined ? {} : { ceilingOverride: decodedCeilingOverride }),
        ...(options.additionalPass === undefined ? {}
          : { additionalPassAuthorization: decodedAdditionalPass }),
        ...(options.coverage === undefined ? {} : { coverage: options.coverage }),
        ...(options.source === undefined ? {} : { sourceId: options.source }),
      });
  if (!parsedCli.success || !parsed.success) {
    const detail = [...(parsedCli.success ? [] : parsedCli.error.issues), ...(parsed.success ? [] : parsed.error.issues)]
      .map(({ message }) => message).join("; ");
    emitReviewStatusInvalidInput(dependencies, detail, spineRemedy(
      "Review status requires the exact target emitted by change-request resolution.",
      "Review command usage",
      ["arc", "review", "status", "--help"],
    ));
    return;
  }
  const cwd = dependencies.resolveRoot(process.cwd());
  if (cwd === null) {
    emitReviewStatusProjectFailure(dependencies, parsed.data);
    return;
  }
  try {
    requireNativeReviewDecisionReferences(() => invocationFor(cwd).store.capabilities.stateOffBranch, parsed.data);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    emitReviewStatusInvalidInput(dependencies, detail, spineRemedy(detail,
      "Omit decisionKey to supply a fresh judgment here, then retry", ["arc", "review", "status", "--help"]));
    return;
  }
  try {
    dependencies.write(`${JSON.stringify(projectReviewStatusCommandResult(
      await commandReads.run(() => ("target" in parsed.data
        ? dependencies.resolve(cwd, parsed.data)
        : dependencies.resolveWorkUnit(cwd, parsed.data))),
    ))}\n`);
  } catch (error) {
    emitReviewStatusResolutionFailure(dependencies, parsed.data, error);
  }
}

export interface ReviewTerminusAcceptHandlerDependencies extends ReviewHandlerBoundary {
  accept(
    request: DeliveryReviewTerminusAcceptanceInput,
    root: string,
    interaction?: InteractionContext,
  ): Promise<DeliveryReviewTerminusAcceptanceResult>;
}

/**
 * Stage a newly written or crash-recovered exact Owner-terminus boundary.
 *
 * @param input - Repository, Git boundary, work unit, and terminus acceptance result.
 * @returns The original result, or a commit-required result when exact replay recovers unstaged bytes.
 */
export async function stageDeliveryReviewTerminusBoundary(input: {
  readonly root: string;
  readonly workUnitId: string;
  readonly exec: GitExec;
  readonly result: DeliveryReviewTerminusAcceptanceResult;
}): Promise<DeliveryReviewTerminusAcceptanceResult> {
  if (input.result.state === "recorded" && input.result.nextAction === "continue") return input.result;
  const boundaryPath = resolveSubmissionBoundaryPath(input.workUnitId);
  if (input.result.state === "recorded") {
    if (input.result.boundaryPath !== boundaryPath) {
      throw new Error("The recorded Owner terminus returned an unexpected boundary path.");
    }
    await input.exec("git", ["add", "--", boundaryPath], { cwd: input.root });
    return input.result;
  }
  if (input.result.state !== "exact-replay") return input.result;
  const replay = input.result;
  const refuseReplay = (detail: string): DeliveryReviewTerminusAcceptanceResult => (
    DeliveryReviewTerminusAcceptanceResultSchema.parse({
      schemaVersion: 1,
      mode: "review-terminus-accept",
      state: "refused",
      nextAction: "rerun-status",
      reason: "record-conflict",
      detail,
      recommendedActionText: "Re-run design-unit review status and act only on its current exact offer.",
    })
  );
  let headBoundary: IntegrationBoundaryLocus;
  let workingBoundary: IntegrationBoundaryLocus;
  try {
    const headBytes = (await input.exec("git", ["show", `HEAD:${boundaryPath}`], {
      cwd: input.root,
      objectAccess: "local-only",
    })).stdout;
    headBoundary = parseIntegrationBoundaryLocus(JSON.parse(headBytes) as unknown);
    workingBoundary = parseIntegrationBoundaryLocus(
      JSON.parse(await readFile(resolve(input.root, boundaryPath), "utf8")) as unknown,
    );
  } catch {
    return refuseReplay("The exact boundary transition could not be reconstructed from HEAD and the worktree.");
  }
  if (headBoundary.workUnit !== input.workUnitId || workingBoundary.workUnit !== input.workUnitId) {
    return refuseReplay("The recovered boundary does not belong to the offered design unit.");
  }
  const existing = headBoundary.deliveryReviewTermini.find(({ vehicle }) => (
    sameDeliveryReviewMemberVehicle(vehicle, replay.record.vehicle)
  ));
  if (existing !== undefined && canonicalize(existing) !== canonicalize(replay.record)) {
    return refuseReplay("HEAD already carries a conflicting terminus for the offered member.");
  }
  const expectedBoundary = existing === undefined
    ? {
        ...headBoundary,
        deliveryReviewTermini: [...headBoundary.deliveryReviewTermini, replay.record],
      }
    : headBoundary;
  if (canonicalize(workingBoundary) !== canonicalize(expectedBoundary)) {
    return refuseReplay("The worktree boundary contains changes beyond the offered terminus transition.");
  }
  if (existing !== undefined) return replay;
  await input.exec("git", ["add", "--", boundaryPath], { cwd: input.root });
  return DeliveryReviewTerminusAcceptanceResultSchema.parse({
    ...replay,
    state: "recorded",
    nextAction: "commit-boundary",
    boundaryPath,
    recommendedActionText:
      "Commit and push the recovered Owner terminus boundary, then re-enter design-unit review status.",
  });
}

async function acceptDeliveryReviewTerminus(
  request: DeliveryReviewTerminusAcceptanceInput,
  root: string,
  interaction?: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<DeliveryReviewTerminusAcceptanceResult> {
  const exec = createGitExec(interaction?.subprocess);
  await requireReviewRepository(exec, root);
  const bound = resolveReviewInvocation({ ...invocation, cwd: root, exec });
  const reviewRecordStore = bound.store;
  const ownerDependencies = createPrePublicationCompositionDependencies({ ...bound, cwd: root });
  const readOwnerAuthority = async (workUnitId: string) => {
    const direct = await ownerDependencies.readOwnerTerminusAuthority(workUnitId);
    if (direct.status === "authorized") return direct;
    try {
      const completed = await readCompletedReviewTerminusOwner(root, workUnitId, exec, bound);
      if (completed === null) return direct;
      if (completed.owner === null) {
        return { status: "refused" as const, reason: "The completed Design Unit has no Owner." };
      }
      if (completed.owner !== completed.identity) {
        return {
          status: "refused" as const,
          reason: "The active identity does not match the completed Design Unit Owner.",
        };
      }
      return { status: "authorized" as const, ownerIdentity: completed.owner };
    } catch (error) {
      rethrowNativeRefusal(error);
      return direct;
    }
  };
  const result = await resolveDeliveryReviewTerminusAcceptance(request, {
    ...(reviewRecordStore.capabilities.stateOffBranch
      ? createNativeMemberTerminusBindings(() => ({ ...bound, cwd: root })) : {}),
    readBoundary: async (workUnitId) => {
      if (reviewRecordStore.capabilities.stateOffBranch) {
        const selected = await resolveNamedReviewWorkUnitInvocation({ ...bound, cwd: root }, workUnitId);
        if (selected.workItem !== undefined) bound.workItem = selected.workItem;
      }
      return readSubmissionBoundaryVersioned(root, workUnitId, { store: reviewRecordStore, owner: bound.workItem });
    },
    readOwnerAuthority,
    readCurrentOffer: async (workUnitId) => {
      const status = await resolveReviewStatusForWorkUnit({
        ...bound,
        cwd: root,
        exec,
        store: reviewRecordStore,
        workUnitId,
        remote: request.offer.remote,
      });
      return "terminusAction" in status ? status.terminusAction?.offer ?? null : null;
    },
    writeBoundary: async (boundary, expectedVersion, decision) => {
      try {
        if (reviewRecordStore.capabilities.stateOffBranch) {
          if (decision !== undefined) await persistNativeTerminusBoundary({ ...bound, cwd: root }, boundary, expectedVersion, decision);
          else await writeSubmissionBoundary(root, boundary, expectedVersion, { store: reviewRecordStore, owner: bound.workItem });
          return { status: "written" };
        }
        const path = await writeSubmissionBoundary(root, boundary, expectedVersion, { store: reviewRecordStore, owner: bound.workItem });
        return { status: "written", ...(path === null ? {} : { path }) };
      } catch (error) {
        if (error instanceof SubmissionBoundaryVersionConflictError) return { status: "version-conflict" };
        throw error;
      }
    },
  });
  if (reviewRecordStore.capabilities.stateOffBranch) return result;
  return stageDeliveryReviewTerminusBoundary({
    root,
    workUnitId: request.offer.workUnitId,
    exec,
    result,
  });
}

/** Accept one exact delivery-member Owner terminus and emit one typed JSON result. */
export async function handleReviewTerminusAccept(
  source: string,
  interaction?: InteractionContext,
  overrides: Partial<ReviewTerminusAcceptHandlerDependencies> = {},
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(createGitExec(interaction?.subprocess));
  const dependencies: ReviewTerminusAcceptHandlerDependencies = {
    ...defaultReviewHandlerBoundary(),
    accept: (request, root, context) => acceptDeliveryReviewTerminus(request, root, context, { ...invocation, commandReads }),
    ...overrides,
  };
  await executeReviewHandler({
    mode: "review-terminus-accept",
    source,
    commandReads,
    requestSchema: DeliveryReviewTerminusAcceptanceInputSchema,
    resultSchema: DeliveryReviewTerminusAcceptanceResultSchema,
    dependencies,
    execute: (request, root) => dependencies.accept(
      DeliveryReviewTerminusAcceptanceInputSchema.parse(request),
      root,
      interaction,
    ),
  });
}

type ChecksAwaitTimingSettings = Pick<
  ConfigSettings,
  "review.checks_await_timeout_seconds" | "review.checks_await_initial_poll_interval_seconds"
>;

export interface ReviewChecksAwaitHandlerDependencies {
  readTimingSettings(): Promise<ChecksAwaitTimingSettings>;
  awaitChecks(input: z.infer<typeof ChecksAwaitInputSchema>): Promise<ChecksAwaitResult>;
  retrieveFailureLogs(input: FailedCheckLogsInput): Promise<FailedCheckLogsResult>;
  /** put a wait that settled nothing in the log of the run it is part of, before its result is printed */
  logEnd(result: z.infer<typeof ChecksAwaitCommandResultSchema>): Promise<void>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/** Parse the exact target, composing its timing from any flags over the project's configured bound. */
async function parseChecksAwaitInput(
  options: ReviewChecksAwaitOptions,
  dependencies: Pick<ReviewChecksAwaitHandlerDependencies, "readTimingSettings">,
): Promise<{ success: true; data: z.infer<typeof ChecksAwaitInputSchema>; diagnostics: readonly AwaitTimingDiagnostic[] }
  | { success: false; detail: string }> {
  let timing: ResolvedAwaitTiming;
  try {
    timing = resolveAwaitTiming({
      wait: "required-check await",
      keys: {
        timeoutSeconds: "review.checks_await_timeout_seconds",
        initialPollIntervalSeconds: "review.checks_await_initial_poll_interval_seconds",
      },
      settings: await dependencies.readTimingSettings(),
      overrides: {
        timeoutMs: options.timeoutMs === undefined ? undefined : Number(options.timeoutMs),
        pollIntervalMs: options.pollIntervalMs === undefined ? undefined : Number(options.pollIntervalMs),
        labels: { timeout: "--timeout-ms", pollInterval: "--poll-interval-ms" },
      },
    });
  } catch (error) {
    if (error instanceof AwaitTimingError) return { success: false, detail: error.message };
    throw error;
  }
  const parsed = ChecksAwaitInputSchema.safeParse({
    repository: options.repository,
    pullRequest: Number(options.pullRequest),
    headSha: options.headSha,
    timeoutMs: timing.timeoutMs,
    pollIntervalMs: timing.pollIntervalMs,
    forMerge: options.forMerge,
  });
  return parsed.success
    ? { success: true, data: parsed.data, diagnostics: timing.diagnostics }
    : { success: false, detail: parsed.error.issues.map((issue) => issue.message).join("; ") };
}

async function resolveChecksAwaitCheckout(interaction?: InteractionContext) {
  const root = resolveArcRoot(process.cwd());
  const reads = root === null ? undefined : interaction?.reviewReads?.forCheckout(root);
  const exec = reads?.exec ?? createGitExec(interaction?.subprocess);
  if (root !== null) await requireReviewRepository(exec, root);
  return { root, reads, exec };
}

/** wait on the merge of one published head using the project's configured lock and method */
async function awaitPublishedMerge(input: z.infer<typeof ChecksAwaitInputSchema>, clock: BoundedWaitClock, interaction?: InteractionContext) {
  const { root } = await resolveChecksAwaitCheckout(interaction);
  const lock = root === null ? null
    : await resolveMergeLock({ schemaVersion: 1, treeRoot: root }, { readMergeLock: readMergeLockSetting });
  if (lock?.state === "blocked") throw new Error(lock.diagnostics.map(({ message }) => message).join(" "));
  return awaitHostMerge(input, {
    ports: createGhHostHoldPorts(hostedGhRunner, input.headSha), clock, mergeLock: lock?.state === "locked" ? "draft" : "none",
    method: root === null ? null : await readConfiguredMergeMethod(root),
  });
}

async function resolveChecksAwaitPort(input: z.infer<typeof ChecksAwaitInputSchema>, interaction?: InteractionContext) {
  const { root, reads, exec } = await resolveChecksAwaitCheckout(interaction);
  const legacy = createGhRequiredChecksPort(hostedGhRunner);
  const member = await new RepositoryDeliveryMemberLookup({ cwd: root ?? process.cwd(), exec, reads, readOnly: true })
    .resolveMemberByHead(input.headSha);
  if (member.status === "resolved" && member.member.headRef !== null) {
    const ref = await legacy.readHeadRef(input.repository, input.pullRequest, AbortSignal.timeout(30_000));
    if (ref === member.member.headRef) return legacy;
  }
  return createGhRequiredChecksPort(hostedGhRunner, input.headSha);
}

/** the head's checks beside a finished review, which its own text says nothing of */
const settledStatusFacts: ReadingFacts = ({ state, deliveryCursor, requiredChecks, requiredChecksDetail }) => {
  if (state !== "settled" || deliveryCursor !== undefined || requiredChecks === "green" || requiredChecks === "not-required") return [];
  return [`Checks on this head: ${String(requiredChecks)}.${typeof requiredChecksDetail === "string" ? ` ${requiredChecksDetail}` : ""}`];
};

/** the host's verdict, which a wait for a merge carries */
const hostVerdictFacts: ReadingFacts = ({ verdict }) => typeof verdict === "string" ? [`Host verdict: ${verdict}`] : [];

/** wait on one exact pull-request head's required checks, or on its merge */
export async function handleReviewChecksAwait(
  options: ReviewChecksAwaitOptions,
  overrides: Partial<ReviewChecksAwaitHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
): Promise<void> {
  const failedCheckLogsPort = createGhFailedCheckLogsPort(hostedGhRunner);
  const failedCheckLogStore = createLocalFailedCheckLogStore();
  const dependencies: ReviewChecksAwaitHandlerDependencies = {
    readTimingSettings: async () => (await readConfigSettings(resolveArcRoot(process.cwd()) ?? process.cwd())).settings,
    awaitChecks: async (input) => {
      const clock = { now: () => Date.now(), sleep: (milliseconds: number) => new Promise<void>((resolve) => { setTimeout(resolve, milliseconds); }) };
      return input.forMerge === true ? awaitPublishedMerge(input, clock, suppliedContext)
        : awaitRequiredChecks(input, { port: await resolveChecksAwaitPort(input, suppliedContext), clock });
    },
    retrieveFailureLogs: (input) => retrieveFailedCheckLogs(input, {
      port: failedCheckLogsPort,
      store: failedCheckLogStore,
      signal: AbortSignal.timeout(60_000),
    }),
    logEnd: result => logWaitEnd(result, { exec: createGitExec(suppliedContext?.subprocess), warn: text => { process.stderr.write(text); } }),
    write: (text) => { writeCommandResult(text, hostVerdictFacts); },
    setExitCode: (code) => { process.exitCode = code; },
    ...overrides,
  };
  const parsed = await parseChecksAwaitInput(options, dependencies);
  if (!parsed.success) {
    const { detail } = parsed;
    dependencies.write(`${JSON.stringify(ChecksAwaitCommandResultSchema.parse({
      schemaVersion: 1,
      mode: "review-checks-await",
      repository: null,
      pullRequest: null,
      headSha: null,
      state: "blocked",
      nextAction: "stop",
      reason: "invalid-input",
      detail,
      remedy: spineRemedy(
        "Required-check waiting needs one exact repository, pull request, and head.",
        "Review command usage",
        ["arc", "review", "checks", "await", "--help"],
      ),
    }))}\n`);
    dependencies.setExitCode(64);
    return;
  }
  try {
    const observation = await dependencies.awaitChecks(parsed.data);
    let result = observation;
    if (observation.state === "failed"
      || ((observation.state === "pending" || observation.state === "unavailable")
        && observation.diagnosticFailures.length > 0)) {
      result = composeChecksAwaitFailureLogs(
        observation,
        await dependencies.retrieveFailureLogs({
          repository: parsed.data.repository,
          pullRequest: parsed.data.pullRequest,
          headSha: parsed.data.headSha,
        }),
      );
    }
    const { diagnostics } = parsed;
    await dependencies.logEnd(result);
    dependencies.write(`${JSON.stringify(ChecksAwaitPrintedResultSchema.parse(continueChecksAwait(ChecksAwaitCommandResultSchema.parse(
      diagnostics.length === 0 ? result : { ...result, diagnostics }), options)))}\n`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const blocked = ChecksAwaitCommandResultSchema.parse({
      schemaVersion: 1,
      mode: "review-checks-await",
      repository: parsed.data.repository,
      pullRequest: parsed.data.pullRequest,
      headSha: parsed.data.headSha,
      state: "blocked",
      nextAction: "stop",
      reason: "checks-unavailable",
      detail,
      remedy: checksAwaitRemedy(parsed.data, options),
    });
    await dependencies.logEnd(blocked);
    dependencies.write(`${JSON.stringify(blocked)}\n`);
    dependencies.setExitCode(1);
  }
}

/** Input and interaction policies owned by the review command adapters. */
export const reviewCommandInputPolicyDeclarations = [
  {
    commandPath: "review merge-method resolve",
    aliases: [],
    sites: [declareCliOptionSite("base", {
      acquisition: "optional",
      schemaOwnership: "owned",
      schemaField: "base",
      cancellation: "not-applicable",
      automation: { noInput: "preserve-absent", flags: ["--base <branch>"], acceptedSyntax: ["--base <branch>"] },
      mutationBoundary: "merge-method policy resolution",
      subprocess: "none",
    }), declareCliOptionSite("stack-position", {
      acquisition: "safe-default",
      schemaOwnership: "owned",
      schemaField: "stackPosition",
      defaultSource: JSON.stringify("non-delivery"),
      cancellation: "not-applicable",
      automation: {
        noInput: "same",
        flags: ["--stack-position <position>"],
        acceptedSyntax: ["--stack-position <position>"],
      },
      mutationBoundary: "merge-method policy resolution",
      subprocess: "none",
    })],
  },
  {
    commandPath: "review", aliases: [], sites: [
      declareInteractionSite(
        { file: "handlers/review-handler.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence: 1 },
        {
          acquisition: "explicit-stdin", schemaOwnership: "none", cancellation: "not-applicable",
          automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] },
          mutationBoundary: "review request read", subprocess: "explicit-stdin",
        },
      ),
      declareInteractionSite(
        { file: "scripts/review-gate/hosted/gh-process.ts", kind: "subprocess", callee: "execa", occurrence: 1 },
        {
          acquisition: "subprocess", schemaOwnership: "none", cancellation: "not-applicable",
          automation: { noInput: "same", flags: [], acceptedSyntax: [] },
          mutationBoundary: "hosted review GitHub subprocess boundary", subprocess: "close-stdin",
        },
      ),
    ],
  },
  {
    commandPath: "review changeset resolve", aliases: [], sites: [declareInteractionSite(
      { file: "lib/change-facts.ts", kind: "subprocess", callee: "spawn", occurrence: 1 },
      {
        acquisition: "subprocess", schemaOwnership: "none", cancellation: "not-applicable",
        automation: { noInput: "same", flags: [], acceptedSyntax: [] },
        mutationBoundary: "review target diff read", subprocess: "close-stdin",
      },
    )],
  },
] satisfies readonly CommandInputDeclaration[];

type StandardReviewPolicyCommandRequest = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;

export interface ReviewResolveHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  resolve(request: StandardReviewPolicyCommandRequest, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/**
 * Whether a standard-lane request on an opened change request comes from the checkout of the open ordinary Errand
 * that hosted Errand review binds. A checkout it cannot establish proves no Errand; the request still resolves,
 * without the first pass's request. A native store's refusal establishes nothing either way and is raised.
 */
async function errandStandardVehicle(
  request: ReviewPolicyCommandRequest,
  input: ReviewInvocationOptions & { root: string; exec: GitExec },
): Promise<boolean> {
  if (request.lane !== "standard" || request.target.pullRequest === null) return false;
  return readIndexedHostedReviewErrand(input.root, input.exec, input).then(() => true, (error: unknown) => {
    rethrowNativeRefusal(error);
    return false;
  });
}

function defaultReviewResolveDependencies(exec: GitExec, invocation: ReviewInvocationOptions = {}): ReviewResolveHandlerDependencies {
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    write: (text) => { writeCommandResult(text, errandMergeActFacts); },
    resolve: async (request, root) => {
      await requireReviewRepository(exec, root);
      const context = invocationFor(root);
      if (request.errandAct !== undefined) {
        if (request.terminus !== undefined) throw handComposedReviewStopError();
        const input = { ...context, cwd: root };
        const bound = { ...input, ...resolveReviewInvocation(input, request) };
        return request.errandAct === "push" ? resolveErrandPushAct(bound, request)
          : resolveErrandMergeAct(bound, request, createErrandMergeActReads(bound));
      }
      const bound = await resolveReviewPolicyInvocation({ ...context, cwd: root }, request);
      await readReviewRun(bound);
      return resolveConfiguredReviewPolicy(request, root, bound.exec, bound)
        .then(result => withChangeRequestContinuation(result, request, bound))
        .then(result => withHostedRequest(result, request, () => readHostedLane(request, bound)));
    },
  };
}
function createResolveContributionConfirmation(input: ReviewInvocationOptions & {
  root: string;
  exec: GitExec;
  request: ReviewPolicyCommandRequest;
  baseRef: string;
  readObservedBaseTip: () => Promise<string>;
  dispositionStore: ApprovedDispositionRecordReader;
  readResponsePerformance: NonNullable<EvidenceBoundReviewPolicyDependencies["readResponsePerformance"]>;
}): NonNullable<EvidenceBoundReviewPolicyDependencies["confirmIncrementalApplicability"]> {
  const { root, exec, request, dispositionStore, readResponsePerformance } = input;
  return async (predecessor, current) => {
    if (current.admission.lineage.kind === "candidate") {
      await requireCandidateReviewVehicle({ ...input, cwd: root }, input.baseRef);
    }
    const active = await resolveReviewActiveWu({ cwd: root, exec, store: input.store, projectId: input.projectId });
    const candidate = current.admission.lineage.kind === "candidate"
      && active.status === "resolved" && active.name !== ""
      ? await readCandidateRecord(root, active.name, { exec, store: input.store, owner: input.workItem })
      : null;
    const observeTarget = async () => {
        const confirmation = await confirmLocalReviewTarget({
          exec,
          cwd: root,
          attemptedTarget: current.target,
        });
        if (confirmation.state !== "current") {
          throw new Error("review producer target no longer matches the current exact target");
        }
        return confirmation.target;
    };
    const confirmGrounds = async () => {
      if (request.target.pullRequest === null
        && current.admission.lineage.kind === "head-bound"
        && current.admission.lineage.vehicleKind === "errand") {
        return confirmErrandFixResponseApplicability({
          predecessor,
          currentTarget: current.target,
          currentLineage: current.admission.lineage,
          currentClaimId: await readLiveErrandClaimId({ ...input, exec, cwd: root }, current.admission.lineage.vehicleIdentity),
          currentResult: current,
          observeTarget,
          dispositionStore,
          readResponsePerformance,
        });
      }
      return confirmNonDeliveryIncrementalApplicability({
        stateOffBranch: input.store?.capabilities.stateOffBranch,
        predecessor,
        currentTarget: current.target,
        currentLineage: current.admission.lineage,
        repository: request.target.repository,
        pullRequest: request.target.pullRequest,
        candidate,
        exec: createRawGitExec(root),
        observeTarget,
      });
    };
    return confirmReviewCorrectionLeg({ predecessor, currentTarget: current.target,
      currentLineage: current.admission.lineage, currentResult: current, dispositionStore, readResponsePerformance,
      rangeProof: { cwd: root, exec }, candidateProof: { candidate, cwd: root, exec, baseRef: input.baseRef, observeTarget,
        readObservedBaseTip: input.readObservedBaseTip }, confirmGrounds });
  };
}

async function resolveConfiguredReviewPolicy(
  request: StandardReviewPolicyCommandRequest,
  root: string,
  exec: GitExec,
  bound: Awaited<ReturnType<typeof resolveReviewPolicyInvocation>>,
): Promise<unknown> {
  try {
    await requireCurrentReviewPublication(bound);
    if (request.terminus !== undefined && bound.store.capabilities.stateOffBranch) {
      const { settings } = await readConfigSettings(root);
      if (bound.workItem === undefined || !await hasDeliveryReviewPlan({ ...bound, owner: bound.workItem,
        baseRef: settings["branch.base"].trim() })) throw handComposedReviewStopError();
    }
    const closure = await readResolveClosure(bound, request);
    if (closure?.blockers.some(blocker => blocker.kind !== "code-reader-unavailable" && blocker.kind !== "code-fix-read-owed") === true) {
      return await openResolveClosure(closure, request, bound);
    }
    const routingRequest = requestAtStandingReview(request, closure);
    const facts: { passBudget?: ResolveBudget; reviewTerms?: ReturnType<typeof projectReviewTerms> } = {};
    const resolved = await resolveBoundReviewPolicy(routingRequest, root, exec, bound, undefined, closure, (passBudget, sources) => {
      facts.passBudget = passBudget;
      facts.reviewTerms = projectReviewTerms(sources, request.standardReview, bound.hasCriteriaRead);
    });
    const policy = { ...resolved, ...facts };
    if (closure === undefined) return policy;
    if (policy.state === "owner-accepted") return { ...policy, closure: { ...closure, blockers: [] } };
    if (policy.laterRead !== undefined) return { ...policy, closure, ...unreadableLaterRead(closure, request, policy.laterRead) };
    if (closure.blockers.every(blocker => blocker.kind === "code-fix-read-owed")
      && (policy.state === "ready" || policy.state === "approval-required")) return { ...policy, closure };
    return closure.blockers.length > 0 ? { ...await openResolveClosure(closure, request, bound), reviewTerms: facts.reviewTerms } : { ...policy, closure };
  } catch (error) {
    if (error instanceof FrontlineReviewWorkError) await completeFrontlineReviewVehicle(error, bound.store, bound.workItem);
    throw error;
  }
}

function requestAtStandingReview(request: StandardReviewPolicyCommandRequest, closure?: ReviewClosure): StandardReviewPolicyCommandRequest {
  if (closure?.acceptedStop?.kind === "ended") {
    // a verdict from before the stop contributes to the count, while the new comparison orders the next read
    return { ...request, attempts: request.attempts.filter(attempt => attempt.outcome !== "clean"
      && attempt.outcome !== "findings" && attempt.outcome !== "stale-target") };
  }
  return closure?.skippedCodeFixReads?.some(read => read.reason === "review-off") !== true || closure.owedOnPullRequest !== undefined ? request
    : { ...request, attempts: [], completedPasses: 0, invocation: undefined };
}

async function readResolveClosure(bound: Awaited<ReturnType<typeof resolveReviewPolicyInvocation>>,
  request: StandardReviewPolicyCommandRequest): Promise<ReviewClosure | undefined> {
  const { workItem: owner, store } = bound;
  if (!store.capabilities.stateOffBranch || owner === undefined) return undefined;
  const input = { ...bound, owner, repositoryId: await bound.projectId() };
  const stopComparison = request.standardReview.obligation === "exempt" ? undefined
    : await readAcceptedStopComparison({ ...input, headSha: request.target.headSha });
  return readReviewClosure({ ...input, stopComparison, ownerAccepted: stopComparison?.acceptedStop.kind === "holds",
    compareForSelection: request.standardReview.obligation !== "exempt", hasPullRequest: request.target.pullRequest !== null,
    localCodeReaderUnavailable: request.localCodeReaderUnavailable });
}

/** the lane's open closure, with the command that runs what it owes first where one takes it */
async function openResolveClosure(closure: ReviewClosure, request: StandardReviewPolicyCommandRequest,
  bound: Awaited<ReturnType<typeof resolveReviewPolicyInvocation>>) {
  const blocker = closure.blockers[0];
  const heldHosted = blocker?.kind === "additional-pass-owed" && blocker.laterRead?.kind === "hosted";
  return { schemaVersion: 1, mode: "review-resolve", diagnostics: [], closure,
    state: "closure-open", nextAction: "finish-review", payload: { lane: "standard", consumedPass: false },
    ...closureStepWithReturn(closure, request, await readHostedLane(request, bound, heldHosted)) };
}

/** what the lane's next read binds: its sources, vehicle, and whether a launch records that vehicle's reads */
async function readHostedLane(request: StandardReviewPolicyCommandRequest, bound: ReviewInvocationInput & ReviewInvocationContext,
  heldHosted = false) {
  const [{ settings }, errand] = await Promise.all([
    readConfigSettings(bound.cwd), errandStandardVehicle(request, { ...bound, root: bound.cwd }),
  ]);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const owner = bound.workItem;
  const launches = bound.store.capabilities.stateOffBranch && owner !== undefined
    && (errand ? settings["branch.protection"] === "full"
      : !await hasDeliveryReviewPlan({ ...bound, owner, baseRef: settings["branch.base"].trim() }));
  if (!launches || errand || owner.type !== "work-item") return { sources, errand, launches };
  const repositoryId = await bound.projectId();
  const [wholeTarget, reservation] = await Promise.all([
    recordedHostedScope(bound, repositoryId),
    heldHosted ? readHeldHostedReservation(request.target, bound, owner, repositoryId) : undefined,
  ]);
  return { sources, errand, launches, wholeTarget, reservation };
}

async function readHeldHostedReservation({ pullRequest, ...target }: StandardReviewPolicyCommandRequest["target"],
  bound: ReviewInvocationInput & ReviewInvocationContext, owner: NonNullable<ReviewInvocationContext["workItem"]>,
  repositoryId: string) {
  if (pullRequest === null) return undefined;
  const { boundary } = await readStoredSubmissionBoundaryVersioned(bound.cwd, owner.name, { store: bound.store, owner });
  if (boundary?.schemaVersion !== 3 || boundary.headSha !== target.headSha || boundary.reservation === null) return undefined;
  const { family } = createReviewCompositionContext(bound);
  const progress = await readLaneProgress(family.ports.inFlight, { lane: "standard", repositoryId, headSha: target.headSha,
    lineage: singletonPublicationLineage(boundary.ownerUid, target.headSha) });
  const attempts = progress.status === "recorded"
    ? hostedReservationAttemptsForTarget({ attempts: progress.attempts, target: { ...target, pullRequest } }) : [];
  return { sources: boundary.reservation.sources, attempts };
}

async function readResolveLaunchPosition(request: StandardReviewPolicyCommandRequest,
  family: ReturnType<typeof createReviewCompositionContext>["family"]) {
  const terminal = request.attempts.at(-1);
  const producerId = terminal !== undefined && "reviewOperationId" in terminal ? terminal.reviewOperationId : undefined;
  const launched = await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.(producerId);
  if (family.mode !== "stored") return { request, launched, next: launched?.next };
  if (producerId !== undefined && launched === undefined) {
    const old = await family.ports.responses.read(producerId, "producer-result");
    if (old.status === "found" && old.outcome.value.lane === "standard" && old.outcome.value.lineage.kind !== "delivery-member") {
      request = { ...request, attempts: [], completedPasses: 0 };
    }
  }
  const next = launched?.next ?? (request.attempts.length === 0
    ? allocateFreshReviewPass(await family.ports.inFlight.readReviewPassClaims()).logicalPass : undefined);
  return { request, launched, next };
}

async function confirmBoundPolicyTarget(attemptedTarget: ReviewResult["target"],
  input: { exec: GitExec; cwd: string }, target: ReviewPolicyCommandRequest["target"]): Promise<ReviewResult["target"]> {
  const confirmation = await confirmLocalReviewTarget({ exec: input.exec, cwd: input.cwd, attemptedTarget });
  if (confirmation.state === "current") return confirmation.target;
  // only a request already at the checkout's head is stale in its attempts alone
  if (confirmation.currentTarget.headSha === target.headSha
    && confirmation.attemptedTarget.headSha !== target.headSha) {
    throw new StaleLaneAttemptsError({
      attemptHeadSha: confirmation.attemptedTarget.headSha, targetHeadSha: target.headSha,
    });
  }
  if (confirmation.currentTarget.headSha !== target.headSha) {
    throw new StaleReviewTargetError(target, confirmation.currentTarget.headSha);
  }
  throw new Error("review producer target does not match the current exact target");
}

type ResolveBudget = { completePasses: number; ceiling: number };

async function resolveBoundReviewPolicy(
  submitted: StandardReviewPolicyCommandRequest,
  root: string,
  exec: GitExec,
  bound: ReviewInvocationInput & ReviewInvocationContext,
  singletonLineage?: SingletonPublicationLineage,
  closure?: ReviewClosure,
  capturePolicy?: (budget: ResolveBudget, configuredSources: readonly string[]) => void,
): Promise<z.infer<typeof ReviewResolveEnvelopeSchema>> {
  const { localCodeReaderUnavailable, ...inputRequest } = submitted;
  let request: StandardReviewPolicyCommandRequest = inputRequest;
  const { settings } = await readConfigSettings(root);
  const { sources: configuredSources, maxPasses } = await readLanePolicy(bound, { lane: request.lane, settings });
  if (bound.store.capabilities.stateOffBranch && bound.workItem === undefined) {
    capturePolicy?.({ completePasses: 0, ceiling: maxPasses }, configuredSources);
    return resolveNativeOwnerlessReviewPolicy(request, { sources: configuredSources, maxPasses });
  }
  const { publisher, family } = createReviewCompositionContext({ ...bound, cwd: root });
  const operationStore = family.ports.inFlight;
  const owedSources = request.target.pullRequest === null || family.mode !== "stored" || bound.workItem === undefined
    ? undefined : await readOwedReviewSources({ ...bound, owner: bound.workItem, repositoryId: await bound.projectId(),
      outcomes: family.ports.outcomes });
  const routedSources = owedSources ?? configuredSources;
  const readObservedBaseTip = () => readLocalReviewBaseTip({ exec, cwd: root, baseRef: settings["branch.base"] });
  const stoppedFailure = family.mode !== "stored" || bound.workItem === undefined ? undefined
    : await readAcceptedStopFailure({ ...bound, cwd: root, owner: bound.workItem, repositoryId: await bound.projectId(),
      baseRef: settings["branch.base"], readObservedBaseTip }, request);
  // a terminal failure retains the order of its own source without admitting a fresh selection
  const sources = stoppedFailure === undefined ? routedSources : [stoppedFailure.source.sourceId];
  if (stoppedFailure !== undefined) request = { ...request,
    ceilingOverride: undefined, additionalPassAuthorization: undefined, invocation: undefined,
    attempts: [{ sourceId: stoppedFailure.source.sourceId, outcome: "terminal-failure" }] };
  const { launched, next, request: positioned } = await readResolveLaunchPosition(request, family);
  request = positioned;
  const dispositionStore = family.ports.dispositions;
  const readResponsePerformance = (predecessor: ReviewResult) =>
    readLaneResponsePerformance(operationStore, predecessor);
  const resultReader = createRepositoryReviewResultReader(publisher, bound);
  const errandVehicle = await errandStandardVehicle(request, { ...bound, root, exec });
  const dependencies: EvidenceBoundReviewPolicyDependencies = {
    sources,
    ...launchedSelection({ target: request.target, closure, singletonLineage, stoppedFailure }),
    localCodeReaderUnavailable,
    maxPasses,
    ...(next === undefined ? {} : { passNumbers: { next, terminal: launched?.terminal } }),
    completedTerminalPasses: launched?.completedPasses,
    ...(operationStore.stateOffBranch === true ? { stateOffBranch: true } : {}),
    ...(errandVehicle ? { errandVehicle: true } : {}),
    ...(stoppedFailure === undefined ? {} : { nextPassContext: {
      completePasses: launched?.completePasses ?? 0, convergence: "none", responseDue: false, incremental: null,
    } }),
    resultReader,
    dispositionStore,
    readResponsePerformance,
    confirmIncrementalApplicability: createResolveContributionConfirmation({
      ...bound, root, exec, request, dispositionStore, readResponsePerformance, baseRef: settings["branch.base"], readObservedBaseTip,
    }),
    confirmTarget: attemptedTarget => confirmBoundPolicyTarget(attemptedTarget, { exec, cwd: root }, request.target),
  };
  if (sources.length === 0 || request.standardReview.obligation === "exempt" || stoppedFailure !== undefined) {
    capturePolicy?.({ completePasses: launched?.completePasses ?? 0, ceiling: maxPasses }, configuredSources);
    const composed = await composeNativePolicyGrants({ ...bound, cwd: root, request, singletonLineage,
      operationStore, resultReader, baseBranch: settings["branch.base"], incremental: false, readObservedBaseTip });
    return resolveEvidenceBoundReviewPolicy(composed, { ...dependencies, ...heldPolicyAuthority(composed, operationStore.stateOffBranch === true) });
  }
  const nextPassContext = await readResolveNextPassContext({
    ...bound, request, root, exec, operationStore, resultReader, dispositionStore, configuredSources: sources, singletonLineage,
    closure, launchedProgress: launched, localCodeReaderUnavailable, outcomes: family.mode === "stored" ? family.ports.outcomes : undefined,
    confirmApplicability: dependencies.confirmIncrementalApplicability, readObservedBaseTip,
    captureCompletePasses: completePasses => capturePolicy?.({ completePasses, ceiling: maxPasses }, configuredSources),
  });
  const resolveAt = async (chosenCoverage?: "complete") => {
    const composed = await composeNativePolicyGrants({ ...bound, cwd: root, request, singletonLineage, operationStore, resultReader,
      baseBranch: settings["branch.base"], incremental: chosenCoverage === undefined && nextPassContext.incremental !== null,
      readObservedBaseTip });
    return resolveEvidenceBoundReviewPolicyContinuation(composed, { terminalResponsePerformed: !nextPassContext.responseDue },
      { ...dependencies, ...heldPolicyAuthority(composed, operationStore.stateOffBranch === true), nextPassContext,
        ...(nextPassContext.laterRead === undefined ? {} : { configuredSources }), ...(chosenCoverage === undefined ? {} : { chosenCoverage }) });
  };
  const policy = await resolveAt();
  // a later hosted read can need the complete-pass grant before it can be ready
  return nextPassContext.incremental !== null && (policy.laterRead?.kind === "hosted"
    || (policy.state === "ready" && policy.nextAction === "hosted-request")) ? resolveAt("complete") : policy;
}

/**
 * the sources that owe a design unit's code pass at this head on the pull request, before one exists to run it on:
 * those its launch recorded, or those that can run the additional pass the Owner holds.
 *
 * the whole configuration still binds the recorded attempts, so only the selection narrows, and a stopped failure's
 * own source is never replaced.
 */
function launchedSelection({ target, closure, singletonLineage, stoppedFailure }: { target: StandardReviewPolicyCommandRequest["target"];
  closure?: ReviewClosure; singletonLineage?: SingletonPublicationLineage; stoppedFailure?: object }):
Pick<EvidenceBoundReviewPolicyDependencies, "selectionSources"> {
  if (singletonLineage === undefined || stoppedFailure !== undefined || target.pullRequest !== null) return {};
  const owed = closure?.owedOnPullRequest;
  return owed?.headSha !== target.headSha ? {} : { selectionSources: owed.sources };
}

function heldPolicyAuthority(request: Pick<StandardReviewPolicyCommandRequest, "additionalPassAuthorization">, native: boolean) {
  return !native || request.additionalPassAuthorization?.basis === undefined ? {} : { heldAdditionalPass: true as const };
}

export interface ReviewReadinessHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  check(request: ReviewReadinessRequest, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/**
 * Bind readiness to one repository's delivery state.
 *
 * The root is the composition root's own resolved root — never the request's
 * supplied lifecycle-product root, and never a module-internal read of the
 * process working directory. It is the resolved ARC root rather than the
 * Git repository root; the Git-common publisher resolves the common directory
 * from any path inside the repository, so binding from it is correct.
 *
 * @param root - Resolved root of the repository whose delivery state answers.
 * @param exec - Invocation-bound Git executor for delivery state and ancestry reads.
 * @returns A readiness evaluation whose member arm reads that repository.
 */
function readinessBoundTo(
  root: string,
  exec: GitExec,
  invocation: ReviewInvocationOptions = {},
): (request: ReviewReadinessRequest) => Promise<ReviewReadinessEnvelope> {
  const rootExec: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: root });
  const bound = resolveReviewInvocation({ ...invocation, cwd: root, exec: rootExec });
  const deliveryMemberLookup = new RepositoryDeliveryMemberLookup({
    exec: bound.exec, cwd: root, reads: bound.reads, store: invocation.store,
  });
  return (request) => evaluateReviewReadiness(request, {
    ...(request.vehicle.kind === "delivery-member" ? {} : bound),
    deliveryMemberLookup,
    readDeliveryAncestry: (ancestor, descendant) => readAncestry(bound.exec, ancestor, descendant),
  });
}

function defaultReviewReadinessDependencies(exec: GitExec, invocation: ReviewInvocationOptions): ReviewReadinessHandlerDependencies {
  return {
    ...defaultReviewHandlerBoundary(),
    check: async (request, root) => {
      await requireReviewRepository(exec, root);
      return readinessBoundTo(root, exec, invocation)(request);
    },
  };
}

/**
 * Evaluate exact-head vehicle readiness and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewReadiness(
  source: string,
  overrides: Partial<ReviewReadinessHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(createGitExec(context.subprocess));
  const dependencies = { ...defaultReviewReadinessDependencies(createGitExec(context.subprocess), { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-readiness",
    source,
    requestSchema: ReviewReadinessRequestSchema,
    resultSchema: ReviewReadinessEnvelopeSchema,
    dependencies,
    execute: (request, root) => dependencies.check(
      ReviewReadinessRequestSchema.parse(request),
      root,
    ),
  });
}

export interface ReviewLaneReadHandlerDependencies extends ReviewHandlerBoundary {
  read(request: ReviewLaneReadRequest, root: string): Promise<unknown>;
}

/** Emit one read-only lane result for the authenticated checkout subject. */
export async function handleReviewLaneRead(source: string,
  overrides: Partial<ReviewLaneReadHandlerDependencies> = {}, suppliedContext?: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({ noInput: false, machineReadable: true, yes: "absent" });
  const exec = createGitExec(context.subprocess);
  const commandReads = context.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies = { ...defaultReviewHandlerBoundary(),
    read: async (request: ReviewLaneReadRequest, root: string) => {
      await requireReviewRepository(exec, root);
      return readReviewLane(request, { ...resolveReviewInvocation({ ...invocation, commandReads, cwd: root, exec }), cwd: root });
    }, ...overrides };
  await executeReviewHandler({ commandReads, mode: "review-lane-read", source, requestSchema: ReviewLaneReadRequestSchema,
    resultSchema: ReviewLaneReadEnvelopeSchema, dependencies,
    execute: (request, root) => dependencies.read(ReviewLaneReadRequestSchema.parse(request), root) });
}


export interface MergeLockResolveHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  resolve(request: MergeLockResolveRequest, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

export interface MergeLockTransitionHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  transition(request: MergeLockTransitionRequest, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

/**
 * Construct the merge-lock port shared by resolve, hold, and release.
 *
 * @param root - Resolved root the port's readiness gate authenticates against.
 * @param exec - Invocation-bound Git executor used by readiness.
 * @param runner - Hosted process boundary; defaults to the `gh` runner.
 * @returns A merge-lock port bound to that repository.
 */
export function defaultMergeLockPort(
  root: string,
  exec: GitExec,
  runner: HostedProcessRunner = hostedGhRunner,
  invocation: ReviewInvocationOptions = {},
): MergeLockPort {
  return new GhMergeLockPort(runner, readinessBoundTo(root, exec, invocation), readMergeLockSetting);
}

/**
 * Answer how a pull request about to be opened should be opened, as one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @param suppliedContext - Adapter-resolved interaction and subprocess policy.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleMergeLockResolve(
  source: string,
  overrides: Partial<MergeLockResolveHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const exec = createGitExec(context.subprocess);
  const commandReads = context.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies: MergeLockResolveHandlerDependencies = {
    ...defaultReviewHandlerBoundary(),
    resolve: (request, root) => resolveMergeLock(request, defaultMergeLockPort(root, exec, hostedGhRunner, { commandReads })),
    ...overrides,
  };
  await executeReviewHandler({
    commandReads,
    mode: "merge-lock-resolve",
    source,
    requestSchema: MergeLockResolveRequestSchema,
    resultSchema: MergeLockResolveEnvelopeSchema,
    errorSchema: MergeLockCommandErrorEnvelopeSchema,
    dependencies,
    execute: (request, root) => dependencies.resolve(
      MergeLockResolveRequestSchema.parse(request),
      root,
    ),
  });
}

async function handleMergeLockTransition(
  mode: Extract<MergeLockCommandMode, "merge-lock-hold" | "merge-lock-release">,
  resultSchema: ZodType,
  verb: (request: MergeLockTransitionRequest, port: MergeLockPort) => Promise<unknown>,
  source: string,
  overrides: Partial<MergeLockTransitionHandlerDependencies>,
  context: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const exec = createGitExec(context.subprocess);
  const commandReads = context.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies: MergeLockTransitionHandlerDependencies = {
    ...defaultReviewHandlerBoundary(),
    transition: (request, root) => verb(request, defaultMergeLockPort(root, exec, hostedGhRunner, { ...invocation, commandReads })),
    ...overrides,
  };
  await executeReviewHandler({
    commandReads,
    mode,
    source,
    requestSchema: MergeLockTransitionRequestSchema,
    resultSchema,
    errorSchema: MergeLockCommandErrorEnvelopeSchema,
    dependencies,
    execute: (request, root) => dependencies.transition(
      MergeLockTransitionRequestSchema.parse(request),
      root,
    ),
  });
}

/**
 * Lock one live pull request and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @param suppliedContext - Adapter-resolved interaction and subprocess policy.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleMergeLockHold(
  source: string,
  overrides: Partial<MergeLockTransitionHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  await handleMergeLockTransition(
    "merge-lock-hold",
    MergeLockHoldEnvelopeSchema,
    holdMergeLock,
    source,
    overrides,
    context,
  );
}

/**
 * Unlock one live pull request and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @param suppliedContext - Adapter-resolved interaction and subprocess policy.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleMergeLockRelease(
  source: string,
  overrides: Partial<MergeLockTransitionHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  await handleMergeLockTransition(
    "merge-lock-release",
    MergeLockReleaseEnvelopeSchema,
    releaseMergeLock,
    source,
    overrides,
    context,
    invocation,
  );
}

/**
 * Resolve one review-policy transition and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewResolve(
  source: string,
  overrides: Partial<ReviewResolveHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const commandReads = context.reviewReads ?? new ReviewCommandReads(exec);
  const dependencies = { ...defaultReviewResolveDependencies(exec, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-resolve",
    source,
    requestSchema: StandardReviewPolicyCommandRequestSchema,
    resultSchema: ReviewResolvePrintedEnvelopeSchema,
    continueWith: continueAfterResolve,
    dependencies,
    execute: async (request, root) => {
      const parsed = StandardReviewPolicyCommandRequestSchema.parse(request);
      const resolved = await resolveReviewCommandResult(dependencies, parsed, root)
        .catch((error: unknown) => { throw reviewResolveError(error, request); });
      return breakOutOfResolve(commandReads, parsed, resolved);
    },
    remedyFor: reviewResolveRemedy,
  });
}

/** resolve one lane request into the result the resolve command prints, before its continuation */
function resolveReviewCommandResult(dependencies: Pick<ReviewResolveHandlerDependencies, "resolve">,
  parsed: StandardReviewPolicyCommandRequest, root: string): Promise<unknown> {
  return dependencies.resolve(parsed, root)
    .catch((error: unknown) => staleReviewTargetResult(error, parsed))
    .then(result => requireReviewSourceSelection(result, parsed))
    .then(projectReviewResolveCommandResult);
}

type HostedReviewHandlerMode =
  | "review-hosted-request"
  | "review-hosted-await"
  | "review-hosted-settle"
  | "review-hosted-dismiss";

type HostedReviewHandlerBoundary = Pick<
  ReviewHandlerBoundary,
  "readText" | "write" | "setExitCode"
>;

async function executeHostedReviewHandler(input: {
  mode: HostedReviewHandlerMode;
  source: string;
  requestSchema: ZodType;
  resultSchema: ZodType;
  dependencies: HostedReviewHandlerBoundary;
  execute(request: unknown): Promise<unknown>;
  commandReads?: ReviewCommandReads;
  /** Corrective continuation for an execution refusal. */
  remedyFor?(error: unknown): SpineRemedy | undefined;
  /** name the command an ordinary result's next action runs, given the request it answered */
  continueWith?(request: unknown, result: unknown): unknown;
  /** leave the run's generation in the request, for the command that checks its act by it */
  checksGeneration?: true;
}): Promise<void> {
  const operand = ReviewCommandInputSchema.safeParse({ input: input.source });
  if (!operand.success) {
    emitHostedReviewError(input.mode, operand.error, "request", input.dependencies);
    return;
  }

  let submittedRequest: unknown;
  let request: unknown;
  try {
    submittedRequest = JSON.parse(await input.dependencies.readText(operand.data.input));
    request = input.requestSchema.parse(submittedRequest);
  } catch (error) {
    emitHostedReviewError(input.mode, error, "request", input.dependencies, input.remedyFor?.(error), submittedRequest);
    return;
  }

  const given = withoutGeneration(request);
  let rawResult: unknown;
  try {
    const execute = () => input.execute(input.checksGeneration === true ? request : given);
    rawResult = await (input.commandReads?.run(execute) ?? execute());
  } catch (error) {
    if (error instanceof FrontlineReviewWorkError) await error.completeVehicle();
    const resubmitted = withoutGeneration(submittedRequest);
    emitHostedReviewError(input.mode, error, "execution", input.dependencies,
      reviewFailureRequestRemedy(input.mode, error, resubmitted) ?? input.remedyFor?.(error), resubmitted,
      (await readCommandRun(input.commandReads))?.generation);
    return;
  }

  try {
    const { generation } = await readCommandRun(input.commandReads) ?? {};
    const result = input.resultSchema.parse(withGeneration(input.continueWith?.(given, rawResult) ?? rawResult, generation));
    input.dependencies.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    emitHostedReviewError(input.mode, error, "output", input.dependencies);
  }
}

function emitHostedReviewError(
  mode: HostedReviewHandlerMode,
  error: unknown,
  phase: ReviewHandlerErrorPhase,
  dependencies: Pick<HostedReviewHandlerBoundary, "write" | "setExitCode">,
  remedy?: SpineRemedy,
  submittedRequest?: unknown,
  generation?: string,
): void {
  const remedyFor = remedy === undefined ? undefined : () => remedy;
  const requestError = reviewContinuationRequestError(mode, error, phase === "request");
  const envelope = error instanceof HostedRequestObservationError || error instanceof HostedPendingLocalReviewError
    ? projectHostedRequestRefusal(error, submittedRequest)
    : reviewCommandError(mode, requestError, phase, ReviewCommandErrorEnvelopeSchema, remedyFor, submittedRequest);
  dependencies.write(`${JSON.stringify(stampSteps(envelope, generation))}\n`);
  dependencies.setExitCode(1);
}

function defaultHostedHandlerBoundary(): HostedReviewHandlerBoundary {
  const boundary = defaultReviewHandlerBoundary();
  return {
    readText: (source) => boundary.readText(source),
    write: (text) => {
      boundary.write(text);
    },
    setExitCode: (code) => {
      boundary.setExitCode(code);
    },
  };
}

function createHostedAdapters(runner: HostedProcessRunner = hostedGhRunner): {
  adapters: readonly HostedReviewAdapter[];
  observers: readonly HostedReviewObserver[];
  port: GhHostedReviewPort;
} {
  const port = new GhHostedReviewPort(runner);
  const adapters = [
    new CodeRabbitHostedAdapter(port),
    new CodexHostedAdapter(port),
  ];
  return { adapters, observers: adapters, port };
}

type HostedProgressVehicle = HostedRequestVehicle | HostedErrandProgressBinding;

type HostedCheckout = { exec: GitExec; cwd: string; baseRef: string; repositoryId: string };

async function requireHostedChangeRequest(checkout: HostedCheckout, target: HostedTarget, branch: string,
  member: DeliveryMemberBinding | null, observeBase: boolean) {
  const { exec, cwd, baseRef } = checkout;
  const acceptableBaseRefs = member?.baseRef == null ? [] : [member.baseRef];
  const changeRequest = await resolveChangeRequest(
    { headRef: branch, headSha: target.headSha, baseRef, acceptableBaseRefs, requireRemote: true },
    createGhChangeRequestResolutionPort(exec, cwd),
  );
  if (changeRequest.state === "open"
    && changeRequest.targetRef.repository.toLowerCase() === target.repository.toLowerCase()
    && changeRequest.candidate.number === target.pullRequest) return changeRequest;
  const detail = changeRequest.state === "blocked" ? changeRequest.detail
    : "Hosted review target does not identify the current open change request.";
  if (observeBase) throw hostedChangeRequestObservationError(baseRef, detail,
    changeRequest.state === "blocked" && changeRequest.reason === "base-mismatch");
  throw new Error("Hosted review target does not identify the current open change request.");
}

async function currentHostedBranch({ exec, cwd }: HostedCheckout, member: DeliveryMemberBinding | null) {
  const current = (await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd })).stdout.trim();
  if (current === "" || current === "HEAD") throw new Error("Hosted review requires an attached originating branch.");
  return resolveReviewHeadRef(current, member);
}

async function readHostedCheckout(checkout: HostedCheckout, target: HostedTarget, member: DeliveryMemberBinding | null,
  observeBase: boolean, admitCapacity: boolean) {
  const deriveLegacyTarget = () => deriveHostedCheckoutTarget(checkout);
  const deriveMemberTarget = () => member === null ? deriveLegacyTarget() : composeDeliveryMemberTarget({ ...checkout, member });
  if (!observeBase) {
    const reviewTarget = await deriveMemberTarget();
    assertHostedCheckoutHead(reviewTarget, target);
    const branch = await currentHostedBranch(checkout, member);
    const changeRequest = await requireHostedChangeRequest(checkout, target, branch, member, false);
    return { reviewTarget, deriveCheckoutTarget: deriveLegacyTarget, branch, changeRequest, admissionObservation: undefined };
  }
  const { baseRef, cwd, exec } = checkout;
  const branch = await currentHostedBranch(checkout, member);
  const changeRequest = await requireHostedChangeRequest(checkout, target, branch, member, true);
  const readBaseTip = hostedAdmissionBaseReader(checkout, admitCapacity);
  const snapshot = await observeHostedRequestBase({ exec, cwd, headSha: target.headSha,
    pullRequestBase: changeRequest.candidate.baseRefName, readBaseTip });
  const admissionObservation = await requireHostedRequestObservation(checkout,
    { headSha: target.headSha, admittedBase: baseRef, earlierStartingPoint: null }, snapshot);
  const deriveCheckoutTarget = () => deriveLocalReviewTarget({ ...checkout, readObservedBaseTip: readBaseTip });
  const reviewTarget = await deriveLocalReviewTarget({ ...checkout, observedBaseTipSha: admissionObservation.observation.baseTipSha });
  assertHostedCheckoutHead(reviewTarget, target);
  return { reviewTarget, deriveCheckoutTarget, branch, changeRequest, admissionObservation };
}

function assertHostedCheckoutHead(reviewTarget: { headSha: string }, target: HostedTarget): void {
  if (reviewTarget.headSha !== target.headSha) {
    throw new Error("Hosted review target does not match the current local review target.");
  }
}

async function resolveHostedProgressContext(input: ReviewInvocationOptions & {
  root: string;
  exec: GitExec;
  publisher: RepositoryGitCommonStatePublisher;
  target: HostedTarget;
  provider: HostedProviderId;
  vehicle?: HostedProgressVehicle;
  settings?: Awaited<ReturnType<typeof readConfigSettings>>["settings"];
  admitCapacity: boolean;
  replayRequirement?: Parameters<typeof readSingletonHostedTerms>[0]["replayRequirement"];
  invocation?: HostedRequestEnvelope["invocation"];
}) {
  const bound = resolveReviewInvocation({ ...input, cwd: input.root });
  const settings = input.settings ?? (await readConfigSettings(input.root)).settings;
  const baseRef = settings["branch.base"];
  const repositoryId = await resolveRepositoryIdentity(input.publisher, undefined, bound);
  const memberLookup = new RepositoryDeliveryMemberLookup({ exec: input.exec, cwd: input.root });
  const memberResolution = input.vehicle?.kind === "delivery-member"
    ? await memberLookup.resolveMemberByVehicle(input.vehicle)
    : await memberLookup.resolveMemberByHead(input.target.headSha);
  if (input.vehicle?.kind === "delivery-member") {
    if (memberResolution.status === "unavailable") {
      throw new Error("Hosted delivery-member binding is unavailable.");
    }
    if (memberResolution.status === "unbound"
      || memberResolution.member.planId !== input.vehicle.planId
      || memberResolution.member.deliverableId !== input.vehicle.deliverableId
      || memberResolution.member.head !== input.vehicle.head) {
      throw new Error("Hosted delivery-member binding does not match the requested member.");
    }
  }
  const member = memberResolution.status === "resolved"
    && (input.vehicle?.kind === "delivery-member" || !memberResolution.member.isFinalMember)
    ? memberResolution.member
    : null;
  const checkout = { exec: input.exec, cwd: input.root, baseRef, repositoryId };
  if (memberResolution.status === "unavailable") {
    throw hostedChangeRequestObservationError(baseRef, "Hosted delivery membership could not be established.", false);
  }
  const observed = memberResolution.status === "unbound";
  const { reviewTarget, deriveCheckoutTarget, branch, changeRequest, admissionObservation } =
    await readHostedCheckout(checkout, input.target, member, observed, input.admitCapacity);
  const { family } = createReviewCompositionContext({ ...bound, cwd: input.root, exec: input.exec });
  const store = family.ports.inFlight;
  if (input.vehicle?.kind === "errand") {
    const current = await resolveCurrentHostedReviewErrand(input.root, branch, baseRef, input.exec, bound);
    const lineage = LaneSubjectLineageSchema.parse({
      kind: "head-bound",
      vehicleKind: "errand",
      vehicleIdentity: current.claimId,
      headSha: reviewTarget.headSha,
    });
    const progress = await readLaneProgress(store, {
      lane: "standard",
      repositoryId,
      headSha: reviewTarget.headSha,
      lineage,
    });
    const attempts = progress.status === "recorded"
      ? hostedReservationAttemptsForTarget({
          attempts: progress.attempts,
          target: input.target,
        })
      : [];
    const configuredSources = input.admitCapacity
      ? resolveConfiguredLanePolicy({ lane: "standard", settings }).sources
      : null;
    const errandBinding = "key" in input.vehicle
      ? HostedErrandProgressBindingSchema.parse(input.vehicle)
      : HostedErrandProgressBindingSchema.parse({
          kind: "errand",
          ...current,
          sources: configuredSources === null
            ? [input.provider]
            : configuredSourceSuffix(configuredSources, input.provider),
          standardReview: input.vehicle.standardReview,
        });
    if (errandBinding.key !== current.key
      || errandBinding.claimId !== current.claimId
      || errandBinding.branch !== current.branch) {
      throw new Error("Hosted review progress does not match the current Errand.");
    }
    if (input.admitCapacity) {
      if (configuredSources === null) throw new Error("Hosted Errand source policy is unavailable.");
      assertHostedErrandBindingAuthority({
        binding: errandBinding,
        configuredSources,
        rubricIdentity: STANDARD_REVIEW_RUBRIC_IDENTITY,
      });
      assertHostedErrandAdmission({
        binding: errandBinding,
        current,
        provider: input.provider,
        attempts,
      });
    }
    const requirement = createReviewRequirement({
      target: reviewTarget,
      projection: errandBinding.standardReview,
      acceptableSources: [{ sourceKind: "hosted", qualifier: input.provider }],
      initialAdmission: "automatic",
    });
    if (requirement === null) throw new Error("Hosted Errand progress does not carry an obligation.");
    return {
      store,
      progress,
      repositoryId,
      lineage,
      reviewTarget,
      requirement,
      errandBinding,
      reservation: null,
      candidateRecord: null,
      decisionSubjectDigest: reviewTarget.targetId,
      settings,
      statusTarget: changeRequest.targetRef,
      admissionObservation,
    };
  }

  const active = member === null ? await resolveReviewActiveWu({ cwd: input.root, exec: input.exec, store: bound.store, projectId: bound.projectId }) : null;
  const workUnitId = member?.workUnitId
    ?? (active?.status === "resolved" && active.name !== "" ? active.name : null);
  if (workUnitId === null) {
    throw hostedVehicleUnresolved();
  }
  const reviewRecordStore = bound.store;
  const boundary = (await readStoredSubmissionBoundaryVersioned(input.root, workUnitId,
    { store: reviewRecordStore, owner: bound.workItem })).boundary;
  await refuseOlderSingletonBoundary({ ...bound, cwd: input.root, exec: input.exec }, workUnitId, baseRef, boundary);
  if (boundary === null) {
    throw new Error("Hosted review progress requires the carried standard-review reservation.");
  }
  const managed = boundary.schemaVersion === 3 ? null : await readHostedCandidateAuthority(input, bound, workUnitId);
  const candidateRecord = managed?.record ?? null;
  const lineage = boundary.schemaVersion === 3
    ? singletonPublicationLineage(boundary.ownerUid, reviewTarget.headSha)
    : LaneSubjectLineageSchema.parse(input.vehicle?.kind === "delivery-member" ? {
      kind: "delivery-member", planId: input.vehicle.planId,
      workUnitId: input.vehicle.workUnitId, deliverableId: input.vehicle.deliverableId,
    } : { kind: "candidate", candidateId: managed?.candidate.candidateId });
  const terms = boundary.schemaVersion === 3 ? await readSingletonHostedTerms({ ...input, ...bound, cwd: input.root,
    boundary, repositoryId, lineage, baseTipSha: admissionObservation?.observation.baseTipSha }) : undefined;
  const reservation = terms?.reservation ?? boundary.reservation;
  if (reservation === null) throw new Error("Hosted review progress requires a carried reservation or an owed later read.");
  const progress = await readLaneProgress(store, {
    lane: "standard",
    repositoryId,
    headSha: reviewTarget.headSha,
    lineage,
  });
  const attempts = progress.status === "recorded"
    ? hostedReservationAttemptsForTarget({
        attempts: progress.attempts,
        target: input.target,
        ...(input.vehicle?.kind === "delivery-member" ? { vehicle: input.vehicle } : {}),
      })
    : [];
  const applicabilityQuery = {
    schemaVersion: 1 as const,
    repositoryId,
    repository: input.target.repository,
    pullRequest: input.target.pullRequest,
    currentHead: input.target.headSha,
    lane: "standard" as const,
    sourceId: input.provider,
    lineage,
    ...(input.vehicle?.kind === "delivery-member" ? { currentVehicle: input.vehicle } : {}),
  };
  const bindingAuthority = {
    reservation,
    repository: input.target.repository,
    headSha: input.target.headSha,
    targetKind: reviewTarget.kind,
    ...(input.vehicle?.kind === "delivery-member" ? { vehicle: input.vehicle } : {}),
    ...hostedReservationPublicationAuthority(boundary, managed),
  };
  if (input.admitCapacity && input.vehicle?.kind !== "delivery-member" && terms?.laterRead !== true) {
    const compared = family.mode === "stored" && bound.workItem !== undefined && reservation.target.kind === "pinned-head"
      ? await compareSingletonReviewProducer({ cwd: input.root, exec: input.exec, store: bound.store,
        owner: bound.workItem, repositoryId, currentHeadSha: reviewTarget.headSha, outcomes: family.ports.outcomes,
        readBaseTip: () => admissionObservation === undefined ? readLocalReviewBaseTip(checkout)
          : Promise.resolve(admissionObservation.observation.baseTipSha) })
      : undefined;
    if (compared?.kind === "unavailable") throw new Error(compared.detail);
    const earlierInput = {
      stateOffBranch: bound.store.capabilities.stateOffBranch,
      sourceOwner: bound.store.capabilities.stateOffBranch && bound.workItem !== undefined
        ? { repositoryId, workItem: bound.workItem } : undefined,
      query: applicabilityQuery,
      currentBase: reviewTarget.diffBaseSha,
      snapshot: await store.readOperationSnapshot(),
      comparedProducerId: compared?.producerId,
      exec: createRawGitExec(input.root),
      observeEndpoints: () => {
        const observe = async () => {
          const resolved = await memberLookup.resolveMemberByHead(reviewTarget.headSha);
          const currentMember = resolved.status === "resolved" && !resolved.member.isFinalMember ? resolved.member : null;
          const currentTarget = currentMember === null ? await deriveCheckoutTarget() : await composeDeliveryMemberTarget({
            exec: input.exec, cwd: input.root, baseRef, repositoryId, member: currentMember,
          });
          return { head: currentTarget.headSha, base: currentTarget.diffBaseSha };
        };
        return bound.reads?.withLiveReads(observe) ?? observe();
      },
    };
    const earlier = candidateRecord === null
      ? projectComparedEarlierReview({ ...earlierInput, comparedProducerId: compared?.producerId ?? null })
      : await projectEarlierReviewApplicability({ ...earlierInput, candidate: candidateRecord });
    if (earlier.status === "unavailable"
      || (earlier.status === "not-found"
        && candidateRecord !== null && candidateExpectsEarlierReviewAttempt(candidateRecord, applicabilityQuery))) {
      throw new Error("Hosted review contribution applicability is unavailable.");
    }
    const applicabilityAction = earlier.status !== "complete"
      ? undefined
      : earlier.attempts.some(({ applicability }) => applicability === "stop")
        ? "stop" as const
        : earlier.attempts.some(({ applicability }) => applicability === "request-review")
          ? "request-review" as const
          : earlier.attempts.some(({ outcome, applicability }) => (
              applicability === "retain-prior-attempt"
              && earlierAttemptRetainsReservationPosition(outcome)
            ))
            ? "retain-prior-attempt" as const
            : undefined;
    assertHostedReservationAdmission({
      ...bindingAuthority,
      provider: input.provider,
      attempts,
      ...(applicabilityAction === undefined ? {} : { applicabilityAction }),
      ...(input.invocation === undefined ? {} : { invocation: input.invocation }),
    });
  } else {
    assertHostedReservationBindingAuthority(bindingAuthority);
  }
  const requirement = createReviewRequirement({
    target: reviewTarget,
    projection: reservation.obligation,
    acceptableSources: [{ sourceKind: "hosted", qualifier: input.provider }],
    initialAdmission: "automatic",
  });
  if (requirement === null) throw new Error("Hosted review reservation does not carry an obligation.");
  return {
    store,
    progress,
    repositoryId,
    lineage,
    reviewTarget,
    requirement,
    errandBinding: null,
    reservation,
    candidateRecord,
    decisionSubjectDigest: input.vehicle?.kind === "delivery-member" ? reviewTarget.targetId : managed?.candidate.subjectDigest ?? reviewTarget.targetId,
    settings,
    statusTarget: changeRequest.targetRef,
    admissionObservation,
  };
}

function hostedReservationPublicationAuthority(boundary: NonNullable<Awaited<ReturnType<typeof readStoredSubmissionBoundaryVersioned>>["boundary"]>,
  managed: Awaited<ReturnType<typeof readHostedCandidateAuthority>> | null) {
  if (boundary.schemaVersion === 3) return { publicationHead: boundary.headSha };
  if (managed === null) throw new Error("Hosted review requires current publication authority.");
  const { candidate } = managed;
  return { boundary: { candidateId: boundary.candidateId, candidateSubjectDigest: boundary.candidateSubjectDigest },
    candidate: { candidateId: candidate.candidateId, subjectDigest: candidate.subjectDigest, headSha: candidate.headSha } };
}

async function readHostedCandidateAuthority(input: { root: string; exec: GitExec }, bound: ReviewInvocationContext, workUnit: string) {
  const access = { store: bound.store, owner: bound.workItem };
  const candidate = await createPrePublicationCompositionDependencies({ ...bound, cwd: input.root, exec: input.exec }).readCandidate(workUnit);
  if (candidate.status !== "current") throw new Error("Hosted review reservation requires a current Candidate.");
  const record = await readCandidateRecord(input.root, workUnit, access);
  if (record === null) throw new Error("Hosted review reservation requires the canonical Candidate record.");
  return { candidate, record };
}

export interface ReviewChunkingResolveHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  deriveRequest(
    request: ReviewChunkingResolveRequest,
    root: string,
  ): Promise<ReviewChunkingResolveCommandRequest>;
  resolve(request: ReviewChunkingResolveCommandRequest, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultReviewChunkingResolveDependencies(context: InteractionContext, invocation: ReviewInvocationOptions = {}): ReviewChunkingResolveHandlerDependencies {
  const exec = createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    deriveRequest: async (request, root) => {
      const bound = invocationFor(root);
      const { exec } = bound;
      await requireReviewRepository(exec, root);
      const publisher = bound.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
      const repositoryId = await resolveRepositoryIdentity(publisher, undefined, bound);
      const input = { ...bound, cwd: root, repositoryId };
      const { target, launchBasis, observation } = request.forLaunch === true
        ? await deriveReviewLaunchSizingSubject(input, request.target)
        : { target: await deriveReviewChunkingSubject({ ...input, raw: createRawGitExec(root), request }),
          launchBasis: undefined, observation: undefined };
      const reviewDifference = request.localSubject === undefined
        ? await readCommittedReviewDifference(input, target, observation) : undefined;
      const selection = request.scopeSelection;
      const scopeSelection = selection === undefined ? undefined : {
        ...selection,
        target: selection.target === undefined ? target
          : await deriveLocalReviewTargetFromCoordinates({ ...input, coordinates: selection.target }),
      };
      return ReviewChunkingResolveCommandRequestSchema.parse({
        schemaVersion: request.schemaVersion, target, launchBasis, reviewDifference, scopeSelection,
      });
    },
    resolve: async (request, root) => {
      const { reads, exec } = invocationFor(root);
      const publisher = reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
      const planStore = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
      const stateStore = new RepositoryDeliveryStateStore(publisher);
      const active = await resolveReviewActiveWu({ cwd: root, ...invocationFor(root) });
      const workUnitId = active.status === "resolved" && active.name !== ""
        ? active.name
        : active.status === "none"
          ? null
          : undefined;
      const bindingLookup = new DeliveryBindingLookup({
        enumeratePlans: () => planStore.enumerateCurrent(),
        readState: (planId) => stateStore.read(planId),
        resolveMember: (input) => stateStore.resolveMember(input),
      });
      return resolveReviewChunkingCommand(request, {
        readSettings: () => readConfigSettings(root),
        readDeliveryBinding: () => workUnitId === undefined
          ? Promise.resolve({ status: "unavailable", reason: "owning-work-unit-unresolved" })
          : bindingLookup.resolve({ target: request.target, workUnitId }),
        exec: createRawGitExec(root),
      });
    },
  };
}

/**
 * Resolve one exact target's review-chunking recommendation as JSON.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewChunkingResolve(
  source: string,
  overrides: Partial<ReviewChunkingResolveHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(createGitExec(context.subprocess));
  const dependencies = { ...defaultReviewChunkingResolveDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-chunking-resolve",
    source,
    requestSchema: ReviewChunkingResolveRequestSchema,
    resultSchema: ReviewChunkingResolveEnvelopeSchema,
    dependencies,
    execute: async (request, root) => dependencies.resolve(
      await dependencies.deriveRequest(ReviewChunkingResolveRequestSchema.parse(request), root),
      root,
    ),
  });
}

export { handleReviewRequestSchema, type ReviewPublicRequestSchemaId } from "./review-request-schema.js";

/** Operational authority and optional external Git boundaries for review handlers. */
interface ReviewHandlerInvocationOptions extends ReviewInvocationOptions { exec?: GitExec; rawGit?: RawGitExec }

/** Originating checkout and GitHub process boundaries for hosted handlers. */
interface HostedReviewHandlerInvocationOptions extends ReviewHandlerInvocationOptions {
  cwd?: string;
  hostedRunner?: HostedProcessRunner;
}

export interface ReviewLocalPrepareHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  prepare(request: unknown, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultLocalPrepareDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}): ReviewLocalPrepareHandlerDependencies {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    prepare: async (request, root) => {
      await requireReviewRepository(exec, root);
      const input = await resolveLocalReviewInvocation({ ...invocationFor(root), cwd: root, rawGit: invocation.rawGit });
      return retainReviewOperationReference(input, await withLocalFixRoundMerges({ ...input, cwd: root },
        await prepareLocalReview(request, { ...createLocalPrepareDependencies(input), act: createReviewAct(input) })
          .catch(completingFrontlineReviewVehicle(() => input))));
    },
  };
}

/**
 * Prepare one immutable local review and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewLocalPrepare(
  source: string,
  overrides: Partial<ReviewLocalPrepareHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultLocalPrepareDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-local-prepare",
    source,
    requestSchema: LocalPrepareRequestSchema,
    resultSchema: LocalPrepareCommandEnvelopeSchema,
    continueWith: continueAfterPrepare,
    dependencies,
    checksGeneration: true,
    execute: async (request, root) => breakOutOfPrepare(commandReads, await dependencies.prepare(request, root)
      .catch((error: unknown) => breakOutOfRefusal(commandReads, error))),
    remedyFor: localPrepareAdmissionRemedy,
  });
}

export interface ReviewLocalAttestHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  attest(request: unknown, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultLocalAttestDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}): ReviewLocalAttestHandlerDependencies {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    attest: async (request, root) => {
      await requireReviewRepository(exec, root);
      const input = await resolveLocalReviewAttestInvocation({ ...invocationFor(root), cwd: root }, request);
      await readReviewRun(input);
      return retainReviewOperationReference(input, await attestLocalReviewCommand(request, createLocalAttestDependencies(input))
        .catch(completingFrontlineReviewVehicle(() => input)));
    },
  };
}

/**
 * Attest one normalized local review result and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewLocalAttest(
  source: string,
  overrides: Partial<ReviewLocalAttestHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultLocalAttestDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-local-attest",
    source,
    requestSchema: LocalAttestRequestSchema,
    resultSchema: LocalAttestCommandEnvelopeSchema,
    continueWith: continueAfterAttest,
    dependencies,
    execute: dependencies.attest,
  });
}

export interface ReviewLocalCancelHandlerDependencies extends ReviewHandlerBoundary {
  cancel: (request: unknown, root: string) => Promise<unknown>;
}

function defaultLocalCancelDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}): ReviewLocalCancelHandlerDependencies {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    cancel: async (request, root) => {
      await requireReviewRepository(exec, root);
      const input = await resolveLocalReviewCancelInvocation({ ...invocationFor(root), cwd: root }, request);
      await readReviewRun(input);
      const result = await retainReviewOperationReference(input, await cancelLocalReviewCommand(request, createLocalAttestDependencies(input)));
      const retry = result.nextAction === "rerun-review" ? await readCancelledHeldRetry(input, result.payload.operationId) : undefined;
      return withCancelledHoldContinuation(result, retry);
    },
  };
}

/** Cancel a pending local dispatch and emit its public continuation as JSON. */
export async function handleReviewLocalCancel(
  source: string,
  overrides: Partial<ReviewLocalCancelHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false, machineReadable: true, yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultLocalCancelDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-local-cancel", source,
    requestSchema: LocalCancelRequestSchema, resultSchema: LocalCancelCommandEnvelopeSchema, continueWith: continueAfterCancel,
    dependencies, execute: dependencies.cancel,
  });
}

export interface ReviewLocalResumeHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  resume(request: unknown, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultLocalResumeDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}): ReviewLocalResumeHandlerDependencies {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    resume: async (request, root) => {
      await requireReviewRepository(exec, root);
      const input = await resolveLocalReviewResumeInvocation({ ...invocationFor(root), cwd: root }, request);
      await readReviewRun(input);
      return joinPendingCriteria(await retainReviewOperationReference(input,
        await resumeLocalReviewCommand(request, createLocalResumeDependencies(input))), operationId => readCriteriaCompanion(input, operationId));
    },
  };
}

/**
 * Resume one durable local review and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export async function handleReviewLocalResume(
  source: string,
  overrides: Partial<ReviewLocalResumeHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultLocalResumeDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-local-resume",
    source,
    requestSchema: LocalResumeRequestSchema,
    resultSchema: LocalResumeCommandEnvelopeSchema,
    continueWith: continueAfterResume,
    dependencies,
    execute: dependencies.resume,
  });
}

/** whether the project's standard review can read locally, so a caller has a local reader to judge, and on a pull request */
async function configuredReaders(root: string): Promise<{ local: boolean; hosted: boolean }> {
  const { settings } = await readConfigSettings(root);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  return { local: sources.some(source => REVIEW_SOURCE_CAPABILITIES[source]?.nextAction === "local-prepare"),
    hosted: sources.some(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true) };
}

export interface ReviewRespondHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  respond(request: unknown, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultRespondDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}) {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  const resolver = defaultReviewResolveDependencies(exec, invocation);
  const parseRequest = async (request: unknown, root: string) => {
    if (request !== null && typeof request === "object" && "pendingLocalAttestation" in request) {
      return RespondSeparationRequestSchema.parse(request);
    }
    if (namesFixRound(request)) return RespondFixRoundRequestSchema.parse(request);
    if (namesCriteriaResponse(request)) return RespondCriteriaRequestSchema.parse(request);
    return parseRespondRequest(request, async reference => {
      const selected = await resolveReviewSourceInvocation({ ...invocationFor(root), cwd: root }, reference, "frontline");
      const error = new FrontlineReviewWorkError();
      await completeFrontlineReviewVehicle(error, selected.invocation.store, selected.invocation.workItem);
      throw error;
    });
  };
  return {
    ...defaultReviewHandlerBoundary(),
    checkRepository: (root: string) => requireReviewRepository(exec, root),
    parseRequest,
    respond: async (request: unknown, root: string) => {
      const parsed = await parseRequest(request, root);
      if ("pendingLocalAttestation" in parsed) {
        return executeResponseSeparation(parsed, { ...invocationFor(root), cwd: root });
      }
      const resolveAt = (entry: unknown) => resolveReviewCommandResult(resolver,
        StandardReviewPolicyCommandRequestSchema.parse(entry), root);
      const configured = () => configuredReaders(root);
      if ("fixRound" in parsed) {
        const selected = await selectFixRoundInvocation(parsed, { ...invocationFor(root), cwd: root });
        await readReviewRun(selected);
        await requireCurrentReviewPublication({ ...selected, ...resolveReviewInvocation(selected) });
        return continueToNextLook(await respondToReviewCommand(parsed,
          createRespondDependencies({ ...selected, rawGit: invocation.rawGit })), resolveAt,
        { localCodeReaderUnavailable: parsed.localCodeReaderUnavailable, configured, marksAt: headSha => readFixHeadMarks(selected, headSha) });
      }
      const { source } = parsed;
      if (source.kind === "criteria") {
        return executeCriteriaResponse(RespondCriteriaRequestSchema.parse(parsed), { ...invocationFor(root), cwd: root });
      }
      const reference = source.kind === "hosted" ? source.attemptRef : source.receiptRef;
      const selected = await resolveReviewSourceInvocation({ ...invocationFor(root), cwd: root }, reference, source.kind);
      await readReviewRun(selected.invocation);
      try {
        await requireCurrentReviewPublication({ ...selected.invocation, ...resolveReviewInvocation(selected.invocation) });
        const responded = await respondToReviewCommand(request,
          createRespondDependencies({ ...selected.invocation, rawGit: invocation.rawGit }));
        return await continueToNextLook(await withApprovalRequest(selected.invocation, parsed, responded), resolveAt,
          { configured, marksAt: headSha => readFixHeadMarks(selected.invocation, headSha) });
      } catch (error) {
        if (error instanceof FrontlineReviewWorkError) {
          await completeFrontlineReviewVehicle(error, selected.invocation.store, selected.invocation.workItem);
        }
        throw error;
      }
    },
  };
}

/** Prepare, persist, or withdraw one source-bound disposition or continuation. */
export async function handleReviewRespond(
  source: string,
  overrides: Partial<ReviewRespondHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultRespondDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-respond",
    source,
    requestSchema: ReviewRespondCommandRequestSchema,
    parseRequest: dependencies.parseRequest,
    resultSchema: ReviewRespondPrintedEnvelopeSchema,
    continueWith: continueAfterRespond,
    dependencies,
    checkRepository: overrides.respond === undefined ? dependencies.checkRepository : undefined,
    execute: async (request, root) => breakOutOfResponse(commandReads, await dependencies.respond(request, root)),
    remedyFor: reviewRespondRemedy,
  });
}

export interface ReviewReduceHandlerDependencies {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  reduce(request: unknown, root: string): Promise<unknown>;
  write(text: string): void;
  setExitCode(code: number): void;
}

function defaultReduceDependencies(context: InteractionContext, invocation: ReviewHandlerInvocationOptions = {}): ReviewReduceHandlerDependencies {
  const exec = invocation.exec ?? createGitExec(context.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  return {
    ...defaultReviewHandlerBoundary(),
    reduce: async (request, root) => {
      await requireReviewRepository(exec, root);
      const parsed = ReduceRequestSchema.parse(request);
      const options = { ...invocationFor(root), cwd: root };
      const input = await resolveReviewOperationInvocation(options, parsed, "arc review local prepare");
      await readReviewRun({ ...options, ...input });
      try {
        await resolveReduceInvocation(input, parsed, options.workItem !== undefined && parsed.operationRef === undefined);
        return await joinPendingCriteria(await retainReviewOperationReference(input,
          await reduceReviewCommand(parsed, createReduceDependencies(input))), operationId => readCriteriaCompanion(input, operationId));
      } catch (error) {
        if (!(error instanceof FrontlineReviewWorkError)) throw error;
        await completeFrontlineReviewVehicle(error, input.store, input.workItem);
        throw new ReduceCommandError(error);
      }
    },
  };
}

/** Reduce one durable review operation without advancing or appending state. */
export async function handleReviewReduce(
  source: string,
  overrides: Partial<ReviewReduceHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultReduceDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeReviewHandler({
    commandReads,
    mode: "review-reduce",
    source,
    requestSchema: ReduceRequestSchema,
    resultSchema: ReduceCommandEnvelopeSchema,
    continueWith: continueAfterReduce,
    dependencies,
    execute: dependencies.reduce,
  });
}

/**
 * Request one hosted pull-request review and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only hosted request boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export interface ReviewHostedRequestHandlerDependencies extends HostedReviewHandlerBoundary {
  request(input: unknown): Promise<unknown>;
}

async function indexedErrandClaimIsCurrent(root: string, expectedClaimId: string, exec: GitExec, invocation: ReviewInvocationOptions = {}): Promise<boolean> {
  try {
    return (await readIndexedHostedReviewErrand(root, exec, invocation)).claimId === expectedClaimId;
  } catch (error) {
    rethrowNativeRefusal(error);
    return false;
  }
}

function projectIndexedHostedAttempt(
  request: HostedRequestEnvelope,
  attempt: LaneProgressState["attempts"][number],
): HostedRequestAdmissionResolution {
  const hosted = attempt.hosted;
  if (hosted === undefined) return { state: "ambiguous-delivery" };
  if (attempt.outcome === "pending") {
    return hosted.handle === undefined
      ? { state: "ambiguous-delivery" }
      : { state: "acknowledged", handle: hosted.handle, action: hostedAwaitAction(hosted.handle) };
  }
  if (attempt.outcome === "rate-limited" || attempt.outcome === "transient-unavailable") {
    const result = {
      schemaVersion: 1 as const,
      mode: "review-hosted-request" as const,
      provider: request.provider,
      requestedCoverage: request.coverage,
      attemptedProviders: [request.provider],
      state: attempt.outcome,
      nextAction: "try-next-source" as const,
    };
    HostedRequestResultSchema.parse(result);
    return { state: "concluded", result };
  }
  if (attempt.outcome === "terminal-failure" && hosted.requestFailureReason !== null) {
    const result = {
      schemaVersion: 1 as const,
      mode: "review-hosted-request" as const,
      provider: request.provider,
      requestedCoverage: request.coverage,
      attemptedProviders: [request.provider],
      state: "terminal-failure" as const,
      nextAction: "stop" as const,
      reason: hosted.requestFailureReason,
    };
    HostedRequestResultSchema.parse(result);
    return { state: "concluded", result };
  }
  return { state: "ambiguous-delivery" };
}

function indexedLaneMatchesOwner(
  state: LaneProgressState,
  owner: HostedRequestOwnerIndexRecord,
): boolean {
  return state.lane === "standard"
    && state.repositoryId === owner.repositoryId
    && state.operationId === owner.operationId
    && laneSubjectOwnerMatches(state.lineage, owner.lineage)
    && (owner.workItem === undefined || (state.workItem !== undefined && sameOwner(state.workItem, owner.workItem)));
}

function indexedAttemptMatches(
  attempt: LaneProgressState["attempts"][number],
  owner: HostedRequestOwnerIndexRecord,
  request: HostedRequestEnvelope,
): boolean {
  const hosted = attempt.hosted;
  return hosted !== undefined
    && attempt.logicalPass === owner.logicalPass
    && attempt.headSha === request.target.headSha
    && hosted.admission.repositoryId === owner.repositoryId
    && laneSubjectOwnerMatches(hosted.admission.lineage, owner.lineage)
    && canonicalize(hosted.admission.reviewTarget) === canonicalize(hosted.reviewTarget)
    && hostedAdmissionMatchesRequest(hosted.admission, request);
}

function projectIndexedMatches(
  matches: LaneProgressState["attempts"],
  owner: HostedRequestOwnerIndexRecord,
  request: HostedRequestEnvelope,
): HostedRequestAdmissionResolution | null {
  if (matches.length === 0) return owner.phase === "reserved" ? null : { state: "ambiguous-delivery" };
  if (matches.length !== 1) return { state: "ambiguous-delivery" };
  const attempt = matches[0];
  if (owner.phase === "reserved"
    && attempt?.outcome === "pending"
    && attempt.hosted?.handle === undefined) {
    return attempt.hosted === undefined
      ? { state: "ambiguous-delivery" }
      : { state: "admitted", admission: attempt.hosted.admission };
  }
  return attempt === undefined
    ? { state: "ambiguous-delivery" }
    : projectIndexedHostedAttempt(request, attempt);
}

async function readIndexedOwnerAttempts(
  store: Pick<ReviewOperationStateStore, "readOperation">,
  owner: HostedRequestOwnerIndexRecord,
  request: HostedRequestEnvelope,
): Promise<LaneProgressState["attempts"]> {
  const { state } = await store.readOperation(owner.operationId);
  if (state === null) return [];
  if (state.kind !== "lane-progress" || !indexedLaneMatchesOwner(state, owner)) {
    throw new Error("Hosted request owner index does not match its durable lane.");
  }
  return state.attempts.filter((attempt) => indexedAttemptMatches(attempt, owner, request));
}

async function indexedOwnerPassCompleted(
  store: Pick<ReviewOperationStateStore, "readOperation">,
  owner: HostedRequestOwnerIndexRecord,
): Promise<boolean> {
  const { state } = await store.readOperation(owner.operationId);
  if (state === null) return false;
  if (state.kind !== "lane-progress" || !indexedLaneMatchesOwner(state, owner)) {
    throw new Error("Hosted request owner index does not match its durable lane.");
  }
  return state.completedPasses > owner.completedPassesAtAdmission;
}

/** replay the exact launch's admission, including an acknowledgment retained by an ended outcome */
function readLaunchedHostedRequestReplay(
  attempts: LaneProgressState["attempts"],
  launch: HostedLaunchRead,
  request: HostedRequestEnvelope,
  phase: HostedRequestOwnerIndexRecord["phase"] | undefined,
): HostedRequestAdmissionResolution | null {
  const matches = attempts.filter(attempt => reviewAttemptLaunchRequestId(attempt) === launch.requestId);
  if (matches.length === 0) return phase === "admitted" ? { state: "ambiguous-delivery" } : null;
  const attempt = matches[0];
  const hosted = attempt?.hosted;
  if (matches.length !== 1 || attempt === undefined || hosted === undefined) return { state: "ambiguous-delivery" };
  if (!hostedAdmissionMatchesRequest(hosted.admission, request)) {
    throw Object.assign(new Error("The hosted request differs from the exact launch. Retry with its original review terms."),
      { code: "invalid-input" });
  }
  if (attempt.outcome === "stale-target" && hosted.sealedResult === undefined) {
    throw new HostedAwaitEndedError(attempt.outcome);
  }
  if (hosted.handle !== undefined) {
    return { state: "acknowledged", handle: hosted.handle, action: hostedAwaitAction(hosted.handle) };
  }
  if (attempt.outcome === "pending" && phase === "reserved") return { state: "admitted", admission: hosted.admission };
  return projectIndexedHostedAttempt(request, attempt);
}

async function readUncachedHostedRequestReplay(
  store: Pick<ReviewInFlightPort, "readOperationSnapshot">,
  repositoryId: string,
  launch: HostedLaunchRead,
  request: HostedRequestEnvelope,
): Promise<HostedRequestAdmissionResolution | null> {
  const snapshot = await store.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(
    `Hosted review progress is ${snapshot.status}: ${snapshot.reason}. Restore the review state and retry the exact launch.`);
  const attempts = snapshot.records.flatMap(({ state }) =>
    state.kind === "lane-progress" && state.lane === "standard" && state.repositoryId === repositoryId
      && state.lineage.kind !== "delivery-member" ? state.attempts : []);
  return readLaunchedHostedRequestReplay(attempts, launch, request, undefined);
}

/** A prior admission owns its replay even when the current branch or Candidate has moved. */
async function readDurableHostedRequestReplay(input: {
  invocation?: ReviewInvocationOptions;
  launchReplay?: HostedLaunchRead;
  store: Pick<ReviewInFlightPort, "readOperation" | "readOperationSnapshot">;
  owner: HostedRequestOwnerIndexRecord | null;
  repositoryId: string;
  request: HostedRequestEnvelope;
  root: string;
  exec: GitExec;
}): Promise<HostedRequestAdmissionResolution | null> {
  const owner = input.owner;
  if (owner === null) return input.launchReplay === undefined ? null
    : readUncachedHostedRequestReplay(input.store, input.repositoryId, input.launchReplay, input.request);
  if (owner.lineage.kind === "head-bound" && owner.lineage.vehicleKind === "errand"
    && !await indexedErrandClaimIsCurrent(input.root, owner.lineage.vehicleIdentity, input.exec, input.invocation)) {
    return { state: "ambiguous-delivery" };
  }
  const { state } = await input.store.readOperation(owner.operationId);
  if (state === null) return owner.phase === "reserved" ? null : { state: "ambiguous-delivery" };
  if (state.kind !== "lane-progress" || !indexedLaneMatchesOwner(state, owner)) {
    return { state: "ambiguous-delivery" };
  }
  if (input.launchReplay !== undefined) {
    return readLaunchedHostedRequestReplay(state.attempts, input.launchReplay, input.request, owner.phase);
  }
  if (state.completedPasses > owner.completedPassesAtAdmission) return null;
  const matches = state.attempts.filter((attempt) => indexedAttemptMatches(attempt, owner, input.request));
  return projectIndexedMatches(matches, owner, input.request);
}

async function readHostedRequestContext(input: ReviewInvocationInput & {
  index: HostedRequestOwnerIndex; repositoryId: string; request: HostedRequestEnvelope; launchInput: HostedLaunchInput; generation?: string;
}) {
  const legacy = input.launchInput.launch === undefined && input.launchInput.launchId === undefined
    ? await input.index.read(input.repositoryId, input.request) : null;
  const selected = await resolveHostedRequestInvocation(input, input.request, legacy);
  const context = createReviewCompositionContext(selected);
  const act = createReviewAct({ ...input, ...context });
  // the run answers before any launch or request is looked for, so a look found again needs its release too
  await act.check(input.generation, input.request.target.headSha);
  await requireCurrentReviewPublication({ ...selected, ...context });
  const launchReplay = await readHostedLaunch(context, input.repositoryId, input.launchInput);
  const indexed = launchReplay === undefined ? legacy : await input.index.read(input.repositoryId, input.request, launchReplay.requestId);
  // Natively an entry naming no owner predates the flip, and its execution state stayed behind with it.
  const owner = selected.store?.capabilities.stateOffBranch === true && indexed?.workItem === undefined ? null : indexed;
  const replay = await readDurableHostedRequestReplay({ owner, invocation: context, launchReplay,
    store: context.family.ports.inFlight, repositoryId: input.repositoryId, request: input.request,
    root: input.cwd, exec: input.exec });
  if (launchReplay?.stopped === true && (replay === null || replay.state === "admitted")) {
    throw new HostedAwaitEndedError("stale-target");
  }
  if (replay !== null || owner?.workItem === undefined) return { ...context, act, replay, launchReplay, indexed: owner };
  const fresh = await resolveHostedRequestInvocation(input, input.request, null);
  if (fresh.workItem === undefined || !sameOwner(fresh.workItem, owner.workItem)) {
    throw new ReviewContinuationReferenceError("the completed or missing reserved request belongs to another work item; "
      + "restore its originating work item or select the intended review target", "arc review hosted request");
  }
  return { ...createReviewCompositionContext(fresh), act, replay, launchReplay, indexed: owner };
}

class HostedRequestOwnerCollision extends Error {}

async function resumeReservedHostedRequest(input: ReviewInvocationOptions & {
  root: string;
  exec: GitExec;
  publisher: RepositoryGitCommonStatePublisher;
  index: HostedRequestOwnerIndex;
  repositoryId: string;
  request: HostedRequestEnvelope;
  replay: Extract<HostedRequestAdmissionResolution, { state: "admitted" }>;
  adapters: readonly HostedReviewAdapter[];
  launchReplay?: HostedLaunchRead;
}): Promise<unknown> {
  const { root, exec, publisher, index, repositoryId, request, replay, adapters } = input;
  let current;
  try {
    current = await resolveHostedProgressContext({
      ...input,
      root,
      exec,
      publisher,
      target: request.target,
      provider: request.provider,
      ...(request.vehicle === undefined ? {} : { vehicle: request.vehicle }),
      admitCapacity: false,
      replayRequirement: replay.admission.requirement,
    });
  } catch (error) {
    rethrowNativeRefusal(error);
    if (error instanceof HostedRequestObservationError) throw error;
    return projectHostedRequestAdmissionResolution(request, { state: "ambiguous-delivery" });
  }
  if (current.repositoryId !== repositoryId
    || canonicalize(current.lineage) !== canonicalize(replay.admission.lineage)
    || canonicalize(current.reviewTarget) !== canonicalize(replay.admission.reviewTarget)) {
    return projectHostedRequestAdmissionResolution(request, { state: "ambiguous-delivery" });
  }
  checkHostedLaunchTarget(input.launchReplay, current.admissionObservation, input.launchReplay !== undefined);
  if (input.launchReplay === undefined && current.admissionObservation !== undefined) {
    const bound = createReviewCompositionContext({ ...input, cwd: root });
    await checkHostedEarlierCoverage({ ...bound, cwd: root, repositoryId,
      workUnit: current.candidateRecord?.attestation.workUnit ?? bound.workItem?.name }, current.admissionObservation);
  }
  const store = current.store;
  const result = await requestHostedReview(request, {
    adapters,
    deliveryMemberLookup: new RepositoryDeliveryMemberLookup({ ...input, exec, cwd: root }),
    ...(replay.admission.vehicle?.kind === "errand"
      ? { errandBinding: replay.admission.vehicle }
      : {}),
    admitRequest: async () => {
      await index.markAdmitted({
        repositoryId,
        request,
        requestId: input.launchReplay?.requestId,
        lineage: replay.admission.lineage,
        logicalPass: replay.admission.logicalPass,
      });
      return replay;
    },
    acknowledgeRequest: async (admission, handle) => {
      await acknowledgeHostedRequest(store, { admission, handle, now: new Date().toISOString() });
    },
    concludeRequest: async (admission, result) => {
      await recordHostedRequestConclusion(store, {
        admission,
        result,
        now: new Date().toISOString(),
      });
    },
  });
  return retainHostedRequestReference({ ...input, cwd: root }, result);
}

function checkHostedLaunchTarget(launch: HostedLaunchRead | undefined,
  observation: Awaited<ReturnType<typeof readHostedCheckout>>["admissionObservation"], launched: boolean): void {
  if (!launched) return;
  if (observation === undefined) {
    throw Object.assign(new Error("A delivery-member review uses its own admission."), { code: "invalid-input" });
  }
  if (launch !== undefined) assertHostedLaunchObservation(launch, observation);
}

type HostedLaneAdmission = Parameters<typeof recordHostedRequestAdmission>[1];
type HostedLaneCapacity = Parameters<HostedLaneAdmission["authorizeCapacity"]>[0];

async function admitHostedUnderLaneLock(input: {
  bound: Omit<ReviewCompositionContext, "family">;
  family: ReviewCompositionContext["family"];
  root: string;
  exec: GitExec;
  context: Awaited<ReturnType<typeof resolveHostedProgressContext>>;
  index: HostedRequestOwnerIndex;
  indexed: HostedRequestOwnerIndexRecord | null;
  launchInput: HostedLaunchInput;
  sources: readonly string[];
  act: ReviewActPort;
  launchReplay?: HostedLaunchRead;
  admission: Pick<HostedLaneAdmission, "request" | "progressVehicle" | "supersessionAncestors" | "actorIdentity"> & {
    authorizeCapacity(input: HostedLaneCapacity): Promise<number>;
  };
}): Promise<HostedRequestAdmissionResolution> {
  const { root, exec, context, index, indexed, bound, family, launchInput, launchReplay, admission } = input;
  const { lineage, repositoryId, store } = context;
  const { request } = admission;
  const dispositionStore = family.ports.dispositions;
  const reserve = async (logicalPass: number, completedPasses: number, requestId?: HostedLaunchRead["requestId"]) => {
    const result = await index.reserve({
      repositoryId, workItem: hostedRequestIndexWorkItem(bound), request, requestId, lineage, logicalPass,
      completedPassesAtAdmission: completedPasses,
      oldAdmissionAbsent: async owner => (await readIndexedOwnerAttempts(store, owner, request)).length === 0,
      oldPassCompleted: owner => indexedOwnerPassCompleted(store, owner),
    });
    if (result === "collision") throw new HostedRequestOwnerCollision();
  };
  let completedPasses = 0;
  let requestId: HostedLaunchRead["requestId"] | undefined;
  let observation = context.admissionObservation;
  let earlierCoverage: ReturnType<typeof checkHostedEarlierCoverage> | undefined;
  const launchAdmission = (launchInput.launch !== undefined || launchReplay !== undefined) && family.mode === "stored" ? {
    readPassClaims: async () => {
      const claims = await family.ports.inFlight.readReviewPassClaims();
      assertHostedLaunchPass(launchReplay, indexed, claims);
      return claims;
    },
    publishLaunch: hostedLaunchWriter({ ...bound, cwd: root, sources: input.sources }, launchInput, launchReplay,
      () => observation, async (admitted, id, launchId) => {
        await input.act.enter(launchId);
        await reserve(admitted.logicalPass, completedPasses, id);
        requestId = id;
      }),
    launchLogicalPass: launchReplay?.logicalPass,
  } : {};
  try {
    const laneLock = laneContinuationOperationId({ lane: "standard", repositoryId, headSha: request.target.headSha, lineage });
    const admitted = await withRepositoryReviewOperationLock(exec, root, laneLock, 10_000,
      async () => {
        if (request.vehicle?.kind !== "delivery-member") {
          await requireHeldHostedLaunch({ ...bound, family }, repositoryId, launchInput);
        }
        return recordHostedRequestAdmission(store, {
          ...admission, repositoryId, lineage, reviewTarget: context.reviewTarget, requirement: context.requirement,
          ...launchAdmission,
          ...(observation === undefined ? {} : { confirmObservation: async () => {
            observation = await (earlierCoverage ??= checkHostedEarlierCoverage({ ...bound, cwd: root, family, repositoryId,
              sources: resolveConfiguredLanePolicy({ lane: "standard", settings: context.settings }).sources,
              localCodeReaderUnavailable: launchInput.launch?.localCodeReaderUnavailable,
              workUnit: context.candidateRecord?.attestation.workUnit ?? bound.workItem?.name }, context.admissionObservation));
          } }),
          authorizeCapacity: async capacity => {
            completedPasses = await admission.authorizeCapacity(capacity);
            // reserve before conditional capacity and pending state are written
            if (launchAdmission.publishLaunch !== undefined) return;
            await input.act.enter(undefined);
            await reserve(capacity.logicalPass, completedPasses);
          },
          confirmResponseHeadContinuation: createCandidateResponseHeadContinuationReader({
            cwd: root, exec, dispositionStore, operationStore: store,
          }),
          confirmDispositionSetCurrent: (producerId, dispositionSetId) =>
            confirmCurrentDispositionSet(dispositionStore, producerId, dispositionSetId),
          now: new Date().toISOString(),
        });
      }, bound.reads);
    if (admitted.state === "admitted") {
      await index.markAdmitted({ repositoryId, request, requestId, lineage, logicalPass: admitted.admission.logicalPass });
    }
    return admitted;
  } catch (error) {
    if (error instanceof HostedRequestOwnerCollision) return { state: "ambiguous-delivery" };
    if (error instanceof ReviewDriverAdmissionError) {
      throw new HostedReviewAdmissionError(error, context.statusTarget, context.errandBinding !== null);
    }
    throw error;
  }
}

async function executeDefaultHostedRequest(
  input: unknown,
  root: string | null,
  publisher: RepositoryGitCommonStatePublisher | null,
  exec: GitExec,
  adapters: readonly HostedReviewAdapter[],
  port: ReturnType<typeof createHostedAdapters>["port"],
  invocation: ReviewInvocationOptions = {},
  runner: HostedProcessRunner = hostedGhRunner,
): Promise<unknown> {
  if (root === null || publisher === null) throw new Error("Hosted review requires an ARC project.");
  await requireReviewRepository(exec, root);
  const initial = resolveReviewInvocation({ ...invocation, cwd: root, exec });
  const { launch, launchId, autonomyGeneration: generation, ...action } = HostedRequestInputSchema.parse(input);
  const submittedLaunch = { launch, launchId };
  let request: HostedRequestEnvelope = action;
  const index = new HostedRequestOwnerIndex(publisher);
  const repositoryId = await resolveRepositoryIdentity(publisher, undefined, initial);
  let vehicleOwner: ReviewInvocationOptions = initial;
  return withRepositoryReviewOperationLock(
    exec,
    root,
    index.lockId(repositoryId, request),
    10_000,
    async () => {
      const { act, family, replay, launchReplay, indexed, ...bound } = await readHostedRequestContext({ ...initial, cwd: root, exec,
        index, repositoryId, request, launchInput: submittedLaunch, generation });
      vehicleOwner = bound;
      // every request the host acknowledged states the count, a replay of it as much as its first run
      const counted = async <T,>(result: T): Promise<T> => {
        const look = requestedHostedLook(result);
        return look === undefined ? result : { ...result, ...await fixRoundMergesMember({ ...bound, cwd: root, owner: bound.workItem,
          producer: "arc review hosted request" }, look) };
      };
      if (replay?.state === "admitted") {
        await act.enter(launchReplay?.id ?? (() => findHostedLaunchId(bound, replay.admission)));
        return counted(await resumeReservedHostedRequest({ ...bound, root, exec, publisher, index, repositoryId, request, replay, adapters, launchReplay }));
      }
      if (replay !== null) {
        const result = projectHostedRequestAdmissionResolution(request, replay);
        if (result === null) throw new Error("Hosted request replay unexpectedly admitted fresh dispatch.");
        if (result.state === "requested") await act.enter(launchReplay?.id ?? (() => findHostedLaunchId(bound, result.handle.admission)));
        return retainHostedRequestReference({ ...bound, cwd: root }, await counted(result));
      }
      const deliveryVehicle = request.vehicle?.kind === "delivery-member" ? request.vehicle : null;
      const deliveryMemberLookup = new RepositoryDeliveryMemberLookup({ ...bound, cwd: root });
      const settings = (await readConfigSettings(root)).settings;
      const context = await resolveHostedProgressContext({
        ...bound,
        root,
        exec,
        publisher,
        target: request.target,
        provider: request.provider,
        ...(request.vehicle === undefined ? {} : { vehicle: request.vehicle }),
        settings,
        admitCapacity: true,
        ...(request.invocation === undefined ? {} : { invocation: request.invocation }),
      });
      const launchInput = await bindFreshHostedLaunch({ ...bound, cwd: root }, context.lineage, context.repositoryId, submittedLaunch);
      const launched = launchInput.launch !== undefined || launchReplay !== undefined;
      checkHostedLaunchTarget(launchReplay, context.admissionObservation, launched);
      if (request.coverage === "incremental") throw new HostedIncrementalCoverageError(context.statusTarget);
      const { supersessionAncestors, inheritedProgress, resolveGrants } = await createHostedPassJudgmentContext({
        ...bound, cwd: root, operationStore: context.store, repositoryId: context.repositoryId,
        lineage: context.lineage, reviewTarget: context.reviewTarget, candidateRecord: context.candidateRecord,
        decisionSubjectDigest: context.decisionSubjectDigest,
      });
      const actorIdentity = await port.currentActorIdentity();
      const policy = await readLanePolicy({ ...bound, cwd: root }, { lane: "standard", settings });
      const authorizeCapacity = async ({ progress: laneProgress, logicalPass }: HostedLaneCapacity): Promise<number> => {
        const ids = launched ? await readHostedLaunchRequestIds(bound) : undefined;
        const progress = laneProgress === null || ids === undefined ? laneProgress : selectHostedLaunchPolicyProgress(laneProgress, ids);
        const launchedProgress = launched ? await context.store.nativeFacts?.readLaunchedPassProgress?.() : undefined;
        const launchedCapacity = launched ? { completedPasses: 0, ...launchedProgress, next: logicalPass } : undefined;
        const indexedCompletedPasses = launchedCapacity?.completedPasses ?? laneProgress?.completedPasses ?? 0;
        request = await resolveGrants(request, progress, launchedCapacity);
        if (deliveryVehicle !== null) {
          if (context.reservation === null) {
            throw new Error("Hosted delivery-member review requires a carried reservation.");
          }
          const dischargeReader = createHostedReservationDischargeReader({
            ...bound,
            cwd: root,
            exec,
            delivery: deliveryMemberLookup,
            host: new GhDeliveryHostPort(runner),
          });
          const dischargeInput = {
            reservation: context.reservation,
            baseRevision: context.reviewTarget.diffBaseSha,
            approvedHead: request.target.headSha,
            changeRequest: {
              repository: request.target.repository,
              pullRequest: request.target.pullRequest,
            },
            vehicle: deliveryVehicle,
            candidate: context.candidateRecord ?? undefined,
          };
          const discharge = await dischargeReader(dischargeInput);
          if (discharge.discharged
            || (request.invocation === undefined && discharge.nextSource !== request.provider)) {
            throw new Error("Hosted delivery-member request no longer matches the fresh discharge position.");
          }
          await assertEvidenceBoundHostedReservationPolicyAdmission({
            reservation: context.reservation,
            snapshot: await context.store.readOperationSnapshot(),
            repositoryId: context.repositoryId,
            currentReviewTarget: context.reviewTarget,
            target: request.target,
            vehicle: deliveryVehicle,
            provider: request.provider,
            coverage: request.coverage,
            ...(request.correctionScope === undefined
              ? {}
              : { correctionScope: request.correctionScope }),
            maxPasses: policy.maxPasses,
            ...(discharge.requestAttempts === undefined
              ? {}
              : { requestAttempts: discharge.requestAttempts }),
            ...(request.invocation === undefined ? {} : { invocation: request.invocation }),
            ...(request.ceilingOverride === undefined
              ? {}
              : { ceilingOverride: request.ceilingOverride }),
            ...(request.additionalPassAuthorization === undefined ? {}
              : { additionalPassAuthorization: request.additionalPassAuthorization }),
          }, {
            resultReader: createRepositoryReviewResultReader(publisher, bound),
            dispositionStore: family.ports.dispositions,
            confirmTarget: (attemptedTarget) => Promise.resolve(attemptedTarget),
            readResponsePerformance: (predecessor) => readLaneResponsePerformance(context.store, predecessor),
            confirmCurrentApplicability: predecessor =>
              dischargeReader.confirmCurrentIncrementalApplicability(dischargeInput, predecessor),
            confirmIncrementalApplicability: (predecessor, current) => (
              dischargeReader.confirmIncrementalApplicability(
                dischargeInput,
                predecessor,
                current,
              )
            ),
          });
          const currentObligation = await readRoutedObligation(
            root,
            exec,
            context.statusTarget,
            request.target.pullRequest,
            deliveryMemberLookup,
            undefined,
            {
              ...(request.ceilingOverride === undefined
                ? {}
                : { ceilingOverride: request.ceilingOverride }),
              ...(request.additionalPassAuthorization === undefined ? {}
                : { additionalPassAuthorization: request.additionalPassAuthorization }),
              coverage: request.coverage,
              ...(request.invocation === undefined
                ? {}
                : { sourceId: request.invocation.sourceId }),
            },
            new GhDeliveryHostPort(runner),
            bound,
          );
          if (currentObligation.state !== "review-required"
            || !("action" in currentObligation)
            || canonicalize(currentObligation.action) !== canonicalize(request)) {
            throw new Error(
              "Hosted delivery-member request no longer matches the current first outstanding delivery member.",
            );
          }
          return indexedCompletedPasses;
        }
        const standardReview = context.errandBinding?.standardReview
          ?? context.reservation?.obligation;
        const sources = context.errandBinding?.sources ?? context.reservation?.sources;
        if (standardReview === undefined || sources === undefined) {
          throw new Error("Hosted review capacity lacks standard-review authority.");
        }
        const held = launched && request.coverage === "complete" && bound.workItem !== undefined
          ? await readHeldAdditionalPass({ store: bound.store, owner: bound.workItem, repositoryId: context.repositoryId }) : undefined;
        const laterClosure = held === undefined ? await readHostedLaterClosure({
          ...bound, cwd: root, store: bound.reads?.live ?? bound.store,
          lineage: context.lineage, repositoryId: context.repositoryId, headSha: request.target.headSha,
          baseTipSha: context.admissionObservation?.observation.baseTipSha, fullErrand: settings["branch.protection"] === "full",
        }) : undefined;
        if (laterClosure?.acceptedStop?.kind === "holds") {
          throw new Error("The Owner's accepted stop still holds. Obtain approval for an additional complete pass before requesting review.");
        }
        const laterRead = laterCodeReadBasis(laterClosure);
        const owedPass = laterRead !== undefined || laterClosure === undefined || context.reservation === null || bound.workItem === undefined
          ? undefined : await readOwedCompletePass({ cwd: root, store: bound.reads?.live ?? bound.store, owner: bound.workItem, closure: laterClosure,
            headSha: request.target.headSha });
        if (laterRead !== undefined || owedPass !== undefined) {
          if (!launched) throw new Error("Size the exact whole target and supply the launch to arc review hosted request.");
          return authorizeLaterHostedCapacity({
            request, standardReview, laterRead, logicalPass, completedPasses: indexedCompletedPasses,
            completePasses: launchedCapacity?.completePasses ?? 0, progress,
            localCodeReaderUnavailable: launchInput.launch?.localCodeReaderUnavailable,
            evidence: {
              sources: owedPass === undefined ? policy.sources : sources, maxPasses: policy.maxPasses,
              resultReader: createRepositoryReviewResultReader(publisher, bound), dispositionStore: family.ports.dispositions,
              confirmTarget: attempted => Promise.resolve(attempted),
            },
          });
        }
        if (context.reservation !== null) {
          const dischargeReader = createHostedReservationDischargeReader({
            ...bound,
            cwd: root,
            exec,
            host: new GhDeliveryHostPort(runner),
            selectLaunchOwner: ids === undefined ? undefined : owner => selectHostedLaunchPolicyProgress(owner, ids),
          });
          const dischargeInput = {
            reservation: context.reservation,
            baseRevision: context.reviewTarget.diffBaseSha,
            approvedHead: request.target.headSha,
            changeRequest: {
              repository: request.target.repository,
              pullRequest: request.target.pullRequest,
            },
            candidate: context.candidateRecord ?? undefined,
            ...(request.invocation === undefined ? {} : { invocation: request.invocation }),
          };
          const projected = await dischargeReader(dischargeInput);
          const discharge = launchedCapacity === undefined ? projected : { ...projected,
            completedPasses: launchedCapacity.completedPasses, passNumbers: {
              ...projected.passNumbers, next: logicalPass, terminal: launchedCapacity.terminal,
            } };
          await assertEvidenceBoundCandidateHostedReservationPolicyAdmission({
            reservation: context.reservation,
            discharge,
            progress,
            target: request.target,
            provider: request.provider,
            coverage: request.coverage,
            ...(request.correctionScope === undefined
              ? {}
              : { correctionScope: request.correctionScope }),
            maxPasses: policy.maxPasses,
            logicalPass,
            inheritedCompletedPasses: inheritedProgress.inheritedCompletedPasses,
            ...(request.invocation === undefined ? {} : { invocation: request.invocation }),
            ...(request.ceilingOverride === undefined
              ? {}
              : { ceilingOverride: request.ceilingOverride }),
            ...(request.additionalPassAuthorization === undefined ? {}
              : { additionalPassAuthorization: request.additionalPassAuthorization }),
          }, {
            ...(held === undefined ? {} : { heldAdditionalPass: true as const }),
            resultReader: createRepositoryReviewResultReader(publisher, bound),
            dispositionStore: family.ports.dispositions,
            confirmTarget: (attemptedTarget) => Promise.resolve(attemptedTarget),
            readResponsePerformance: (predecessor) => readLaneResponsePerformance(context.store, predecessor),
            confirmIncrementalApplicability: (predecessor, current) => (
              dischargeReader.confirmIncrementalApplicability(
                dischargeInput,
                predecessor,
                current,
              )
            ),
          });
          return indexedCompletedPasses;
        }
        const currentAttempts = progress?.attempts.filter((attempt): attempt is typeof attempt & {
          outcome: Exclude<typeof attempt.outcome, "pending">;
        } => attempt.headSha === request.target.headSha && attempt.outcome !== "pending") ?? [];
        if (progress?.attempts.some((attempt) => (
          attempt.headSha === request.target.headSha && attempt.outcome === "pending"
        )) === true) {
          throw new Error("Hosted review capacity is already held by a pending request.");
        }
        const resultReader = createRepositoryReviewResultReader(publisher, bound);
        const dispositionStore = family.ports.dispositions;
        const nextPassContext = await readHostedErrandNextPassContext({ ...bound, cwd: root, configuredSources: policy.sources,
          progress, target: context.reviewTarget,
          lineage: context.lineage, standardReview, operationStore: context.store, resultReader, dispositionStore,
          launchedProgress, policyTarget: request.target, baseTipSha: context.admissionObservation?.observation.baseTipSha,
          closure: laterClosure });
        // a refused clean receipt spent its pass, so the held redo starts a new source sequence
        const refusedPass = held === undefined ? undefined : currentAttempts.filter(attempt =>
          attempt.outcome === "clean" && attempt.hosted?.sealedResult?.completion?.kind === "refused-completion").at(-1);
        const predecessorPass = Math.max(nextPassContext.carriedPredecessor?.logicalPass ?? 0, refusedPass?.logicalPass ?? 0);
        const admissionAttempts = predecessorPass === 0 ? currentAttempts : currentAttempts.filter(attempt =>
          attempt.logicalPass > predecessorPass && attempt.hosted?.sealedResult?.completion?.kind !== "refused-completion");
        const latestAttempt = admissionAttempts.at(-1);
        const admission = await assertEvidenceBoundReviewExecutionAdmission({
          target: request.target,
          schemaVersion: 1,
          lane: "standard",
          frontlineActive: false,
          standardReview,
          completedPasses: launchedCapacity?.completedPasses ?? (progress?.completedPasses ?? 0)
            + inheritedProgress.inheritedCompletedPasses,
          attempts: admissionAttempts.map(projectReviewPolicyAttempt),
          ...(request.invocation === undefined
            ? {}
            : { invocation: request.invocation }),
          ...(request.ceilingOverride === undefined
            ? {}
            : { ceilingOverride: request.ceilingOverride }),
          ...(request.additionalPassAuthorization === undefined ? {}
            : { additionalPassAuthorization: request.additionalPassAuthorization }),
        }, {
          terminalResponsePerformed: latestAttempt?.outcome === "settled-findings",
        }, {
          sourceId: request.provider, nextAction: "hosted-request",
        }, {
          // Unavailable attempts retain the configured order even when the next provider selects a suffix.
          sources: latestAttempt?.terminalProducer === true
            ? [latestAttempt.sourceId, ...sources.filter(source => source !== latestAttempt.sourceId)] : policy.sources,
          selectionSources: launchOwedReadAt(laterClosure?.owedOnPullRequest, request.target.headSha)?.sources ?? sources,
          configuredSources: policy.sources,
          maxPasses: policy.maxPasses,
          resultReader,
          nextPassContext,
          ...(held === undefined ? {} : { heldAdditionalPass: true as const }),
          chosenCoverage: "complete",
          ...(launchedCapacity === undefined ? {} : { passNumbers: { next: logicalPass, terminal: launchedCapacity.terminal },
            completedTerminalPasses: launchedCapacity.completedPasses }),
          dispositionStore,
          confirmIncrementalApplicability: (predecessor, current) => confirmReviewCorrectionLeg({
            predecessor, currentTarget: current.target, currentLineage: current.admission.lineage, currentResult: current,
            dispositionStore, rangeProof: { cwd: root, exec },
            readResponsePerformance: producer => readLaneResponsePerformance(context.store, producer),
          }),
          confirmTarget: (attemptedTarget) => Promise.resolve(attemptedTarget),
          readResponsePerformance: (predecessor) => readLaneResponsePerformance(context.store, predecessor),
        });
        if (admission.payload.pass !== logicalPass) {
          throw new Error("Hosted review capacity changed before durable admission.");
        }
        return indexedCompletedPasses;
      };
      const result = await requestHostedReview(request, {
        adapters,
        deliveryMemberLookup,
        ...(context.errandBinding === null ? {} : { errandBinding: context.errandBinding }),
        admitRequest: (admittedRequest, progressVehicle) => admitHostedUnderLaneLock({
          root, exec, context, index, indexed, bound, family, act, launchInput, launchReplay, sources: policy.sources,
          admission: { request: admittedRequest, progressVehicle, actorIdentity, supersessionAncestors, authorizeCapacity },
        }),
        acknowledgeRequest: async (admission, handle) => {
          await acknowledgeHostedRequest(context.store, {
            admission,
            handle,
            now: new Date().toISOString(),
          });
        },
        concludeRequest: async (admission, concluded) => {
          await recordHostedRequestConclusion(context.store, {
            admission,
            result: concluded,
            now: new Date().toISOString(),
          });
        },
      });
      return retainHostedRequestReference({ ...bound, cwd: root }, await counted(result));
    }, initial.reads,
  ).catch(completingFrontlineReviewVehicle(() => vehicleOwner));
}

function defaultHostedRequestDependencies(context: InteractionContext, invocation: HostedReviewHandlerInvocationOptions = {}): ReviewHostedRequestHandlerDependencies {
  const { adapters, port } = createHostedAdapters(invocation.hostedRunner);
  const root = resolveArcRoot(invocation.cwd ?? process.cwd());
  const fallback = invocation.exec ?? createGitExec(context.subprocess);
  const bound = root === null ? undefined : resolveReviewInvocation({ ...invocation, cwd: root, exec: fallback });
  const exec = bound?.exec ?? fallback;
  const publisher = root === null ? null : bound?.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
  return {
    ...defaultHostedHandlerBoundary(),
    request: (input) => executeDefaultHostedRequest(input, root, publisher, exec, adapters, port, bound ?? invocation, invocation.hostedRunner),
  };
}

export async function handleReviewHostedRequest(
  source: string,
  overrides: Partial<ReviewHostedRequestHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: HostedReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultHostedRequestDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeHostedReviewHandler({
    commandReads,
    mode: "review-hosted-request",
    source,
    requestSchema: HostedRequestInputSchema,
    resultSchema: HostedRequestCommandResultSchema,
    continueWith: continueAfterHostedRequest,
    dependencies,
    checksGeneration: true,
    execute: request => dependencies.request(request).catch((error: unknown) => breakOutOfRefusal(commandReads, error)),
    remedyFor: hostedRequestAdmissionRemedy,
  });
}

/**
 * Await one already-requested hosted review and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only hosted await boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export interface ReviewHostedAwaitHandlerDependencies extends HostedReviewHandlerBoundary {
  awaitResult(input: unknown): Promise<unknown>;
}

/** a pending hosted wait's deadline and progress, the facts its caller waits by */
const hostedWaitFacts: ReadingFacts = (result) => {
  const wait = typeof result.wait === "object" && result.wait !== null ? result.wait as Record<string, unknown> : undefined;
  const progress = wait?.progress as { remainingMs?: number } | undefined;
  if (typeof wait?.deadline !== "string" || typeof progress?.remainingMs !== "number") return [];
  const rerun = wait.rerun === "resumes" ? "a rerun resumes the wait" : "a rerun checks once";
  return [`Waits until ${wait.deadline}, ${String(Math.ceil(progress.remainingMs / 1000))}s left; ${rerun}.`];
};

function defaultHostedAwaitDependencies(context: InteractionContext, invocation: HostedReviewHandlerInvocationOptions = {}): ReviewHostedAwaitHandlerDependencies {
  const hosted = createHostedAdapters(invocation.hostedRunner);
  const root = resolveArcRoot(invocation.cwd ?? process.cwd());
  const fallback = invocation.exec ?? createGitExec(context.subprocess);
  const bound = root === null ? undefined : resolveReviewInvocation({ ...invocation, cwd: root, exec: fallback });
  const exec = bound?.exec ?? fallback;
  const publisher = root === null ? null : bound?.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
  return {
    ...defaultHostedHandlerBoundary(),
    write: (text) => { writeCommandResult(text, hostedWaitFacts); },
    awaitResult: async (input) => {
      if (publisher === null || root === null) throw new Error("Hosted review requires an ARC project.");
      await requireReviewRepository(exec, root);
      const request = HostedAwaitEnvelopeSchema.parse(input);
      const selected = await resolveHostedAwaitInvocation({ ...bound, exec, cwd: root }, request);
      await readReviewRun(selected);
      const head = () => observeAwaitedHead(request.handle, { runner: invocation.hostedRunner ?? hostedGhRunner,
        readSettings: async () => (await readConfigSettings(root)).settings });
      const awaited = await awaitSelectedHostedReview(selected, request, root, publisher, { ...hosted, head })
        .catch(completingFrontlineReviewVehicle(() => selected));
      return withLocalReaderJudgment(awaited, request.handle, async () => (await configuredReaders(root)).local, async admission => {
        const { settings } = await readConfigSettings(root);
        const launch = await usesLaunchedReviewAuthority(selected, admission.lineage);
        return { launch, sources: resolveConfiguredLanePolicy({ lane: "standard", settings }).sources,
          wholeTarget: launch && await recordedHostedScope(selected, admission.repositoryId) };
      });
    },
  };
}

async function awaitSelectedHostedReview(selected: ReviewInvocationInput, request: HostedAwaitEnvelope, root: string,
  publisher: RepositoryGitCommonStatePublisher,
  { observers, port, head }: ReturnType<typeof createHostedAdapters> & { head: () => Promise<HostedAwaitHead> }): Promise<unknown> {
  const composition = createReviewCompositionContext(selected);
  const store = composition.family.ports.inFlight;
  const repositoryId = await resolveRepositoryIdentity(publisher, undefined, selected);
  if (request.handle.admission.repositoryId !== repositoryId) {
    throw new Error("Hosted await does not match the current repository.");
  }
  // Limit notices describe this call's own wait, so they reach only its output, never the sealed result.
  let diagnostics: readonly AwaitTimingDiagnostic[] = [];
  const resolved = await resolveHostedAwaitResult(store, {
    repositoryId,
    handle: request.handle,
    observe: async () => {
      const settings = (await readConfigSettings(root)).settings;
      const timing = resolveHostedAwaitTiming(request, settings);
      diagnostics = timing.diagnostics ?? [];
      return await awaitHostedReview(timing.request, {
        observers,
        attentionAfterMs: timing.attentionAfterMs,
        clock: {
          now: () => Date.now(),
          sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
        },
      });
    },
    ...(composition.family.mode !== "stored" || request.handle.vehicle?.kind === "delivery-member" ? {} : {
      complete: (result: Awaited<ReturnType<typeof awaitHostedReview>>) => observeHostedCompletion({ ...selected, ...composition }, port, result),
    }),
    now: () => new Date().toISOString(),
  });
  const result = resolved.result;
  if ((result.state === "clean" || result.state === "findings")
    && resolved.hostedResultId === null) {
    throw new Error("Hosted terminal result was not durably sealed.");
  }
  const published = result.state === "clean" || result.state === "findings"
    ? {
        ...result,
        responseSourceRef: bindReviewSourceReference({
          kind: "hosted",
          operationId: resolved.progress.operationId,
          durableRef: hostedLaneAttemptId(result.handle),
        }),
        hostedResultId: resolved.hostedResultId,
        attempt: projectReviewPolicyAttempt({
          attemptId: hostedLaneAttemptId(result.handle),
          sourceId: result.handle.provider,
          outcome: result.state,
        }),
      }
    : result;
  // the head is read on every call, a replay included, and never sealed with the read's result
  const observed = { ...published, ...await head() };
  return retainHostedAwaitReference(selected, diagnostics.length === 0 ? observed : { ...observed, diagnostics });
}

export async function handleReviewHostedAwait(
  source: string,
  overrides: Partial<ReviewHostedAwaitHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: HostedReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultHostedAwaitDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeHostedReviewHandler({
    commandReads,
    mode: "review-hosted-await",
    source,
    requestSchema: HostedAwaitEnvelopeSchema,
    resultSchema: HostedAwaitPrintedResultSchema,
    continueWith: continueAfterHostedAwait,
    dependencies,
    execute: dependencies.awaitResult,
    remedyFor: hostedAwaitAdmissionRemedy,
  });
}

/**
 * Settle one hosted finding and emit exactly one JSON envelope.
 *
 * @param source - JSON request file, or `-` for standard input.
 * @param overrides - Test-only hosted settlement boundary overrides.
 * @returns Resolves after stdout and exit status are assigned.
 */
export interface ReviewHostedSettleHandlerDependencies extends HostedReviewHandlerBoundary {
  settle(input: unknown): Promise<unknown>;
}

/**
 * Decide, before any provider mutation, whether this exact approved set's fix has a recorded verified response.
 *
 * No record for the set means its verified-fix response was never submitted, which the caller can complete. A
 * record for the set that names another attempt or head contradicts the request and is refused.
 *
 * @param input - The approved attempt, the requested fix head, and the attempt's recorded response performance.
 * @returns `true` when the recorded response matches the request; `false` when none is recorded for the set.
 */
export function hostedFixSettlementPerformed(input: {
  attemptId: string;
  originatingHeadSha: string;
  dispositionSetId: string;
  producedHeadSha: string | undefined;
  responsePerformance: LaneResponsePerformance | undefined;
  confirmedContinuation?: { fromHeadSha: string; toHeadSha: string };
}): boolean {
  const performance = input.responsePerformance;
  if (performance?.dispositionSetId !== input.dispositionSetId) return false;
  if (performance.producerId !== input.attemptId
    || performance.originatingHeadSha !== input.originatingHeadSha
    || (performance.producedHeadSha !== input.producedHeadSha
      && (input.confirmedContinuation?.fromHeadSha !== performance.producedHeadSha
        || input.confirmedContinuation.toHeadSha !== input.producedHeadSha))) {
    throw new Error("Hosted fix settlement requires matching durable response-performance evidence.");
  }
  return true;
}

async function hostedSettlementHeadContinuation(input: {
  attempt: LaneProgressState["attempts"][number];
  repositoryId: string;
  lineage: LaneSubjectLineage;
  requestedHeadSha: string | undefined;
  confirmResponseHeadContinuation: import("../scripts/review-gate/core/response-head-continuation.js").ConfirmResponseHeadContinuation;
}): Promise<{ fromHeadSha: string; toHeadSha: string } | undefined> {
  const performance = input.attempt.responsePerformance;
  if (performance === undefined || input.requestedHeadSha === undefined
    || performance.producedHeadSha === input.requestedHeadSha) return undefined;
  const confirmed = await input.confirmResponseHeadContinuation({
    repositoryId: input.repositoryId, lineage: input.lineage, producerId: input.attempt.attemptId,
    dispositionSetId: performance.dispositionSetId, originatingHeadSha: input.attempt.headSha,
    fromHeadSha: performance.producedHeadSha, toHeadSha: input.requestedHeadSha,
  });
  return confirmed ? { fromHeadSha: performance.producedHeadSha, toHeadSha: input.requestedHeadSha } : undefined;
}

async function readHostedSettlementAttempt(
  store: Pick<ReviewOperationStateStore, "readOperation">,
  reference: { operationId: string; durableRef: string },
): Promise<{ state: LaneProgressState; attempt: LaneProgressState["attempts"][number] }> {
  const { state } = await store.readOperation(reference.operationId);
  if (state?.kind !== "lane-progress" || state.lane !== "standard") {
    throw new Error("Hosted settlement requires a persisted standard-lane operation.");
  }
  const attempt = state.attempts.find(({ attemptId }) => attemptId === reference.durableRef);
  if (attempt === undefined) throw new Error(`Hosted settlement attempt is unavailable: ${reference.durableRef}`);
  return { state, attempt };
}

function defaultHostedSettleDependencies(context: InteractionContext, invocation: HostedReviewHandlerInvocationOptions = {}): ReviewHostedSettleHandlerDependencies {
  const { port } = createHostedAdapters(invocation.hostedRunner);
  const root = resolveArcRoot(invocation.cwd ?? process.cwd());
  const fallback = invocation.exec ?? createGitExec(context.subprocess);
  const bound = root === null ? undefined : resolveReviewInvocation({ ...invocation, cwd: root, exec: fallback });
  const exec = bound?.exec ?? fallback;
  const publisher = root === null ? null : bound?.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
  return {
    ...defaultHostedHandlerBoundary(),
    settle: async (input) => {
      if (root === null || publisher === null) throw new Error("Hosted settlement requires an ARC project.");
      await requireReviewRepository(exec, root);
      const request = HostedSettleEnvelopeSchema.parse(input);
      const { invocation: selected, reference } = await resolveReviewSourceInvocation(
        { ...bound, exec, cwd: root }, request.response.attemptRef, "hosted");
      await readReviewRun(selected);
      const { family } = createReviewCompositionContext(selected);
      const operationStore = family.ports.inFlight;
      const { state: initial, attempt: initialAttempt } = await readHostedSettlementAttempt(operationStore, reference);
      return withRepositoryReviewOperationLock(
        exec,
        root,
        laneContinuationOperationId({
          lane: "standard",
          repositoryId: initial.repositoryId,
          headSha: initialAttempt.headSha,
          lineage: initial.lineage,
        }),
        10_000,
        async () => {
          const { state: persisted, attempt } = await readHostedSettlementAttempt(operationStore, reference);
          const hosted = attempt.hosted;
          if (hosted === undefined) throw new Error(`Hosted settlement attempt has no hosted binding: ${reference.durableRef}`);
          const launched = await usesLaunchedReviewAuthority(selected, persisted.lineage);
          if (launched
            && await operationStore.nativeFacts?.readLaunchedPassProgress?.(attempt.attemptId) === undefined) throw olderReviewProducer();
          const bindingMismatch = explainHostedSettlementBindingMismatch(hosted, request);
          if (bindingMismatch !== null) {
            throw new Error(`Hosted settlement does not match its approved findings attempt: ${bindingMismatch}.`);
          }
          const dispositionStore = family.ports.dispositions;
          const dispositionRecord = await dispositionStore.readDispositionRecord(attempt.attemptId);
          const confirmResponseHeadContinuation = createCandidateResponseHeadContinuationReader({
            ...selected, dispositionStore, operationStore,
          });
          const currentDisposition = dispositionRecord === null
            ? null
            : currentApprovedDispositionNode(dispositionRecord).approvedDisposition;
          const disposition = currentDisposition?.dispositionSet.findings
            .find(({ findingId }) => findingId === request.response.findingId);
          if (currentDisposition?.dispositionSet.dispositionSetId !== request.response.dispositionSetId
            || disposition?.disposition !== request.disposition) {
            throw new Error("Hosted settlement does not match its approved disposition.");
          }
          const confirmedContinuation = request.fixTarget !== null
            ? await hostedSettlementHeadContinuation({
              attempt, repositoryId: persisted.repositoryId, lineage: persisted.lineage,
              requestedHeadSha: request.fixTarget.headSha, confirmResponseHeadContinuation,
            }) : undefined;
          if (request.fixTarget !== null && !hostedFixSettlementPerformed({
            attemptId: attempt.attemptId,
            originatingHeadSha: attempt.headSha,
            dispositionSetId: request.response.dispositionSetId,
            producedHeadSha: request.fixTarget.headSha,
            responsePerformance: attempt.responsePerformance,
            confirmedContinuation,
          })) {
            return hostedFixNotPerformedResult(request, launched);
          }
          const result = await settleHostedFinding(request, { port,
            headRegistration: createHostedSettlementHeadRegistration(exec, root) });
          if (result.state === "settled" || result.state === "already-settled") {
            await settleHostedAttemptFinding(operationStore, {
              operationId: reference.operationId,
              attemptId: reference.durableRef,
              dispositionSetId: request.response.dispositionSetId,
              findingId: request.response.findingId,
              disposition: request.disposition,
              actorIdentity: request.actorIdentity,
              target: request.target,
              fixTarget: request.fixTarget,
              commentId: request.finding.commentId,
              threadId: request.finding.threadId,
              replyDigest: canonicalDigest({
                domain: "arc.review.hosted-settlement-reply/v1",
                body: request.reply,
              }),
              replyId: result.replyId,
              confirmResponseHeadContinuation,
              now: new Date().toISOString(),
            });
          }
          const performance = attempt.responsePerformance;
          return withVerifiedFixHeadRetry(result, request,
            performance?.dispositionSetId === request.response.dispositionSetId ? performance.producedHeadSha : undefined);
        }, selected.reads,
      );
    },
  };
}

export async function handleReviewHostedSettle(
  source: string,
  overrides: Partial<ReviewHostedSettleHandlerDependencies> = {},
  suppliedContext?: InteractionContext,
  invocation: HostedReviewHandlerInvocationOptions = {},
): Promise<void> {
  const context = suppliedContext ?? resolveProcessInteractionContext({
    noInput: false,
    machineReadable: true,
    yes: "absent",
  });
  const commandReads = context.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(context.subprocess));
  const dependencies = { ...defaultHostedSettleDependencies(context, { ...invocation, commandReads }), ...overrides };
  await executeHostedReviewHandler({
    commandReads,
    mode: "review-hosted-settle",
    source,
    requestSchema: HostedSettleCommandRequestSchema,
    resultSchema: HostedSettleCommandResultSchema,
    continueWith: continueAfterHostedSettle,
    dependencies,
    execute: dependencies.settle,
  });
}

export interface ReviewHostedDismissHandlerDependencies extends HostedReviewHandlerBoundary {
  dismiss(input: unknown): Promise<unknown>;
}

function defaultHostedDismissDependencies(): ReviewHostedDismissHandlerDependencies {
  const { adapters } = createHostedAdapters();
  const port = new GhHostedReviewPort(hostedGhRunner);
  return {
    ...defaultHostedHandlerBoundary(),
    dismiss: async (input) => {
      const root = resolveArcRoot(process.cwd());
      if (root !== null) await requireReviewRepository(createGitExec(), root);
      return dismissHostedReview(HostedDismissEnvelopeSchema.parse(input), port,
        adapters.map((adapter) => adapter.identities.botUserId));
    },
  };
}

/**
 * Dismiss one registered review service's settled change-request review on an open pull request.
 *
 * @param source - The request file path, or `-` for stdin.
 * @param overrides - Test seams for the host and output boundaries.
 */
export async function handleReviewHostedDismiss(
  source: string,
  overrides: Partial<ReviewHostedDismissHandlerDependencies> = {},
): Promise<void> {
  const dependencies = { ...defaultHostedDismissDependencies(), ...overrides };
  await executeHostedReviewHandler({
    mode: "review-hosted-dismiss",
    source,
    requestSchema: HostedDismissEnvelopeSchema,
    resultSchema: HostedDismissResultSchema,
    dependencies,
    execute: dependencies.dismiss,
  });
}

/** Command-line options for `arc review pre-publication`. */
export interface ReviewPrePublicationOptions {
  selfReview?: string;
  changeSet?: string;
  lanes?: string;
  resume?: string;
  criteriaResult?: string;
}

export interface ReviewPrePublicationHandlerDependencies extends PrePublicationPersistenceAccess {
  singleton?(root: string, workUnit: string, judgment: ReviewPrePublicationJudgment, returnedCriteria?: ReturnedCriteriaResult):
    Promise<Awaited<ReturnType<typeof reviewSingletonPrePublication>> | null>;
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  readRootGitHead(root: string): Promise<string>;
  readCandidate(root: string, workUnit: string): Promise<CandidateRead>;
  readVerificationTask(root: string, workUnit: string): ReturnType<typeof readNamedVerificationTask>;
  readBoundary(root: string, workUnit: string): Promise<VersionedSubmissionBoundary>;
  readClosure?(root: string, candidateId: CanonicalDigest, subjectDigest: CanonicalDigest,
    boundary: ReviewIntegrationBoundary | null, options?: { exactPublicationReplay?: boolean; expectsCodeRead?: boolean;
      reservation?: ReviewIntegrationBoundary["reservation"] }): Promise<ReviewClosure | undefined>;
  compose(
    root: string,
    input: z.infer<typeof ReviewPrePublicationInputSchema>,
    judgment: ReviewPrePublicationJudgment,
  ): Promise<PrePublicationComposition>;
  write(text: string): void;
  warn(text: string): void;
  setExitCode(code: number): void;
}

function projectPrePublicationForBackend(dependencies: ReviewPrePublicationHandlerDependencies, root: string,
  request: PrePublicationReviewRequest, continuation: PostAttestContinuation, progress: PrePublicationProgress | null, terminusKey?: CanonicalDigest): PrePublicationReviewEnvelope {
  const native = dependencies.boundarySchemaVersion?.(root) === 2;
  return projectPrePublicationReview(request, continuation, native ? { terminus: terminusKey ?? (request.standard.terminus?.schemaVersion === 2
    ? request.standard.terminus.decisionKey : null), readinessBinding: progress?.schemaVersion === 2 ? progress.digest : null } : undefined);
}

async function persistPrePublicationBoundary(input: ReviewInvocationInput, value: unknown,
  expectedVersion: string | null, decision?: ReviewFactPut): Promise<void> {
  const bound = resolveReviewInvocation(input);
  const native = bound.store.capabilities.stateOffBranch;
  const boundary = native ? IntegrationBoundaryLocusV2Schema.parse(value) : parseIntegrationBoundaryLocus(value);
  if (native && decision !== undefined) return persistNativeTerminusBoundary(input, boundary, expectedVersion, decision);
  const path = await writeSubmissionBoundary(input.cwd, boundary, expectedVersion, { store: bound.store, owner: bound.workItem });
  if (path !== null) await input.exec("git", ["add", "--", path], { cwd: input.cwd });
}

function prePublicationReviewAccess(invocationFor: (root: string) => ReviewInvocationContext): Pick<
  ReviewPrePublicationHandlerDependencies, "readStandardLaneOwnerVersion" | "readReadinessBinding" | "withStandardLaneLock"
> {
  return {
    readStandardLaneOwnerVersion: async (root, candidateId, headSha) => {
      const { publisher, family } = createReviewCompositionContext({ ...invocationFor(root), cwd: root });
      const repositoryId = await resolveRepositoryIdentity(publisher, undefined, invocationFor(root));
      const store = family.ports.inFlight;
      return (await readLaneProgressOwnerVersioned(store, {
        lane: "standard", repositoryId, headSha,
        lineage: { kind: "candidate", candidateId },
      })).version;
    },
    readReadinessBinding: async (root, candidateId, headSha) => {
      const bound = invocationFor(root);
      const workItem = requireReviewWorkItem(bound.workItem, "Publication readiness");
      const { family } = createReviewCompositionContext({ ...bound, cwd: root });
      return readReviewReadinessBinding({ store: bound.store, workItem, inFlight: family.ports.inFlight,
        repositoryId: await bound.projectId(), candidateId, headSha });
    },
    withStandardLaneLock: async (root, candidateId, headSha, action) => {
      const bound = invocationFor(root);
      const { exec } = bound;
      const publisher = bound.reads?.publisher ?? new RepositoryGitCommonStatePublisher(exec, root);
      const repositoryId = await resolveRepositoryIdentity(publisher, undefined, bound);
      return withRepositoryReviewOperationLock(exec, root, laneContinuationOperationId({
        lane: "standard", repositoryId, headSha,
        lineage: { kind: "candidate", candidateId },
      }), 10_000, action, bound.reads);
    },
  };
}

function canComposeSingletonPrePublication(overrides: Partial<ReviewPrePublicationHandlerDependencies>): boolean {
  return overrides.singleton !== undefined || (overrides.readBoundary === undefined && overrides.readCandidate === undefined
    && overrides.compose === undefined && overrides.readReadinessBinding === undefined && overrides.persistBoundary === undefined
    && overrides.readStandardLaneOwnerVersion === undefined && overrides.recoverAttestationOrdering === undefined);
}

function singletonPrePublicationReader(invocationFor: (root: string) => ReviewInvocationContext):
NonNullable<ReviewPrePublicationHandlerDependencies["singleton"]> {
  return async (root, name, judgment, returnedCriteria) => {
    const invocation = invocationFor(root);
    const workItem = invocation.workItem ?? (invocation.store.capabilities.stateOffBranch
      ? await readMarkedDeliveryWorkItem(invocation.store, root, name) : undefined);
    const bound = await resolveNamedReviewWorkUnitInvocation({ ...invocation, cwd: root, workItem }, name);
    const { settings } = await readConfigSettings(root);
    const owner = await readSingletonPublicationOwner(bound, name, settings["branch.base"]);
    if (owner === null || bound.workItem === undefined) return null;
    return reviewSingletonPrePublication({ ...bound, judgment, returnedCriteria, owner: bound.workItem, ownerUid: owner.uid,
      resolvePolicy: (request, lineage, closure) => resolveBoundReviewPolicy(request, root, bound.exec, bound, lineage, closure) });
  };
}

function defaultPrePublicationDependencies(
  interaction?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): ReviewPrePublicationHandlerDependencies {
  const boundary = defaultReviewHandlerBoundary();
  const exec = invocation.exec ?? createGitExec(interaction?.subprocess);
  const invocationFor = createReviewInvocationResolver(exec, invocation);
  const recordStoreFor = (root: string): Store => invocationFor(root).store;
  const selectedInvocationFor = (root: string): ReviewInvocationContext => {
    const bound = invocationFor(root);
    if (bound.store.capabilities.stateOffBranch) requireReviewWorkItem(bound.workItem, "Pre-publication review");
    return bound;
  };
  const boundarySnapshots = new Map<string, Awaited<ReturnType<typeof readSubmissionBoundaryVersioned>>>();
  const compositions = new Map<string, ReturnType<typeof createPrePublicationCompositionDependencies>>();
  return {
    resolveRoot: (cwd) => boundary.resolveRoot(cwd),
    readText: (source) => boundary.readText(source),
    readRootGitHead: async (root) => GitObjectIdSchema.parse(
      (await exec("git", ["rev-parse", "HEAD"], { cwd: root })).stdout.trim(),
    ),
    singleton: singletonPrePublicationReader(invocationFor),
    boundarySchemaVersion: root => recordStoreFor(root).capabilities.stateOffBranch ? 2 : 1,
    readCandidate: (root, workUnit) => createPrePublicationCompositionDependencies({ ...invocationFor(root), cwd: root })
      .readCandidate(workUnit),
    readBoundary: async (root, workUnit) => {
      await requireReviewRepository(exec, root);
      const bound = invocationFor(root);
      const selected = await resolveNamedReviewWorkUnitInvocation({ ...bound, cwd: root }, workUnit);
      if (selected.workItem !== undefined) bound.workItem = selected.workItem;
      const snapshot = selected.store.capabilities.stateOffBranch && bound.workItem === undefined ? { boundary: null, version: null }
        : await readSubmissionBoundaryVersioned(root, workUnit, { store: bound.store, owner: bound.workItem });
      boundarySnapshots.set(workUnit, snapshot);
      return snapshot;
    },
    readVerificationTask: (root, workUnit) => {
      const selected = selectedInvocationFor(root);
      return readNamedVerificationTask(selected.store, workUnit, selected.workItem);
    },
    readClosure: prePublicationClosureReader(selectedInvocationFor),
    ...prePublicationReviewAccess(selectedInvocationFor),
    compose: async (root, input, judgment) => {
      const snapshot = boundarySnapshots.get(input.name)
        ?? await readSubmissionBoundaryVersioned(root, input.name, { store: recordStoreFor(root), owner: selectedInvocationFor(root).workItem });
      boundarySnapshots.set(input.name, snapshot);
      let observation = compositions.get(root);
      if (observation === undefined) {
        observation = createPrePublicationCompositionDependencies({ ...selectedInvocationFor(root), cwd: root });
        compositions.set(root, observation);
      }
      const compositionDependencies = bindPrePublicationCarriedTerminus(observation, snapshot.boundary);
      const composition = await composePrePublicationReviewRequest(
        prePublicationCompositionInput(input.name, judgment),
        compositionDependencies,
      );
      const existing = snapshot.boundary;
      let carried = composition;
      if (existing?.reservation !== null && existing?.reservation !== undefined) {
        carried = applyCarriedStandardReviewReservation(carried, {
          candidateId: existing.candidateId,
          candidateSubjectDigest: existing.candidateSubjectDigest,
          reservation: existing.reservation,
        });
      }
      if (existing?.schemaVersion === 1 && existing.terminus !== null) {
        carried = applyCarriedOwnerAcceptedTerminus(carried, {
          candidateId: existing.candidateId,
          candidateSubjectDigest: existing.candidateSubjectDigest,
          terminus: OwnerAcceptedReviewTerminusSchema.parse(existing.terminus),
        });
      }
      return carried;
    },
    persistTerminusDecision: (root, decision) => persistNativeTerminusDecision({ ...selectedInvocationFor(root), cwd: root }, decision),
    persistBoundary: async (root, settled, decision) => {
      const snapshot = boundarySnapshots.get(settled.workUnit)
        ?? await readSubmissionBoundaryVersioned(root, settled.workUnit, { store: recordStoreFor(root), owner: selectedInvocationFor(root).workItem });
      const existing = snapshot.boundary;
      const preservesReservation = existing !== null
        && existing.candidateId === settled.candidateId
        && existing.candidateSubjectDigest !== null
        && existing.reservation !== null
        && settled.reservation === null
        && settled.terminus === null;
      await persistPrePublicationBoundary({ ...selectedInvocationFor(root), cwd: root }, preservesReservation
        ? { ...settled, reservation: existing.reservation }
        : settled, snapshot.version, decision);
    },
    recoverAttestationOrdering: async (root, recovered, expectedVersion, decision) => {
      await persistPrePublicationBoundary({ ...selectedInvocationFor(root), cwd: root }, recovered, expectedVersion, decision);
      boundarySnapshots.set(recovered.workUnit, await readSubmissionBoundaryVersioned(root, recovered.workUnit, { store: recordStoreFor(root), owner: selectedInvocationFor(root).workItem }));
    },
    write: text => { boundary.write(text); },
    warn: text => { process.stderr.write(text); },
    setExitCode: code => { boundary.setExitCode(code); },
  };
}

function prePublicationClosureReader(selectedInvocationFor: (root: string) => ReviewInvocationContext):
NonNullable<ReviewPrePublicationHandlerDependencies["readClosure"]> {
  return async (root, candidateId, subjectDigest, boundary, options) => {
    const selected = selectedInvocationFor(root);
    if (!selected.store.capabilities.stateOffBranch || selected.workItem === undefined
      || boundary?.reservation?.target.kind === "delivery") return undefined;
    return readActReviewClosure({ ...selected, cwd: root, owner: selected.workItem,
      repositoryId: await selected.projectId(), act: "publish", boundary, ...options,
      subject: { lineage: { kind: "candidate", candidateId }, headSha: null, subjectDigest } });
  };
}

/**
 * Resolve the typed pre-publication review procedure for one work unit.
 *
 * The command composes the standard lane policy request from repository state. Its returned re-entry
 * command carries an opaque replay of caller-owned judgments that repository state cannot recover.
 * Two options report those judgments initially: `--self-review`, whether the author's self-review actually ran, and
 * `--change-set`, the routing facts the standard-review obligation turns on. Omitting the latter
 * routes the change set as unestablished, which is the conservative `required` route. `--lanes`
 * carries the standard review's bounded scope, source invocation, approved pass grants,
 * and Owner-accepted terminus.
 *
 * @param name - The target work unit's slug.
 * @param options - Parsed command-line options.
 * @param overrides - Test-only handler boundary overrides.
 * @returns Resolves after stdout, stderr, and exit status are assigned.
 */
export async function handleReviewPrePublication(
  name: string,
  options: ReviewPrePublicationOptions,
  overrides: Partial<ReviewPrePublicationHandlerDependencies> = {},
  interaction?: InteractionContext,
  invocation: ReviewHandlerInvocationOptions = {},
): Promise<void> {
  const commandReads = interaction?.reviewReads ?? new ReviewCommandReads(invocation.exec ?? createGitExec(interaction?.subprocess));
  const dependencies = { ...defaultPrePublicationDependencies(interaction, { ...invocation, commandReads }), ...overrides };
  let output = "";
  try {
    await commandReads.run(() => composeReviewPrePublication(name, options, overrides, {
      ...dependencies, write: text => { output += text; },
    }));
  } catch (error) {
    output = `${JSON.stringify(reviewCommandError("review-pre-publication", error, "execution", ReviewCommandErrorEnvelopeSchema))}\n`;
    dependencies.setExitCode(1);
  }
  if (output !== "") dependencies.write(output);
}

async function composeReviewPrePublication(name: string, options: ReviewPrePublicationOptions,
  overrides: Partial<ReviewPrePublicationHandlerDependencies>, dependencies: ReviewPrePublicationHandlerDependencies): Promise<void> {
  const target = SlugSchema.safeParse(name.trim());
  const remedyFor = (code: ReviewPrePublicationRefusalCode): SpineRemedy => target.success
    ? prePublicationRemedy(code, target.data)
    : prePublicationTargetRemedy();
  const emitFailure = (
    error: unknown,
    phase: "request" | "execution" | "output",
    code?: Extract<
      ReviewPrePublicationRefusalCode,
      "candidate-unexplained-delta" | "attestation-ordering-conflict" | "delivery-member-local-review"
    >,
    candidate?: PrePublicationCandidateContinuation,
  ): void => {
    const envelope = code === undefined
      ? reviewCommandError(
          "review-pre-publication",
          error,
          phase,
          ReviewCommandErrorEnvelopeSchema,
          (genericCode: ReviewCommandErrorCode) => remedyFor(genericCode),
        )
      : ReviewCommandErrorEnvelopeSchema.parse({
          schemaVersion: 1,
          mode: "review-pre-publication",
          diagnostics: [],
          error: {
            code,
            message: error instanceof Error ? error.message : String(error),
          },
          ...(candidate !== undefined && target.success
            ? prePublicationCandidateRefusal(target.data, candidate)
            : { remedy: remedyFor(code) }),
        });
    dependencies.write(`${JSON.stringify(envelope)}\n`);
    dependencies.setExitCode(1);
  };

  const input = ReviewPrePublicationInputSchema.safeParse({
    name: name.trim(),
    ...(options.selfReview === undefined ? {} : { selfReview: options.selfReview }),
    ...(options.changeSet === undefined ? {} : { changeSet: options.changeSet }),
    ...(options.lanes === undefined ? {} : { lanes: options.lanes }),
    ...(options.resume === undefined ? {} : { resume: options.resume }),
    ...(options.criteriaResult === undefined ? {} : { criteriaResult: options.criteriaResult }),
  });
  if (!input.success) {
    emitFailure(input.error, "request");
    return;
  }

  const trySingleton = canComposeSingletonPrePublication(overrides);
  const call = await readPrePublicationCall(input.data, dependencies, trySingleton);
  if (call.status === "failed") { emitFailure(call.error, call.stage); return; }
  const { root, schemaVersion: replaySchemaVersion } = call;
  if (trySingleton) {
    try {
      const judgment = call.replay?.candidateId === undefined ? call.judgment
        : { selfReview: undefined, changeSet: undefined, lanes: undefined };
      const returned = input.data.criteriaResult === undefined ? undefined
        : ReturnedCriteriaResultSchema.parse(JSON.parse(await dependencies.readText(input.data.criteriaResult)));
      const singleton = await dependencies.singleton?.(root, input.data.name, judgment, returned);
      if (singleton !== null && singleton !== undefined) {
        const printed = projectSingletonPrePublicationResult(singleton.envelope);
        dependencies.write(`${JSON.stringify(printed)}\n`);
        if (singleton.status === "refused") dependencies.setExitCode(1);
        return;
      }
    } catch (error) { emitFailure(error, "execution"); return; }
  }
  if (call.candidateReplayFailure !== undefined) { emitFailure(call.candidateReplayFailure.error, "request"); return; }
  let replayInput = call.replay;
  let judgment = call.judgment;

  const emitOrderingConflict = (
    pendingBoundary: z.infer<typeof CandidateReviewResumeBoundarySchema>
      | z.infer<typeof CandidateReviewResumeBoundaryV2Schema>,
    version: string | null,
    currentHead: string,
  ): void => {
    const pending = pendingBoundary.postAttestContinuation;
    if (pending === undefined || version === null) {
      throw new Error("The pending post-attest continuation has no durable boundary version.");
    }
    if (isFrontlineAction(pending.nextAction)) throw new FrontlineReviewWorkError("unit");
    const replay = decodePrePublicationContinuation(replayTokenFromAction(pending.nextAction.command, input.data.name), replaySchemaVersion);
    const recoveryResume = encodePrePublicationReplay({
      ...replay,
      attestationOrderingRecovery: {
        candidateId: pendingBoundary.candidateId,
        candidateSubjectDigest: pendingBoundary.candidateSubjectDigest,
        reviewedHead: pending.reviewedHead,
        currentHead,
        expectedBoundaryVersion: version,
      },
    }, replaySchemaVersion);
    const message = `Pre-publication reviewed ${pending.reviewedHead}, but the current head is ${currentHead} before readiness.`;
    const refusal = ReviewCommandErrorEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-pre-publication",
      diagnostics: [{ code: "attestation-ordering-conflict", message }],
      error: { code: "attestation-ordering-conflict", message },
      remedy: spineRemedy(
        "Pre-publication review cannot cross an unacknowledged post-attestation head change.",
        "Establish the Candidate at the current root head, then explicitly recover",
        ["arc", "review", "pre-publication", input.data.name, "--resume", recoveryResume],
      ),
    });
    dependencies.write(`${JSON.stringify(refusal)}\n`);
    dependencies.setExitCode(1);
  };

  const emitJudgmentMismatch = (command: string): void => {
    const refusal = postAttestJudgmentMismatch(command);
    dependencies.write(`${JSON.stringify(refusal)}\n`);
    dependencies.setExitCode(1);
  };

  const emitAdvancedReplayRefusal = (reason: string, reentry: "fresh-judgment" | "plain-reentry" = "fresh-judgment"): void => {
    const refusal = advancedPrePublicationReplayRefusal(input.data.name, reason, reentry);
    dependencies.write(`${JSON.stringify(refusal)}\n`);
    dependencies.setExitCode(1);
  };

  const emitLaneMovedRefusal = (): void => {
    const message = "Standard review progress changed while publication readiness was being composed.";
    const refusal = ReviewCommandErrorEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-pre-publication",
      diagnostics: [{ code: "invalid-input", message }],
      error: { code: "invalid-input", message },
      remedy: spineRemedy(
        "The saved readiness cannot settle a newly admitted standard pass.",
        "Re-enter pre-publication against current review progress",
        ["arc", "review", "pre-publication", input.data.name,
          ...(input.data.resume === undefined ? [] : ["--resume", input.data.resume])],
      ),
    });
    dependencies.write(`${JSON.stringify(refusal)}\n`);
    dependencies.setExitCode(1);
  };

  let envelope: PrePublicationReviewEnvelope;
  let closure: ReviewClosure | undefined;
  const refuseOpenClosure = (review: ReviewClosure | undefined): boolean => {
    const blocker = review?.blockers[0];
    if (review === undefined || blocker === undefined) return false;
    const refusal = ReviewCommandErrorEnvelopeSchema.parse({
      schemaVersion: 1, mode: "review-pre-publication", diagnostics: [], closure: review,
      error: { code: "review-closure-open", message: blocker.remedy },
      remedy: prePublicationRemedy("review-closure-open", input.data.name),
    });
    dependencies.write(`${JSON.stringify(refusal)}\n`);
    dependencies.setExitCode(1);
    return true;
  };
  let projectSingletonClose = false;
  let routingDiagnostics: readonly string[];
  try {
    const boundarySnapshot = await dependencies.readBoundary(root, input.data.name);
    const currentRootHead = GitObjectIdSchema.parse(await dependencies.readRootGitHead(root));
    const orderingRecovery = replayInput?.attestationOrderingRecovery;
    const parsedPendingBoundary = boundarySnapshot.boundary?.schemaVersion === 2
      ? CandidateReviewResumeBoundaryV2Schema.safeParse(boundarySnapshot.boundary)
      : CandidateReviewResumeBoundarySchema.safeParse(boundarySnapshot.boundary);
    const pendingBoundary = parsedPendingBoundary.success
      && parsedPendingBoundary.data.postAttestContinuation !== undefined
      ? parsedPendingBoundary.data
      : null;
    const pending = pendingBoundary?.postAttestContinuation;
    const beforeCompose = await dependencies.readCandidate(root, input.data.name);
    const advance = replaySchemaVersion === 2 ? rebindAdvancedPrePublicationReplay(replayInput, beforeCompose) : null;
    if (advance !== null) ({ replay: replayInput, judgment } = advance);
    const callerJudgment = judgment;
    const plainReentry = input.data.resume === undefined
      && input.data.selfReview === undefined
      && input.data.changeSet === undefined
      && input.data.lanes === undefined;
    const advancedBoundary = boundarySnapshot.boundary?.locus === "candidate-publish-ready"
      || boundarySnapshot.boundary?.locus === "publication-pending"
      ? boundarySnapshot.boundary
      : null;
    if (advancedBoundary !== null) {
      const reentry = await readAdvancedPrePublicationReentry({ root, workUnit: input.data.name,
        currentHead: currentRootHead, boundary: advancedBoundary, replay: replayInput,
        orderingRecoveryPresent: orderingRecovery !== undefined, plainReentry, reboundFrom: advance?.priorSubject },
      { ...dependencies, readCandidate: () => Promise.resolve(beforeCompose) });
      if (reentry.status === "ordering-conflict") {
        emitFailure(new Error(reentry.message), "execution", "attestation-ordering-conflict");
        return;
      }
      if (reentry.status === "replay-refused") { emitAdvancedReplayRefusal(reentry.message, "plain-reentry"); return; }
      if (reentry.status === "continued") {
        if (beforeCompose.status === "current") closure = await dependencies.readClosure?.(root, beforeCompose.candidateId,
          beforeCompose.subjectDigest, advancedBoundary, { exactPublicationReplay: true });
        if (!refuseOpenClosure(closure)) dependencies.write(`${JSON.stringify({ ...reentry.envelope, closure })}\n`);
        return;
      }
    }
    const savedPending = pending !== undefined && currentRootHead === pending.reviewedHead ? pending : undefined;
    if (savedPending !== undefined && isFrontlineAction(savedPending.nextAction)) throw new FrontlineReviewWorkError("unit");
    const savedReplay = savedPending !== undefined
      ? decodePrePublicationContinuation(replayTokenFromAction(savedPending.nextAction.command, input.data.name), replaySchemaVersion)
      : null;
    if (savedReplay !== null) judgment = prePublicationReplayJudgment(savedReplay);
    if (replaySchemaVersion === 2 && missingAdvancedPrePublicationJudgment(beforeCompose, replayInput, savedReplay, input.data)) {
      emitAdvancedReplayRefusal("The Candidate advanced through a verified response without a retained author judgment.");
      return;
    }
    if (replaySchemaVersion === 2 && beforeCompose.status === "current"
      && [replayInput, savedReplay, savedReplay === null ? null : pendingBoundary].some(retained =>
        retained?.candidateId !== undefined && (retained.candidateId !== beforeCompose.candidateId
          || retained.candidateSubjectDigest !== beforeCompose.subjectDigest))) {
      emitAdvancedReplayRefusal("The saved pre-publication judgment belongs to a different Candidate or Candidate subject.");
      return;
    }
    if (!plainReentry && savedReplay !== null && pendingBoundary !== null && pending !== undefined
      && beforeCompose.status === "current" && beforeCompose.candidateId === pendingBoundary.candidateId
      && beforeCompose.subjectDigest === pendingBoundary.candidateSubjectDigest) {
      const checked = await prepareSavedPrePublicationJudgment(callerJudgment, savedReplay, replaySchemaVersion, judgment, {
        candidateId: beforeCompose.candidateId, subjectDigest: beforeCompose.subjectDigest, rootHeadSha: currentRootHead });
      if (checked === null) { emitJudgmentMismatch(pending.nextAction.command); return; }
      judgment = checked;
    }
    const progressBeforeCompose = beforeCompose.status === "current"
      ? await readPrePublicationProgress(dependencies, root, beforeCompose.candidateId, currentRootHead)
      : null;
    let composition = await dependencies.compose(root, input.data, judgment);
    if (savedReplay !== null && composition.status === "composed"
      && pendingBoundary !== null
      && (composition.request.candidateId !== pendingBoundary.candidateId
        || composition.request.candidate.subjectDigest !== pendingBoundary.candidateSubjectDigest)) {
      judgment = callerJudgment;
      composition = await dependencies.compose(root, input.data, judgment);
    }
    if (composition.status === "refused") {
      if (composition.savedJudgmentMismatch && pending !== undefined) { emitJudgmentMismatch(pending.nextAction.command); return; }
      if (composition.savedScopeMismatch) {
        emitAdvancedReplayRefusal("The saved scope judgment no longer matches the current exact review target.");
        return;
      }
      if (composition.pendingReview !== undefined) {
        dependencies.write(`${JSON.stringify(prePublicationPendingReviewRefusal(composition.pendingReview, input.data.name))}\n`);
        dependencies.setExitCode(1);
        return;
      }
      if (composition.routingMismatch !== undefined && target.success) {
        dependencies.write(`${JSON.stringify(ReviewCommandErrorEnvelopeSchema.parse({
          schemaVersion: 1,
          mode: "review-pre-publication",
          diagnostics: routingInputDiagnostics(composition.routingDiagnostics ?? []),
          error: { code: "invalid-input", message: composition.reason },
          remedy: prePublicationRoutingMismatchRemedy(target.data, composition.routingMismatch),
        }))}\n`);
        dependencies.setExitCode(1);
        return;
      }
      if (composition.scopeMismatch !== undefined) {
        const mismatch = composition.scopeMismatch;
        if (judgment.scopeJudgmentTarget !== undefined && !scopeJudgmentTargetExamined(
          composition.examinedTargets ?? [mismatch.target], judgment.scopeJudgmentTarget)) {
          emitAdvancedReplayRefusal("The saved scope judgment no longer matches the current exact review target.");
          return;
        }
        const lanes = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {});
        const requiredLanes = { standard: { ...lanes.standard, scopeMode: mismatch.observedScope } };
        const reentry = beforeCompose.status === "current"
          ? buildPrePublicationResumeCommand({
              schemaVersion: replaySchemaVersion,
              workUnit: input.data.name,
              candidateId: beforeCompose.candidateId,
              candidateSubjectDigest: beforeCompose.subjectDigest,
              judgment: { ...judgment, lanes: requiredLanes },
              replaySelfReview: judgment.selfReview,
              replayLanes: requiredLanes,
              scopeJudgmentTarget: mismatch.target,
            })
          : null;
        const message = `The ${mismatch.lane} producer used ${mismatch.observedScope} scope, but `
          + `pre-publication selected ${mismatch.selectedScope} for ${mismatch.target.headSha}.`;
        dependencies.write(`${JSON.stringify(ReviewCommandErrorEnvelopeSchema.parse({
          schemaVersion: 1,
          mode: "review-pre-publication",
          diagnostics: [{ code: "scope-judgment-required", message }],
          error: { code: "scope-judgment-required", message },
          scopeMismatch: {
            ...mismatch,
            requiredLaneJudgment: { scopeMode: mismatch.observedScope },
          },
          remedy: reentry === null
            ? spineRemedy(
                "A current Candidate is required before a scope judgment can be bound to it.",
                "Re-enter pre-publication against the current Candidate",
                ["arc", "review", "pre-publication", input.data.name],
              )
            : spineRemedy(
                "The recorded producer scope must match an explicit caller lane judgment.",
                `Confirm ${mismatch.lane} scopeMode ${mismatch.observedScope}, then re-enter`,
                reentry.split(" "),
              ),
        }))}\n`);
        dependencies.setExitCode(1);
        return;
      }
      if (orderingRecovery === undefined
        && pendingBoundary !== null
        && pending !== undefined
        && currentRootHead !== pending.reviewedHead
        && composition.code !== "candidate-unexplained-delta") {
        emitOrderingConflict(pendingBoundary, boundarySnapshot.version, currentRootHead);
        return;
      }
      emitFailure(new Error(orderingRecovery !== undefined
        ? "The current Candidate must be established at the root Git head before attestation-ordering recovery."
        : composition.reason), "execution", orderingRecovery !== undefined
        ? "attestation-ordering-conflict"
        : composition.code === "candidate-unexplained-delta" ? composition.code : undefined,
      orderingRecovery === undefined && composition.code === "candidate-unexplained-delta"
        ? composition.candidateContinuation : undefined);
      return;
    }
    if (advance !== null && (composition.request.candidateId !== advance.replay.candidateId
      || composition.request.candidate.subjectDigest !== advance.replay.candidateSubjectDigest)) {
      emitAdvancedReplayRefusal("The Candidate changed while the retained author judgment was being composed.");
      return;
    }
    if (judgment.scopeJudgmentTarget !== undefined && !scopeJudgmentTargetExamined(
      composition.examinedTargets ?? [composition.request.target], judgment.scopeJudgmentTarget)) {
      emitAdvancedReplayRefusal("The saved scope judgment no longer matches the current exact review target.");
      return;
    }
    if (orderingRecovery === undefined
      && pendingBoundary !== null
      && pending !== undefined
      && currentRootHead !== pending.reviewedHead
      && composition.request.candidateId === pendingBoundary.candidateId
      && composition.request.candidate.subjectDigest === pendingBoundary.candidateSubjectDigest) {
      emitOrderingConflict(pendingBoundary, boundarySnapshot.version, currentRootHead);
      return;
    }
    const candidateRootHead = composition.request.responseBinding?.candidate.head
      ?? (composition.request.reservationTarget.kind === "pinned-head"
        ? composition.request.reservationTarget.headSha
        : null);
    const pendingFixAtCurrentRoot = candidateRootHead !== null
      && composition.pendingFixRootHeadSha === currentRootHead
      && candidateRootHead !== currentRootHead;
    if (candidateRootHead === null
      || (candidateRootHead !== currentRootHead && !pendingFixAtCurrentRoot)) {
      emitFailure(new Error("The root Candidate and Git heads disagree before publication readiness."),
        "execution", "attestation-ordering-conflict");
      return;
    }
    if (orderingRecovery !== undefined) {
      if (pendingBoundary === null
        || pending === undefined
        || boundarySnapshot.version === null
        || boundarySnapshot.version !== orderingRecovery.expectedBoundaryVersion
        || pendingBoundary.candidateId !== composition.request.candidateId
        || pendingBoundary.candidateSubjectDigest !== composition.request.candidate.subjectDigest
        || pendingBoundary.candidateId !== orderingRecovery.candidateId
        || pendingBoundary.candidateSubjectDigest !== orderingRecovery.candidateSubjectDigest
        || pending.reviewedHead !== orderingRecovery.reviewedHead
        || currentRootHead !== orderingRecovery.currentHead
        || currentRootHead === pending.reviewedHead) {
        emitFailure(new Error("The attestation-ordering recovery input is stale or no longer matches the pending boundary."),
          "execution", "attestation-ordering-conflict");
        return;
      }
      if (isFrontlineAction(pending.nextAction)) throw new FrontlineReviewWorkError("unit");
    }
    for (const advisory of composition.advisories) dependencies.warn(`${advisory}\n`);
    routingDiagnostics = composition.routingDiagnostics ?? [];
    const postAttestContinuation: PostAttestContinuation = {
      reviewedHead: currentRootHead,
      nextAction: {
        kind: "continue-pre-publication-review",
        command: buildPrePublicationResumeCommand({
          schemaVersion: replaySchemaVersion,
          workUnit: composition.request.workUnit,
          candidateId: composition.request.candidateId,
          candidateSubjectDigest: composition.request.candidate.subjectDigest,
          judgment,
          replaySelfReview: composition.request.selfReview === "settled" ? "settled" : judgment.selfReview,
          replayLanes: judgment.lanes,
          scopeJudgmentTarget: judgment.scopeJudgmentTarget,
        }),
        interactionText: "Resume pre-publication review over the converged Candidate.",
      },
      projectionDisposition: "keep-staged-until-publication",
    };
    envelope = projectPrePublicationForBackend(dependencies, root, composition.request, postAttestContinuation, progressBeforeCompose, composition.terminusDecision?.key);
    if (pendingFixAtCurrentRoot
      && (envelope.locus !== "candidate-fix-pending"
        || envelope.nextAction.command !== "arc review respond -")) {
      emitFailure(new Error("The pending Candidate fix must complete its bound response before publication readiness."),
        "execution", "attestation-ordering-conflict");
      return;
    }
    // a pending fix can retain a member target without selecting it for private review
    if (envelope.locus === "candidate-review-pending" && envelope.responseBinding !== undefined
      && envelope.policy?.state === "ready" && envelope.policy.nextAction === "local-prepare") {
      emitFailure(new Error("The standard review policy selected local review for the private delivery member."),
        "execution", "delivery-member-local-review");
      return;
    }
    if (envelope.nextAction.kind === "continue-pre-publication-review"
      || envelope.nextAction.kind === "run-self-review") {
      // The run-self-review command is the re-entry *after* the method has run, so it carries
      // that prospective completion while preserving every other caller-owned judgment.
      const replaySelfReview = envelope.nextAction.kind === "run-self-review"
        ? "settled"
        : judgment.selfReview;
      const replayLanes = replaySchemaVersion === 1 && envelope.locus === "candidate-fix-pending"
        ? consumeOwnerAcceptedTerminus(judgment.lanes)
        : judgment.lanes;
      const resumeCommand = buildPrePublicationResumeCommand({
        schemaVersion: replaySchemaVersion,
        workUnit: envelope.workUnit,
        candidateId: composition.request.candidateId,
        candidateSubjectDigest: composition.request.candidate.subjectDigest,
        judgment,
        replaySelfReview,
        replayLanes,
        scopeJudgmentTarget: judgment.scopeJudgmentTarget,
      });
      const responseAction = envelope.nextAction.kind === "continue-pre-publication-review"
        && envelope.nextAction.command === "arc review respond -";
      const nextAction = responseAction
        ? { ...envelope.nextAction, resumeCommand }
        : { ...envelope.nextAction, command: resumeCommand };
      envelope = PrePublicationReviewEnvelopeSchema.parse({
        ...envelope,
        nextAction,
      });
    }
    // The settled locus is where the durable publication boundary is written. Recording it here —
    // before the result is claimed — is what makes `arc publish` succeed on its first call; an
    // absent boundary now means genuinely open obligations rather than a write nobody performed.
    if (envelope.locus === "candidate-publish-ready") {
      if (beforeCompose.status !== "current"
        || beforeCompose.candidateId !== composition.request.candidateId
        || progressBeforeCompose === null) {
        emitLaneMovedRefusal();
        return;
      }
      envelope = bindPrePublicationProgress(envelope, progressBeforeCompose);
      projectSingletonClose = composition.request.reservationTarget.kind === "pinned-head";
      if (projectSingletonClose) closure = await dependencies.readClosure?.(root, beforeCompose.candidateId,
        beforeCompose.subjectDigest, boundarySnapshot.boundary, { reservation: envelope.reservation });
      if (refuseOpenClosure(closure)) return;
    } else if (beforeCompose.status === "current" && composition.request.reservationTarget.kind === "pinned-head"
      && envelope.policy?.state === "ready" && envelope.policy.nextAction === "local-prepare") {
      closure = await dependencies.readClosure?.(root, beforeCompose.candidateId, beforeCompose.subjectDigest,
        boundarySnapshot.boundary, { expectsCodeRead: true });
    }
    const persisted = await persistPrePublicationOutcome(dependencies, { root, envelope, currentHead: currentRootHead,
      recoveryVersion: orderingRecovery?.expectedBoundaryVersion, decision: composition.terminusDecision?.put });
    if (persisted === "lane-moved") {
      emitLaneMovedRefusal();
      return;
    }
    if (persisted !== "written") {
      emitFailure(persisted, "execution", "attestation-ordering-conflict");
      return;
    }
  } catch (error) {
    emitFailure(error, "execution");
    return;
  }

  try {
    const verification = projectSingletonClose
      ? await projectVerificationTask(() => dependencies.readVerificationTask(root, envelope.workUnit)) : undefined;
    const output = PrePublicationReviewEnvelopeSchema.parse({
      ...envelope,
      ...(routingDiagnostics.length === 0 ? {} : { diagnostics: routingInputDiagnostics(routingDiagnostics) }),
      ...(verification === undefined ? {} : { verificationTask: verification }),
    });
    dependencies.write(`${JSON.stringify({ ...output, closure })}\n`);
  } catch (error) {
    emitFailure(error, "output");
  }
}
